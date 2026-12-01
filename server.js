const express = require('express');
const { Pool } = require('pg');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const cookieParser = require('cookie-parser');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || 'co-mem-demo-secret';

const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
app.use(express.json());
app.use(cookieParser());
app.use(express.static(path.join(__dirname, 'public')));

async function initDB() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (id SERIAL PRIMARY KEY, email TEXT UNIQUE NOT NULL, password_hash TEXT NOT NULL, name TEXT, phone TEXT, address TEXT, role TEXT DEFAULT 'user', drops INTEGER DEFAULT 5, points INTEGER DEFAULT 0, is_locked INTEGER DEFAULT 0, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS products (id TEXT PRIMARY KEY, name TEXT NOT NULL, description TEXT, price INTEGER NOT NULL, old_price INTEGER, drops INTEGER NOT NULL, icon TEXT, category TEXT DEFAULT 'new', stock INTEGER DEFAULT 999, is_active INTEGER DEFAULT 1);
    CREATE TABLE IF NOT EXISTS orders (id SERIAL PRIMARY KEY, user_id INTEGER NOT NULL, total INTEGER NOT NULL, total_drops INTEGER NOT NULL, status TEXT DEFAULT 'pending', payment_method TEXT, shipping_name TEXT, shipping_phone TEXT, shipping_address TEXT, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS order_items (id SERIAL PRIMARY KEY, order_id INTEGER NOT NULL, product_id TEXT NOT NULL, product_name TEXT, price INTEGER NOT NULL, qty INTEGER NOT NULL, drops_per_unit INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS gardens (id SERIAL PRIMARY KEY, user_id INTEGER NOT NULL, tree_name TEXT NOT NULL, tree_type TEXT NOT NULL, stage_index INTEGER DEFAULT 0, water_in_stage INTEGER DEFAULT 0, is_active INTEGER DEFAULT 1);
    CREATE TABLE IF NOT EXISTS logs (id SERIAL PRIMARY KEY, user_id INTEGER NOT NULL, text TEXT NOT NULL, level TEXT, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP);
  `);
  
  const res = await pool.query('SELECT COUNT(*) AS c FROM products');
  if (parseInt(res.rows[0].c) === 0) {
    const items = [['p1', 'Sữa Rửa Mặt Cho Da Sạm Nám', 'Làm sạch dịu nhẹ', 180000, 232000, 3, '🧴', 'new'],['p2', 'Toner Sáng Da', 'Cân bằng da', 250000, 302000, 8, '💧', 'new'],['p3', 'Dầu Gội', 'Thảo dược', 270000, 330000, 15, '🧴', 'best']];
    for (let i of items) { await pool.query('INSERT INTO products (id,name,description,price,old_price,drops,icon,category) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)', i); }
  }
  
  const admin = await pool.query('SELECT id FROM users WHERE email=$1', ['admin@comem.local']);
  if (admin.rowCount === 0) {
    const hash = bcrypt.hashSync('admin123', 10);
    await pool.query('INSERT INTO users (email,password_hash,role) VALUES ($1,$2,$3)', ['admin@comem.local', hash, 'admin']);
  }
}

function auth(req, res, next) { const token = req.cookies.token; if (!token) return res.status(401).json({error:'Chưa đăng nhập'}); try { req.user = jwt.verify(token, JWT_SECRET); next(); } catch { return res.status(401).json({error:'Hết hạn'}); } }
function adminOnly(req, res, next) { if (req.user?.role !== 'admin') return res.status(403).json({error:'Không có quyền'}); next(); }

app.post('/api/login', async (req, res) => {
  const { email, password } = req.body;
  const result = await pool.query('SELECT * FROM users WHERE email=$1', [email]);
  const user = result.rows[0];
  if (!user || !bcrypt.compareSync(password, user.password_hash)) return res.status(401).json({error:'Sai tài khoản'});
  const token = jwt.sign({ id: user.id, email: user.email, role: user.role }, JWT_SECRET);
  res.cookie('token', token, { httpOnly: true, sameSite: 'lax' });
  res.json({ ok: true, user });
});

app.get('/api/me', auth, async (req, res) => { const r = await pool.query('SELECT id,email,name,role,drops FROM users WHERE id=$1', [req.user.id]); res.json(r.rows[0]); });
app.get('/api/products', async (req, res) => { const r = await pool.query('SELECT * FROM products WHERE is_active=1'); res.json(r.rows); });
app.get('/api/admin/stats', auth, adminOnly, async (req, res) => { res.json({revenue:0, totalOrders:0, pendingOrders:0, totalUsers:1, topProducts:[], recentOrders:[]}); });

initDB().then(() => app.listen(PORT, () => console.log('✅ Server chạy thành công')));
