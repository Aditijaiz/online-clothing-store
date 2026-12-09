require('dotenv').config();
const express = require('express');
const session = require('express-session');
const SQLiteStore = require('connect-sqlite3')(session);
const bcrypt = require('bcryptjs');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const path = require('path');
const fs = require('fs');
const db = require('./database');

const app = express();
const PORT = process.env.PORT || 3000;
const dataDir = path.resolve(process.env.DATA_DIR || './data');
fs.mkdirSync(dataDir, { recursive: true });
app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(session({
  store: new SQLiteStore({ db: 'sessions.sqlite', dir: dataDir }),
  secret: process.env.SESSION_SECRET || 'development-secret-change-this',
  resave: false, saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', maxAge: 1000 * 60 * 60 * 8 }
}));
app.use(express.static(path.join(__dirname, 'public')));
const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: 'draft-7', legacyHeaders: false });
const requireAuth = (req,res,next) => req.session.user ? next() : res.status(401).json({error:'Please log in first.'});
const requireAdmin = (req,res,next) => req.session.user?.role === 'admin' ? next() : res.status(403).json({error:'Administrator access required.'});
const safeUser = u => ({id:u.id,name:u.name,email:u.email,role:u.role});

app.get('/api/me', (req,res) => res.json({user:req.session.user || null}));
app.post('/api/register', authLimiter, (req,res) => {
  const name = String(req.body.name || '').trim();
  const email = String(req.body.email || '').trim().toLowerCase();
  const password = String(req.body.password || '');
  if (!name || !/^\S+@\S+\.\S+$/.test(email) || password.length < 8) return res.status(400).json({error:'Enter your name, a valid email and a password of at least 8 characters.'});
  try {
    const result = db.prepare('INSERT INTO users(name,email,password_hash) VALUES(?,?,?)').run(name,email,bcrypt.hashSync(password,10));
    const user = safeUser(db.prepare('SELECT * FROM users WHERE id=?').get(result.lastInsertRowid));
    req.session.user = user; res.status(201).json({user});
  } catch(e) { res.status(409).json({error:'An account with this email already exists.'}); }
});
app.post('/api/login', authLimiter, (req,res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  const user = db.prepare('SELECT * FROM users WHERE email=?').get(email);
  if (!user || !bcrypt.compareSync(String(req.body.password || ''),user.password_hash)) return res.status(401).json({error:'Email or password is incorrect.'});
  req.session.regenerate(err => { if(err) return res.status(500).json({error:'Could not start session.'}); req.session.user=safeUser(user); res.json({user:req.session.user}); });
});
app.post('/api/logout', (req,res) => req.session.destroy(() => res.json({message:'Logged out.'})));

app.get('/api/products', (req,res) => {
  const {q='',category='',sort='newest'} = req.query;
  let sql = 'SELECT * FROM products WHERE 1=1'; const args=[];
  if(q){sql+=' AND (name LIKE ? OR description LIKE ?)';args.push(`%${q}%`,`%${q}%`);}
  if(category){sql+=' AND category=?';args.push(category);}
  const order = {price_asc:'price ASC',price_desc:'price DESC',name:'name ASC',newest:'id DESC'}[sort] || 'id DESC';
  res.json({products:db.prepare(`${sql} ORDER BY ${order}`).all(...args)});
});
app.get('/api/categories', (req,res) => res.json({categories:db.prepare('SELECT DISTINCT category FROM products ORDER BY category').all().map(x=>x.category)}));
app.get('/api/orders/mine', requireAuth, (req,res) => {
  const orders = db.prepare('SELECT * FROM orders WHERE user_id=? ORDER BY id DESC').all(req.session.user.id);
  const items = db.prepare('SELECT * FROM order_items WHERE order_id=?');
  res.json({orders:orders.map(o=>({...o,items:items.all(o.id)}))});
});
app.post('/api/orders', requireAuth, (req,res) => {
  const items = req.body.items;
  if(!Array.isArray(items) || !items.length || items.length>30) return res.status(400).json({error:'Your cart is empty or invalid.'});
  const normalized = new Map();
  for(const item of items){
    const id=Number(item.productId), qty=Number(item.quantity), size=String(item.size||'').trim();
    if(!Number.isInteger(id)||!Number.isInteger(qty)||qty<1||qty>10||!size) return res.status(400).json({error:'One or more cart items are invalid.'});
    const key=`${id}:${size}`; normalized.set(key,{id,qty:(normalized.get(key)?.qty||0)+qty,size});
  }
  try {
    const createOrder = db.transaction(() => {
      let total=0; const rows=[];
      for(const item of normalized.values()){
        const product=db.prepare('SELECT * FROM products WHERE id=?').get(item.id);
        if(!product) throw new Error('A selected product no longer exists.');
        if(product.stock<item.qty) throw new Error(`${product.name} does not have enough stock.`);
        total += product.price*item.qty; rows.push({product,item});
      }
      const orderId=db.prepare('INSERT INTO orders(user_id,total) VALUES(?,?)').run(req.session.user.id,total).lastInsertRowid;
      for(const {product,item} of rows){
        db.prepare('UPDATE products SET stock=stock-? WHERE id=?').run(item.qty,product.id);
        db.prepare('INSERT INTO order_items(order_id,product_id,product_name,size,quantity,unit_price) VALUES(?,?,?,?,?,?)').run(orderId,product.id,product.name,item.size,item.qty,product.price);
      }
      return {orderId,total};
    });
    res.status(201).json(createOrder());
  } catch(e){res.status(400).json({error:e.message || 'Could not place order.'});}
});

