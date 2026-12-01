const express = require('express');
const { Pool } = require('pg');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const cookieParser = require('cookie-parser');
const path = require('path');
const multer = require('multer');
const fs = require('fs');

const app = express();
const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || 'co-mem-demo-secret-change-in-production';

const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false }
});

app.use(express.json());
app.use(cookieParser());
app.use(express.static(path.join(__dirname, 'public')));

async function initDB() {
    await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id SERIAL PRIMARY KEY, email TEXT UNIQUE NOT NULL, password_hash TEXT NOT NULL, name TEXT, phone TEXT, address TEXT, role TEXT DEFAULT 'user', drops INTEGER DEFAULT 5, points INTEGER DEFAULT 0, is_locked INTEGER DEFAULT 0, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS products (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, description TEXT, price INTEGER NOT NULL, old_price INTEGER, drops INTEGER NOT NULL, icon TEXT, category TEXT DEFAULT 'new', stock INTEGER DEFAULT 999, is_active INTEGER DEFAULT 1
    );
    CREATE TABLE IF NOT EXISTS orders (
      id SERIAL PRIMARY KEY, user_id INTEGER NOT NULL, total INTEGER NOT NULL, total_drops INTEGER NOT NULL, status TEXT DEFAULT 'pending', payment_method TEXT, shipping_name TEXT, shipping_phone TEXT, shipping_address TEXT, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, confirmed_at TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS order_items (
      id SERIAL PRIMARY KEY, order_id INTEGER NOT NULL, product_id TEXT NOT NULL, product_name TEXT, price INTEGER NOT NULL, qty INTEGER NOT NULL, drops_per_unit INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS gardens (
      id SERIAL PRIMARY KEY, user_id INTEGER NOT NULL, tree_name TEXT NOT NULL, tree_type TEXT NOT NULL, stage_index INTEGER DEFAULT 0, water_in_stage INTEGER DEFAULT 0, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, completed_at TIMESTAMP, is_active INTEGER DEFAULT 1
    );
    CREATE TABLE IF NOT EXISTS logs (
      id SERIAL PRIMARY KEY, user_id INTEGER NOT NULL, text TEXT NOT NULL, level TEXT, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
  `);

    const res = await pool.query('SELECT COUNT(*) AS c FROM products');
    if (parseInt(res.rows[0].c) === 0) {
        const items = [
            ['p1', 'Sữa Rửa Mặt Cho Da Sạm Nám', 'Làm sạch dịu nhẹ, hỗ trợ mờ thâm', 180000, 232000, 3, '🧴', 'new'],
            ['p2', 'Toner Sáng Da Cho Da Sạm Nám', 'Cân bằng da, dưỡng sáng tự nhiên', 250000, 302000, 8, '💧', 'new'],
            ['p3', 'Dầu Gội Cho Tóc Yếu Rụng', 'Thảo dược nuôi dưỡng chân tóc', 270000, 330000, 15, '🧴', 'best'],
            ['p4', 'Dầu Xả Cho Tóc Yếu Rụng', 'Mềm tóc, giảm gãy rụng', 270000, 330000, 15, '🧴', 'best'],
            ['p5', 'Kem Chống Nắng Hây Hây', 'Bảo vệ da, mỏng nhẹ, không bết', 260000, 322000, 20, '☀️', 'sale'],
            ['p6', 'Son Nhã — Sắc Màu Thanh Nhã', 'Son dưỡng màu tự nhiên', 330000, 380000, 30, '💄', 'sale']
        ];
        for (let i of items) {
            await pool.query('INSERT INTO products (id,name,description,price,old_price,drops,icon,category) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)', i);
        }
    }

    const adminEmail = 'admin@comem.local';
    const adminRes = await pool.query('SELECT id FROM users WHERE email=$1', [adminEmail]);
    if (adminRes.rowCount === 0) {
        const hash = bcrypt.hashSync('admin123', 10);
        await pool.query('INSERT INTO users (email,password_hash,name,role) VALUES ($1,$2,$3,$4)', [adminEmail, hash, 'Admin', 'admin']);
        console.log('👑 Admin demo:', adminEmail, '/ admin123');
    }
}

function authMiddleware(req, res, next) {
    const token = req.cookies.token;
    if (!token) return res.status(401).json({ error: 'Chưa đăng nhập' });
    try {
        const payload = jwt.verify(token, JWT_SECRET);
        req.user = payload;
        next();
    } catch { return res.status(401).json({ error: 'Phiên đăng nhập hết hạn' }); }
}

function adminOnly(req, res, next) {
    if (req.user ? .role !== 'admin') return res.status(403).json({ error: 'Không có quyền' });
    next();
}

async function addLog(userId, text, level = null) {
    await pool.query('INSERT INTO logs (user_id,text,level) VALUES ($1,$2,$3)', [userId, text, level]);
}

const IMG_DIR = path.join(__dirname, 'public', 'images');
if (!fs.existsSync(IMG_DIR)) fs.mkdirSync(IMG_DIR, { recursive: true });
const storage = multer.diskStorage({
    destination: (req, file, cb) => cb(null, IMG_DIR),
    filename: (req, file, cb) => {
        const ext = path.extname(file.originalname).toLowerCase() || '.jpg';
        cb(null, `${req.params.id}${ext}`);
    }
});
const upload = multer({ storage, limits: { fileSize: 5 * 1024 * 1024 } });

const TREE_TYPES = [
    { key: 'sau', name: 'Cây Sấu', icon: '🌳', desc: 'Cây gỗ lớn' }, { key: 'bang', name: 'Cây Bàng', icon: '🌴', desc: 'Cây bóng mát' },
    { key: 'phuong', name: 'Cây Phượng', icon: '🌺', desc: 'Cây hoa đỏ' }, { key: 'da', name: 'Cây Đa', icon: '🌲', desc: 'Cây cổ thụ' }
];
const STAGES = [
    { key: 'seed', name: 'Hạt giống', need: 5, icon: '🟤' }, { key: 'sprout', name: 'Hạt nảy mầm', need: 8, icon: '🌱' },
    { key: 'seedling', name: 'Cây mầm', need: 12, icon: '🌿' }, { key: 'sapling', name: 'Cây nhỏ', need: 18, icon: '🌳' },
    { key: 'young', name: 'Cây non', need: 28, icon: '🌳' }, { key: 'mature', name: 'Cây trưởng thành', need: 40, icon: '🌳' }
];

app.post('/api/register', async(req, res) => {
    const { email, password, name } = req.body || {};
    if (!email || !password) return res.status(400).json({ error: 'Thiếu email/mật khẩu' });
    const check = await pool.query('SELECT id FROM users WHERE email=$1', [email]);
    if (check.rowCount > 0) return res.status(409).json({ error: 'Email đã được đăng ký' });
    const hash = bcrypt.hashSync(password, 10);
    const result = await pool.query('INSERT INTO users (email,password_hash,name) VALUES ($1,$2,$3) RETURNING id', [email, hash, name || '']);
    const userId = result.rows[0].id;
    await addLog(userId, '🌱 Chào mừng bạn đến với Cỏ Mềm!');
    const token = jwt.sign({ id: userId, email, role: 'user' }, JWT_SECRET, { expiresIn: '7d' });
    res.cookie('token', token, { httpOnly: true, sameSite: 'lax', maxAge: 7 * 24 * 3600 * 1000 });
    res.json({ ok: true });
});

app.post('/api/login', async(req, res) => {
    const { email, password } = req.body || {};
    const result = await pool.query('SELECT * FROM users WHERE email=$1', [email]);
    const user = result.rows[0];
    if (!user || !bcrypt.compareSync(password, user.password_hash)) return res.status(401).json({ error: 'Sai email hoặc mật khẩu' });
    if (user.is_locked) return res.status(403).json({ error: 'Tài khoản đã bị khóa' });
    const token = jwt.sign({ id: user.id, email: user.email, role: user.role }, JWT_SECRET, { expiresIn: '7d' });
    res.cookie('token', token, { httpOnly: true, sameSite: 'lax', maxAge: 7 * 24 * 3600 * 1000 });
    res.json({ ok: true, user: { id: user.id, email: user.email, name: user.name, role: user.role } });
});

app.post('/api/logout', (req, res) => { res.clearCookie('token');
    res.json({ ok: true }); });

app.get('/api/me', authMiddleware, async(req, res) => {
    const result = await pool.query('SELECT id,email,name,phone,address,role,drops,points FROM users WHERE id=$1', [req.user.id]);
    if (result.rowCount === 0) return res.status(404).json({ error: 'Không tìm thấy' });
    res.json(result.rows[0]);
});

app.put('/api/me', authMiddleware, async(req, res) => {
    const { name, phone, address } = req.body || {};
    await pool.query('UPDATE users SET name=$1, phone=$2, address=$3 WHERE id=$4', [name || '', phone || '', address || '', req.user.id]);
    res.json({ ok: true });
});

app.get('/api/me/logs', authMiddleware, async(req, res) => {
    const result = await pool.query('SELECT * FROM logs WHERE user_id=$1 ORDER BY id DESC LIMIT 50', [req.user.id]);
    res.json(result.rows);
});

app.get('/api/products', async(req, res) => {
    const result = await pool.query('SELECT * FROM products WHERE is_active=1 ORDER BY id ASC');
    res.json(result.rows);
});

app.post('/api/orders', authMiddleware, async(req, res) => {
    const { items, shipping, payment_method } = req.body || {};
    let total = 0,
        totalDrops = 0;
    for (const it of items) {
        const pRes = await pool.query('SELECT * FROM products WHERE id=$1', [it.id]);
        const p = pRes.rows[0];
        total += p.price * it.qty;
        totalDrops += p.drops * it.qty;
    }
    const orderRes = await pool.query('INSERT INTO orders (user_id,total,total_drops,payment_method,shipping_name,shipping_phone,shipping_address) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id', [req.user.id, total, totalDrops, payment_method, shipping.name, shipping.phone, shipping.address]);
    const orderId = orderRes.rows[0].id;
    for (const it of items) {
        const pRes = await pool.query('SELECT name, price, drops FROM products WHERE id=$1', [it.id]);
        const p = pRes.rows[0];
        await pool.query('INSERT INTO order_items (order_id,product_id,product_name,price,qty,drops_per_unit) VALUES ($1,$2,$3,$4,$5,$6)', [orderId, it.id, p.name, p.price, it.qty, p.drops]);
    }
    res.json({ ok: true, order_id: orderId, total, total_drops: totalDrops });
});

app.get('/api/orders', authMiddleware, async(req, res) => {
    const result = await pool.query('SELECT * FROM orders WHERE user_id=$1 ORDER BY id DESC', [req.user.id]);
    res.json(result.rows);
});

app.post('/api/orders/:id/confirm', authMiddleware, async(req, res) => {
    const orderId = req.params.id;
    await pool.query("UPDATE orders SET status='confirmed' WHERE id=$1", [orderId]);
    await pool.query('UPDATE users SET drops = drops + (SELECT total_drops FROM orders WHERE id=$1) WHERE id=$2', [orderId, req.user.id]);
    res.json({ ok: true });
});

app.get('/api/tree-types', (req, res) => res.json({ types: TREE_TYPES, stages: STAGES }));
app.get('/api/garden', authMiddleware, async(req, res) => {
    const trees = await pool.query('SELECT * FROM gardens WHERE user_id=$1 AND is_active=1 ORDER BY id DESC', [req.user.id]);
    const user = await pool.query('SELECT drops, points FROM users WHERE id=$1', [req.user.id]);
    res.json({ trees: trees.rows, drops: user.rows[0].drops, points: user.rows[0].points, types: TREE_TYPES, stages: STAGES });
});
app.post('/api/garden', authMiddleware, async(req, res) => {
    const { tree_type, tree_name } = req.body || {};
    await pool.query('INSERT INTO gardens (user_id, tree_name, tree_type) VALUES ($1,$2,$3)', [req.user.id, tree_name, tree_type]);
    res.json({ ok: true });
});

app.get('/api/admin/orders', authMiddleware, adminOnly, async(req, res) => {
    const result = await pool.query('SELECT o.*, u.email AS user_email FROM orders o JOIN users u ON u.id=o.user_id ORDER BY o.id DESC');
    res.json(result.rows);
});
app.get('/api/admin/products', authMiddleware, adminOnly, async(req, res) => {
    const result = await pool.query('SELECT * FROM products ORDER BY id DESC');
    res.json(result.rows);
});
app.get('/api/admin/users', authMiddleware, adminOnly, async(req, res) => {
    const result = await pool.query('SELECT id,email,name,role,drops FROM users ORDER BY id DESC');
    res.json(result.rows);
});
app.get('/api/admin/stats', authMiddleware, adminOnly, async(req, res) => {
    const revenue = await pool.query("SELECT COALESCE(SUM(total),0) AS v FROM orders WHERE status='confirmed'");
    const totalOrders = await pool.query('SELECT COUNT(*) AS c FROM orders');
    const pendingOrders = await pool.query("SELECT COUNT(*) AS c FROM orders WHERE status='pending'");
    const totalUsers = await pool.query("SELECT COUNT(*) AS c FROM users WHERE role='user'");
    res.json({ revenue: parseInt(revenue.rows[0].v), totalOrders: parseInt(totalOrders.rows[0].c), pendingOrders: parseInt(pendingOrders.rows[0].c), totalUsers: parseInt(totalUsers.rows[0].c), topProducts: [], recentOrders: [] });
});

initDB().then(() => {
    app.listen(PORT, () => console.log(`✅ Cỏ Mềm chạy tại http://localhost:${PORT}`));
}).catch(err => console.error("Lỗi khởi tạo DB:", err));