const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');
const bcrypt = require('bcryptjs');

const dbPath = process.env.DB_PATH || './data/store.db';
const absolutePath = path.resolve(dbPath);
fs.mkdirSync(path.dirname(absolutePath), { recursive: true });
const db = new Database(absolutePath);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
CREATE TABLE IF NOT EXISTS users (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 name TEXT NOT NULL,
 email TEXT NOT NULL UNIQUE,
 password_hash TEXT NOT NULL,
 role TEXT NOT NULL DEFAULT 'customer' CHECK(role IN ('customer','admin')),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS products (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 name TEXT NOT NULL,
 description TEXT DEFAULT '',
 category TEXT NOT NULL,
 size TEXT DEFAULT 'S,M,L,XL',
 price REAL NOT NULL CHECK(price >= 0),
 stock INTEGER NOT NULL DEFAULT 0 CHECK(stock >= 0),
 image_url TEXT DEFAULT '',
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS orders (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 user_id INTEGER NOT NULL REFERENCES users(id),
 total REAL NOT NULL,
 status TEXT NOT NULL DEFAULT 'Placed',
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS order_items (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
 product_id INTEGER NOT NULL REFERENCES products(id),
 product_name TEXT NOT NULL,
 size TEXT NOT NULL,
 quantity INTEGER NOT NULL,
 unit_price REAL NOT NULL
);
`);

const adminEmail = (process.env.ADMIN_EMAIL || 'admin@store.local').toLowerCase();
const adminExists = db.prepare('SELECT id FROM users WHERE email = ?').get(adminEmail);
if (!adminExists) {
  db.prepare('INSERT INTO users(name,email,password_hash,role) VALUES(?,?,?,?)').run(
    process.env.ADMIN_NAME || 'Store Admin', adminEmail,
    bcrypt.hashSync(process.env.ADMIN_PASSWORD || 'ChangeMe123!', 10), 'admin'
  );
}
const count = db.prepare('SELECT COUNT(*) AS n FROM products').get().n;
if (!count) {
  const insert = db.prepare('INSERT INTO products(name,description,category,size,price,stock,image_url) VALUES(?,?,?,?,?,?,?)');
  const seed = [
    ['Classic White T-Shirt','Soft everyday cotton T-shirt.','Tops','S,M,L,XL',19.99,30,'https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?w=700'],
    ['Denim Jacket','A versatile blue denim jacket.','Outerwear','S,M,L,XL',59.99,14,'https://images.unsplash.com/photo-1543076447-215ad9ba6923?w=700'],
    ['Black Slim Jeans','Comfortable slim-fit denim jeans.','Bottoms','28,30,32,34',44.50,20,'https://images.unsplash.com/photo-1542272604-787c3835535d?w=700'],
    ['Summer Floral Dress','Lightweight floral dress for warm days.','Dresses','XS,S,M,L',49.00,12,'https://images.unsplash.com/photo-1595777457583-95e059d581b8?w=700'],
    ['Hooded Sweatshirt','Warm fleece hoodie for everyday wear.','Tops','S,M,L,XL',39.99,18,'https://images.unsplash.com/photo-1556821840-3a63f95609a7?w=700'],
    ['Running Sneakers','Lightweight casual sneakers.','Shoes','7,8,9,10,11',69.00,9,'https://images.unsplash.com/photo-1542291026-7eec264c27ff?w=700']
  ];
  const tx = db.transaction(() => seed.forEach(p => insert.run(...p)));
  tx();
}
module.exports = db;