app.get('/api/admin/summary', requireAuth, requireAdmin, (req,res) => {
  res.json({products:db.prepare('SELECT COUNT(*) n FROM products').get().n,orders:db.prepare('SELECT COUNT(*) n FROM orders').get().n,customers:db.prepare("SELECT COUNT(*) n FROM users WHERE role='customer'").get().n,revenue:db.prepare('SELECT COALESCE(SUM(total),0) n FROM orders').get().n,lowStock:db.prepare('SELECT COUNT(*) n FROM products WHERE stock<5').get().n});
});
app.get('/api/admin/products', requireAuth, requireAdmin, (req,res)=>res.json({products:db.prepare('SELECT * FROM products ORDER BY id DESC').all()}));
app.post('/api/admin/products', requireAuth, requireAdmin, (req,res)=>{
  const p=cleanProduct(req.body); if(p.error) return res.status(400).json({error:p.error});
  const r=db.prepare('INSERT INTO products(name,description,category,size,price,stock,image_url) VALUES(?,?,?,?,?,?,?)').run(...p.values);
  res.status(201).json({product:db.prepare('SELECT * FROM products WHERE id=?').get(r.lastInsertRowid)});
});
app.put('/api/admin/products/:id', requireAuth, requireAdmin, (req,res)=>{
  const p=cleanProduct(req.body); if(p.error) return res.status(400).json({error:p.error});
  const r=db.prepare('UPDATE products SET name=?,description=?,category=?,size=?,price=?,stock=?,image_url=? WHERE id=?').run(...p.values,Number(req.params.id));
  if(!r.changes) return res.status(404).json({error:'Product not found.'}); res.json({message:'Product updated.'});
});
app.delete('/api/admin/products/:id', requireAuth, requireAdmin, (req,res)=>{
  const id=Number(req.params.id);
  if(db.prepare('SELECT 1 FROM order_items WHERE product_id=? LIMIT 1').get(id)) return res.status(409).json({error:'This product is in an order history and cannot be deleted. Set its stock to zero instead.'});
  const r=db.prepare('DELETE FROM products WHERE id=?').run(id); if(!r.changes) return res.status(404).json({error:'Product not found.'}); res.json({message:'Product deleted.'});
});
app.get('/api/admin/orders', requireAuth, requireAdmin, (req,res)=>{
  const orders=db.prepare(`SELECT o.*,u.name customer_name,u.email FROM orders o JOIN users u ON u.id=o.user_id ORDER BY o.id DESC`).all();
  const items=db.prepare('SELECT * FROM order_items WHERE order_id=?'); res.json({orders:orders.map(o=>({...o,items:items.all(o.id)}))});
});
app.patch('/api/admin/orders/:id', requireAuth, requireAdmin, (req,res)=>{
  const allowed=['Placed','Processing','Shipped','Completed','Cancelled']; const status=String(req.body.status||'');
  if(!allowed.includes(status)) return res.status(400).json({error:'Invalid order status.'});
  const r=db.prepare('UPDATE orders SET status=? WHERE id=?').run(status,Number(req.params.id)); if(!r.changes) return res.status(404).json({error:'Order not found.'}); res.json({message:'Order status updated.'});
});
function cleanProduct(b){
  const name=String(b.name||'').trim(), category=String(b.category||'').trim(), size=String(b.size||'S,M,L,XL').trim(), description=String(b.description||'').trim(), image=String(b.image_url||'').trim(), price=Number(b.price), stock=Number(b.stock);
  if(!name||!category||!Number.isFinite(price)||price<0||!Number.isInteger(stock)||stock<0) return {error:'Enter a product name, category, valid price and whole-number stock.'};
  return {values:[name,description,category,size,price,stock,image]};
}
app.get('*',(req,res)=>res.sendFile(path.join(__dirname,'public','index.html')));
app.listen(PORT,()=>console.log(`Online Clothing Store running at http://localhost:${PORT}`));
