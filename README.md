# Thread & Co. — Online Clothing Store

A coursework-ready online clothing store built with Node.js, Express, SQLite, HTML, CSS and vanilla JavaScript.

## Main features
- Responsive storefront with product cards and product images.
- Search products, filter by category and sort by price/name.
- Shopping bag with selected size and quantity.
- Customer registration, login and logout using hashed passwords and sessions.
- Place orders without a real payment gateway; orders and order items are saved in SQLite.
- Stock is checked and reduced in a database transaction when an order is placed.
- Customer order history and order status.
- Admin dashboard with summary cards, product create/read/update/delete, stock management and order status management.
- Sample products and a first admin account are created automatically.

## Requirements
- Node.js 18 or later
- npm

## Run on Windows (VS Code)
1. Extract the ZIP file.
2. Open the `online-clothing-store` folder in VS Code.
3. Open Terminal → New Terminal.
4. Run `npm install`.
5. Copy `.env.example` to a new file named `.env`.
6. Open `.env` and change `SESSION_SECRET` and `ADMIN_PASSWORD` to private values.
7. Run `npm start`.
8. Open `http://localhost:3000` in your browser.

## Default admin login
The initial values in `.env.example` are:
- Email: `admin@store.local`
- Password: `ChangeMe123!`

Change these values in `.env` before first startup. The admin user is only created if that email does not already exist in the database. If the database was already created, changing the environment password will not reset the existing admin password.

## Customer testing
1. Register a customer account from the storefront.
2. Search or filter the product catalogue.
3. Select a size and add an in-stock product to the bag.
4. Place the order. No payment is collected.
5. View the order under “My orders”.
6. Log out and sign in with the admin account to review the order and stock.

## Deployment notes
This app uses SQLite, so the database file and session database must be stored on persistent disk in production. For a hosting provider such as Render, attach a persistent disk (for example mounted at `/var/data`) and set:

```env
NODE_ENV=production
DB_PATH=/var/data/store.db
DATA_DIR=/var/data
SESSION_SECRET=use-a-long-random-secret
ADMIN_EMAIL=your-admin-email
ADMIN_PASSWORD=your-strong-admin-password
```

Set the service start command to `npm start`. Do not commit `.env`, database files, or credentials to GitHub. Confirm that your hosting plan supports persistent disks before using SQLite for a deployed multi-instance application.

## Database tables
- `users`: customer and administrator accounts.
- `products`: clothing catalogue, category, sizes, price and stock.
- `orders`: order header, customer, total and status.
- `order_items`: products, sizes, quantities and prices captured for each order.

## Scope and limitations
This is a learning/demo project. It does not process real payments, calculate shipping/tax, send emails, or provide a full production-grade security review. Before real commercial use, add CSRF protection, stricter validation, secure production headers/CSP, password reset, audit logging, privacy/legal pages, payment provider integration, and automated tests. Review hosting storage and backups.
