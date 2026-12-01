const express = require('express');
const Database = require('better-sqlite3');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const cookieParser = require('cookie-parser');
const path = require('path');
const multer = require('multer');
const fs = require('fs');

const app = express();
const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || 'co-mem-demo-secret-change-in-production';

app.use(express.json());
app.use(cookieParser());
app.use(express.static(path.join(__dirname, 'public')));

const db = new Database(path.join(__dirname, 'data.db'));
db.pragma('journal_mode = WAL');

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  name TEXT, phone TEXT, address TEXT,
  role TEXT DEFAULT 'user',
  drops INTEGER DEFAULT 5,
  points INTEGER DEFAULT 0,
  is_locked INTEGER DEFAULT 0,
  created_at TEXT DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS products (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT,
  price INTEGER NOT NULL,
  old_price INTEGER,
  drops INTEGER NOT NULL,
  icon TEXT,
  category TEXT DEFAULT 'new',
  stock INTEGER DEFAULT 999,
  is_active INTEGER DEFAULT 1
);
CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  total INTEGER NOT NULL,
  total_drops INTEGER NOT NULL,
  status TEXT DEFAULT 'pending',
  payment_method TEXT,
  shipping_name TEXT, shipping_phone TEXT, shipping_address TEXT,
  created_at TEXT DEFAULT (datetime('now')),
  confirmed_at TEXT
);
CREATE TABLE IF NOT EXISTS order_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL,
  product_id TEXT NOT NULL,
  product_name TEXT,
  price INTEGER NOT NULL,
  qty INTEGER NOT NULL,
  drops_per_unit INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS gardens (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  tree_name TEXT NOT NULL,
  tree_type TEXT NOT NULL,
  stage_index INTEGER DEFAULT 0,
  water_in_stage INTEGER DEFAULT 0,
  created_at TEXT DEFAULT (datetime('now')),
  completed_at TEXT,
  is_active INTEGER DEFAULT 1
);
CREATE TABLE IF NOT EXISTS logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  text TEXT NOT NULL,
  level TEXT,
  created_at TEXT DEFAULT (datetime('now'))
);
`);

try {
    const pCols = db.prepare("PRAGMA table_info(products)").all().map(c => c.name);
    if (!pCols.includes('old_price')) db.exec('ALTER TABLE products ADD COLUMN old_price INTEGER');
    if (!pCols.includes('category')) db.exec("ALTER TABLE products ADD COLUMN category TEXT DEFAULT 'new'");
    if (!pCols.includes('stock')) db.exec('ALTER TABLE products ADD COLUMN stock INTEGER DEFAULT 999');
    if (!pCols.includes('is_active')) db.exec('ALTER TABLE products ADD COLUMN is_active INTEGER DEFAULT 1');
    const uCols = db.prepare("PRAGMA table_info(users)").all().map(c => c.name);
    if (!uCols.includes('drops')) db.exec('ALTER TABLE users ADD COLUMN drops INTEGER DEFAULT 5');
    if (!uCols.includes('points')) db.exec('ALTER TABLE users ADD COLUMN points INTEGER DEFAULT 0');
    if (!uCols.includes('is_locked')) db.exec('ALTER TABLE users ADD COLUMN is_locked INTEGER DEFAULT 0');
} catch

if (db.prepare('SELECT COUNT(*) AS c FROM products').get().c === 0) {
    const insert = db.prepare('INSERT INTO products (id,name,description,price,old_price,drops,icon,category) VALUES (?,?,?,?,?,?,?,?)');
    const items = [
        ['p1', 'Sữa Rửa Mặt Cho Da Sạm Nám', 'Làm sạch dịu nhẹ, hỗ trợ mờ thâm', 180000, 232000, 3, '🧴', 'new'],
        ['p2', 'Toner Sáng Da Cho Da Sạm Nám', 'Cân bằng da, dưỡng sáng tự nhiên', 250000, 302000, 8, '💧', 'new'],
        ['p3', 'Dầu Gội Cho Tóc Yếu Rụng', 'Thảo dược nuôi dưỡng chân tóc', 270000, 330000, 15, '🧴', 'best'],
        ['p4', 'Dầu Xả Cho Tóc Yếu Rụng', 'Mềm tóc, giảm gãy rụng', 270000, 330000, 15, '🧴', 'best'],
        ['p5', 'Kem Chống Nắng Hây Hây', 'Bảo vệ da, mỏng nhẹ, không bết', 260000, 322000, 20, '☀️', 'sale'],
        ['p6', 'Son Nhã — Sắc Màu Thanh Nhã', 'Son dưỡng màu tự nhiên', 330000, 380000, 30, '💄', 'sale']
    ];
    const tx = db.transaction(() => items.forEach(i => insert.run(...i)));
    tx();
}


function authMiddleware(req, res, next) {
    const token = req.cookies.token;
    if (!token) return res.status(401).json({ error: 'Chưa đăng nhập' });
    try {
        const payload = jwt.verify(token, JWT_SECRET);
        const u = db.prepare('SELECT is_locked FROM users WHERE id=?').get(payload.id);
        if (u && u.is_locked) return res.status(403).json({ error: 'Tài khoản đã bị khóa' });
        req.user = payload;
        next();
    } catch { return res.status(401).json({ error: 'Phiên đăng nhập hết hạn' }); }
}

function adminOnly(req, res, next) {
    if (req.user ? .role !== 'admin') return res.status(403).json({ error: 'Không có quyền' });
    next();
}

function addLog(userId, text, level = null) {
    db.prepare('INSERT INTO logs (user_id,text,level) VALUES (?,?,?)').run(userId, text, level);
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
const upload = multer({
    storage,
    limits: { fileSize: 5 * 1024 * 1024 },
    fileFilter: (req, file, cb) => {
        const ok = /image\/(jpeg|png|webp|gif)/.test(file.mimetype);
        cb(ok ? null : new Error('Chỉ nhận file ảnh'), ok);
    }
});

const TREE_TYPES = [
    { key: 'sau', name: 'Cây Sấu', icon: '🌳', desc: 'Cây gỗ lớn, phù hợp vùng núi phía Bắc' },
    { key: 'bang', name: 'Cây Bàng', icon: '🌴', desc: 'Cây bóng mát, thân thẳng, tán rộng' },
    { key: 'phuong', name: 'Cây Phượng', icon: '🌺', desc: 'Cây hoa đỏ rực, gắn với tuổi học trò' },
    { key: 'da', name: 'Cây Đa', icon: '🌲', desc: 'Cây đa cổ thụ, tán rộng, sống lâu năm' },
    { key: 'xoan', name: 'Cây Xoan', icon: '🍃', desc: 'Cây gỗ nhanh lớn, thân cao' },
    { key: 'diep', name: 'Cây Điệp', icon: '🌸', desc: 'Cây hoa hồng, thường trồng ven đường' }
];
const STAGES = [
    { key: 'seed', name: 'Hạt giống', need: 5, icon: '🟤' },
    { key: 'sprout', name: 'Hạt nảy mầm', need: 8, icon: '🌱' },
    { key: 'seedling', name: 'Cây mầm', need: 12, icon: '🌿' },
    { key: 'sapling', name: 'Cây nhỏ', need: 18, icon: '🌳' },
    { key: 'young', name: 'Cây non', need: 28, icon: '🌳' },
    { key: 'mature', name: 'Cây trưởng thành', need: 40, icon: '��' }
];

/* ================= AUTH ================= */
app.post('/api/register', (req, res) => {
    const { email, password, name } = req.body || {};
    if (!email || !password) return res.status(400).json({ error: 'Thiếu email/mật khẩu' });
    if (password.length < 6) return res.status(400).json({ error: 'Mật khẩu tối thiểu 6 ký tự' });
    if (db.prepare('SELECT id FROM users WHERE email=?').get(email)) return res.status(409).json({ error: 'Email đã được đăng ký' });
    const hash = bcrypt.hashSync(password, 10);
    const info = db.prepare('INSERT INTO users (email,password_hash,name) VALUES (?,?,?)').run(email, hash, name || '');
    addLog(info.lastInsertRowid, '🌱 Chào mừng bạn đến với Cỏ Mềm! Bạn có 5 lượt tưới miễn phí.');
    const token = jwt.sign({ id: info.lastInsertRowid, email, role: 'user' }, JWT_SECRET, { expiresIn: '7d' });
    res.cookie('token', token, { httpOnly: true, sameSite: 'lax', maxAge: 7 * 24 * 3600 * 1000 });
    res.json({ ok: true });
});

app.post('/api/login', (req, res) => {
    const { email, password } = req.body || {};
    const user = db.prepare('SELECT * FROM users WHERE email=?').get(email);
    if (!user || !bcrypt.compareSync(password, user.password_hash)) return res.status(401).json({ error: 'Sai email hoặc mật khẩu' });
    if (user.is_locked) return res.status(403).json({ error: 'Tài khoản đã bị khóa' });
    const token = jwt.sign({ id: user.id, email: user.email, role: user.role }, JWT_SECRET, { expiresIn: '7d' });
    res.cookie('token', token, { httpOnly: true, sameSite: 'lax', maxAge: 7 * 24 * 3600 * 1000 });
    res.json({ ok: true, user: { id: user.id, email: user.email, name: user.name, role: user.role } });
});

app.post('/api/logout', (req, res) => {
    res.clearCookie('token');
    res.json({ ok: true });
});

app.get('/api/me', authMiddleware, (req, res) => {
    const u = db.prepare('SELECT id,email,name,phone,address,role,drops,points FROM users WHERE id=?').get(req.user.id);
    if (!u) return res.status(404).json({ error: 'Không tìm thấy' });
    res.json(u);
});

app.put('/api/me', authMiddleware, (req, res) => {
    const { name, phone, address } = req.body || {};
    db.prepare('UPDATE users SET name=?, phone=?, address=? WHERE id=?').run(name || '', phone || '', address || '', req.user.id);
    addLog(req.user.id, '📝 Đã cập nhật hồ sơ cá nhân.');
    res.json({ ok: true });
});

app.post('/api/me/password', authMiddleware, (req, res) => {
    const { old_password, new_password } = req.body || {};
    if (!old_password || !new_password) return res.status(400).json({ error: 'Thiếu mật khẩu' });
    if (new_password.length < 6) return res.status(400).json({ error: 'Mật khẩu mới tối thiểu 6 ký tự' });
    const u = db.prepare('SELECT * FROM users WHERE id=?').get(req.user.id);
    if (!bcrypt.compareSync(old_password, u.password_hash)) return res.status(401).json({ error: 'Mật khẩu cũ sai' });
    db.prepare('UPDATE users SET password_hash=? WHERE id=?').run(bcrypt.hashSync(new_password, 10), req.user.id);
    addLog(req.user.id, '🔒 Đã đổi mật khẩu.');
    res.json({ ok: true });
});

app.get('/api/me/logs', authMiddleware, (req, res) => {
    res.json(db.prepare('SELECT * FROM logs WHERE user_id=? ORDER BY id DESC LIMIT 50').all(req.user.id));
});

/* ================= NOTIFICATIONS ================= */
app.get('/api/notifications', authMiddleware, (req, res) => {
    const rows = db.prepare(`SELECT id, text, level, created_at FROM logs WHERE user_id=? AND level IN ('notify','up','down') ORDER BY id DESC LIMIT 20`).all(req.user.id);
    res.json(rows);
});
app.post('/api/notifications/read', authMiddleware, (req, res) => {
    db.prepare("UPDATE logs SET level=NULL WHERE user_id=? AND level='notify'").run(req.user.id);
    res.json({ ok: true });
});

/* ================= PRODUCTS ================= */
app.get('/api/products', (req, res) => {
    const { category, q, sort } = req.query;
    let sql = 'SELECT * FROM products WHERE is_active=1';
    const params = [];
    if (category) {
        sql += ' AND category=?';
        params.push(category);
    }
    if (q) {
        sql += ' AND name LIKE ?';
        params.push('%' + q + '%');
    }
    if (sort === 'price_asc') sql += ' ORDER BY price ASC';
    else if (sort === 'price_desc') sql += ' ORDER BY price DESC';
    else sql += ' ORDER BY rowid DESC';
    res.json(db.prepare(sql).all(...params));
});

app.get('/api/products/:id', (req, res) => {
    const p = db.prepare('SELECT * FROM products WHERE id=?').get(req.params.id);
    if (!p) return res.status(404).json({ error: 'Không tìm thấy sản phẩm' });
    res.json(p);
});

/* ================= ORDERS ================= */
app.post('/api/orders', authMiddleware, (req, res) => {
    const { items, shipping, payment_method } = req.body || {};
    if (!Array.isArray(items) || items.length === 0) return res.status(400).json({ error: 'Giỏ hàng trống' });
    if (!shipping ? .name || !shipping ? .phone || !shipping ? .address) return res.status(400).json({ error: 'Thiếu thông tin giao hàng' });
    const productStmt = db.prepare('SELECT * FROM products WHERE id=? AND is_active=1');
    let total = 0,
        totalDrops = 0;
    const resolved = [];
    for (const it of items) {
        const p = productStmt.get(it.id);
        if (!p) return res.status(400).json({ error: `Sản phẩm ${it.id} không tồn tại` });
        const qty = Math.max(1, parseInt(it.qty) || 1);
        if (p.stock < qty) return res.status(400).json({ error: `Sản phẩm ${p.name} không đủ hàng (còn ${p.stock})` });
        total += p.price * qty;
        totalDrops += p.drops * qty;
        resolved.push({ p, qty });
    }
    const createOrder = db.transaction(() => {
        const info = db.prepare('INSERT INTO orders (user_id,total,total_drops,status,payment_method,shipping_name,shipping_phone,shipping_address) VALUES (?,?,?,?,?,?,?,?)').run(req.user.id, total, totalDrops, 'pending', payment_method || 'cod', shipping.name, shipping.phone, shipping.address);
        const orderId = info.lastInsertRowid;
        const insItem = db.prepare('INSERT INTO order_items (order_id,product_id,product_name,price,qty,drops_per_unit) VALUES (?,?,?,?,?,?)');
        const decStock = db.prepare('UPDATE products SET stock = stock - ? WHERE id=?');
        resolved.forEach(({ p, qty }) => {
            insItem.run(orderId, p.id, p.name, p.price, qty, p.drops);
            decStock.run(qty, p.id);
        });
        addLog(req.user.id, `🛒 Đã tạo đơn hàng #${orderId} — chờ xác nhận thanh toán.`);
        return orderId;
    });
    const orderId = createOrder();
    res.json({ ok: true, order_id: orderId, total, total_drops: totalDrops });
});

app.get('/api/orders', authMiddleware, (req, res) => {
    const orders = db.prepare('SELECT * FROM orders WHERE user_id=? ORDER BY id DESC').all(req.user.id);
    res.json(orders);
});

app.get('/api/orders/:id', authMiddleware, (req, res) => {
    const o = db.prepare('SELECT * FROM orders WHERE id=? AND user_id=?').get(req.params.id, req.user.id);
    if (!o) return res.status(404).json({ error: 'Không tìm thấy đơn' });
    o.items = db.prepare('SELECT * FROM order_items WHERE order_id=?').all(o.id);
    res.json(o);
});

app.post('/api/orders/:id/confirm', authMiddleware, (req, res) => {
    const orderId = parseInt(req.params.id);
    const order = db.prepare('SELECT * FROM orders WHERE id=? AND user_id=?').get(orderId, req.user.id);
    if (!order) return res.status(404).json({ error: 'Không tìm thấy đơn' });
    if (order.status !== 'pending') return res.status(400).json({ error: 'Đơn đã được xử lý' });
    const tx = db.transaction(() => {
        db.prepare("UPDATE orders SET status='confirmed', confirmed_at=datetime('now') WHERE id=?").run(orderId);
        db.prepare('UPDATE users SET drops = drops + ? WHERE id=?').run(order.total_drops, req.user.id);
        addLog(req.user.id, `✅ Đơn hàng #${orderId} đã xác nhận → nhận +${order.total_drops} lượt tưới.`, 'notify');
    });
    tx();
    res.json({ ok: true, drops_added: order.total_drops });
});

/* ================= GARDEN ================= */
app.get('/api/tree-types', (req, res) => res.json({ types: TREE_TYPES, stages: STAGES }));

app.get('/api/garden', authMiddleware, (req, res) => {
    const trees = db.prepare('SELECT * FROM gardens WHERE user_id=? AND is_active=1 ORDER BY id DESC').all(req.user.id);
    const user = db.prepare('SELECT drops, points FROM users WHERE id=?').get(req.user.id);
    res.json({ trees, drops: user.drops, points: user.points, types: TREE_TYPES, stages: STAGES });
});

app.post('/api/garden', authMiddleware, (req, res) => {
    const { tree_type, tree_name } = req.body || {};
    if (!tree_type || !tree_name) return res.status(400).json({ error: 'Thiếu loại cây hoặc tên cây' });
    const type = TREE_TYPES.find(t => t.key === tree_type);
    if (!type) return res.status(400).json({ error: 'Loại cây không hợp lệ' });
    if (tree_name.trim().length < 1 || tree_name.trim().length > 40) return res.status(400).json({ error: 'Tên cây phải từ 1 đến 40 ký tự' });
    const info = db.prepare('INSERT INTO gardens (user_id, tree_name, tree_type) VALUES (?,?,?)').run(req.user.id, tree_name.trim(), tree_type);
    addLog(req.user.id, `🌰 Bạn đã gieo hạt giống ${type.name} và đặt tên là "${tree_name.trim()}".`);
    res.json({ ok: true, tree_id: info.lastInsertRowid });
});

app.post('/api/garden/:id/water', authMiddleware, (req, res) => {
    const treeId = parseInt(req.params.id);
    const tree = db.prepare('SELECT * FROM gardens WHERE id=? AND user_id=? AND is_active=1').get(treeId, req.user.id);
    if (!tree) return res.status(404).json({ error: 'Không tìm thấy cây' });
    if (tree.stage_index >= STAGES.length - 1 && tree.water_in_stage >= STAGES[STAGES.length - 1].need) return res.status(400).json({ error: 'Cây đã trưởng thành hoàn chỉnh' });
    const user = db.prepare('SELECT drops, points FROM users WHERE id=?').get(req.user.id);
    if (user.drops <= 0) return res.status(400).json({ error: 'Hết lượt tưới. Mua sản phẩm để nhận thêm.' });
    const tx = db.transaction(() => {
        let stage_index = tree.stage_index,
            water_in_stage = tree.water_in_stage + 1;
        let drops = user.drops - 1,
            points = user.points + 2;
        const stage = STAGES[stage_index];
        let message, level = null,
            completed = false;
        if (water_in_stage >= stage.need) {
            water_in_stage = 0;
            if (stage_index < STAGES.length - 1) {
                stage_index++;
                message = `🌿 ${tree.tree_name} đã phát triển thành ${STAGES[stage_index].name}!`;
                level = 'up';
            } else {
                water_in_stage = stage.need;
                message = `🌳 ${tree.tree_name} đã là cây trưởng thành hoàn chỉnh!`;
            }
        } else {
            message = `💧 Tưới nước cho ${tree.tree_name} (+1 giọt). ${water_in_stage}/${stage.need} giọt để lên "${STAGES[Math.min(stage_index + 1, STAGES.length - 1)].name}".`;
        }
        if (stage_index === STAGES.length - 1 && water_in_stage >= STAGES[stage_index].need) {
            completed = true;
            points += 50;
            message = `🌳 ${tree.tree_name} đã hoàn thành!`;
            level = 'up';
        }
        db.prepare('UPDATE gardens SET stage_index=?, water_in_stage=?, completed_at=? WHERE id=?').run(stage_index, water_in_stage, completed ? new Date().toISOString() : null, treeId);
        db.prepare('UPDATE users SET drops=?, points=? WHERE id=?').run(drops, points, req.user.id);
        addLog(req.user.id, message, level);
        return { stage_index, water_in_stage, drops, points, message, level, completed };
    });
    res.json(tx());
});

app.delete('/api/garden/:id', authMiddleware, (req, res) => {
    const treeId = parseInt(req.params.id);
    const tree = db.prepare('SELECT * FROM gardens WHERE id=? AND user_id=? AND is_active=1').get(treeId, req.user.id);
    if (!tree) return res.status(404).json({ error: 'Không tìm thấy cây' });
    if (tree.completed_at) return res.status(400).json({ error: 'Không thể xóa cây đã hoàn thành' });
    db.prepare('UPDATE gardens SET is_active=0 WHERE id=?').run(treeId);
    res.json({ ok: true });
});

/* ================= ADMIN ================= */
app.get('/api/admin/orders', authMiddleware, adminOnly, (req, res) => {
    const { status } = req.query;
    const sql = status ?
        'SELECT o.*, u.email AS user_email FROM orders o JOIN users u ON u.id=o.user_id WHERE o.status=? ORDER BY o.id DESC' :
        'SELECT o.*, u.email AS user_email FROM orders o JOIN users u ON u.id=o.user_id ORDER BY o.id DESC';
    res.json(db.prepare(sql).all(...(status ? [status] : [])));
});

app.get('/api/admin/orders/:id', authMiddleware, adminOnly, (req, res) => {
    const o = db.prepare('SELECT o.*, u.email AS user_email FROM orders o JOIN users u ON u.id=o.user_id WHERE o.id=?').get(req.params.id);
    if (!o) return res.status(404).json({ error: 'Không tìm thấy đơn' });
    o.items = db.prepare('SELECT * FROM order_items WHERE order_id=?').all(o.id);
    res.json(o);
});

app.post('/api/admin/orders/:id/confirm', authMiddleware, adminOnly, (req, res) => {
    const orderId = parseInt(req.params.id);
    const order = db.prepare('SELECT * FROM orders WHERE id=?').get(orderId);
    if (!order) return res.status(404).json({ error: 'Không tìm thấy đơn' });
    if (order.status !== 'pending') return res.status(400).json({ error: 'Đơn đã được xử lý' });
    const tx = db.transaction(() => {
        db.prepare("UPDATE orders SET status='confirmed', confirmed_at=datetime('now') WHERE id=?").run(orderId);
        db.prepare('UPDATE users SET drops = drops + ? WHERE id=?').run(order.total_drops, order.user_id);
        addLog(order.user_id, `✅ Đơn hàng #${orderId} đã được xác nhận. Bạn nhận +${order.total_drops} lượt tưới!`, 'notify');
    });
    tx();
    res.json({ ok: true });
});

app.post('/api/admin/orders/:id/cancel', authMiddleware, adminOnly, (req, res) => {
    const orderId = parseInt(req.params.id);
    const order = db.prepare('SELECT * FROM orders WHERE id=?').get(orderId);
    if (!order) return res.status(404).json({ error: 'Không tìm thấy đơn' });
    if (order.status !== 'pending') return res.status(400).json({ error: 'Đơn đã được xử lý' });
    const tx = db.transaction(() => {
        db.prepare("UPDATE orders SET status='cancelled' WHERE id=?").run(orderId);
        const items = db.prepare('SELECT * FROM order_items WHERE order_id=?').all(orderId);
        const incStock = db.prepare('UPDATE products SET stock = stock + ? WHERE id=?');
        items.forEach(i => incStock.run(i.qty, i.product_id));
        addLog(order.user_id, `❌ Đơn hàng #${orderId} đã bị hủy bởi admin.`, 'notify');
    });
    tx();
    res.json({ ok: true });
});

app.get('/api/admin/products', authMiddleware, adminOnly, (req, res) => {
    res.json(db.prepare('SELECT * FROM products ORDER BY rowid DESC').all());
});

app.post('/api/admin/products', authMiddleware, adminOnly, (req, res) => {
    const { id, name, description, price, old_price, drops, category, stock } = req.body || {};
    if (!id || !name || !price) return res.status(400).json({ error: 'Thiếu id/tên/giá' });
    if (db.prepare('SELECT id FROM products WHERE id=?').get(id)) return res.status(409).json({ error: 'ID sản phẩm đã tồn tại' });
    db.prepare('INSERT INTO products (id,name,description,price,old_price,drops,icon,category,stock) VALUES (?,?,?,?,?,?,?,?,?)')
        .run(id, name, description || '', price, old_price || null, drops || 0, '🌿', category || 'new', stock || 999);
    res.json({ ok: true });
});

app.put('/api/admin/products/:id', authMiddleware, adminOnly, (req, res) => {
    const { name, description, price, old_price, drops, category, stock, is_active } = req.body || {};
    db.prepare('UPDATE products SET name=?, description=?, price=?, old_price=?, drops=?, category=?, stock=?, is_active=? WHERE id=?')
        .run(name, description || '', price, old_price || null, drops || 0, category || 'new', stock || 999, is_active ? 1 : 0, req.params.id);
    res.json({ ok: true });
});

app.delete('/api/admin/products/:id', authMiddleware, adminOnly, (req, res) => {
    db.prepare('UPDATE products SET is_active=0 WHERE id=?').run(req.params.id);
    res.json({ ok: true });
});

app.post('/api/admin/products/:id/image', authMiddleware, adminOnly, upload.single('image'), (req, res) => {
    if (!req.file) return res.status(400).json({ error: 'Không có file' });
    const imgPath = '/images/' + req.file.filename;
    db.prepare('UPDATE products SET icon=? WHERE id=?').run(imgPath, req.params.id);
    res.json({ ok: true, path: imgPath });
});

app.get('/api/admin/users', authMiddleware, adminOnly, (req, res) => {
    res.json(db.prepare('SELECT id,email,name,phone,address,role,drops,points,is_locked,created_at FROM users ORDER BY id DESC').all());
});

app.post('/api/admin/users/:id/toggle-lock', authMiddleware, adminOnly, (req, res) => {
    const u = db.prepare('SELECT * FROM users WHERE id=?').get(req.params.id);
    if (!u) return res.status(404).json({ error: 'Không tìm thấy user' });
    if (u.role === 'admin') return res.status(400).json({ error: 'Không thể khóa admin' });
    db.prepare('UPDATE users SET is_locked=? WHERE id=?').run(u.is_locked ? 0 : 1, u.id);
    res.json({ ok: true, is_locked: !u.is_locked });
});

app.post('/api/admin/users/:id/toggle-admin', authMiddleware, adminOnly, (req, res) => {
    const u = db.prepare('SELECT * FROM users WHERE id=?').get(req.params.id);
    if (!u) return res.status(404).json({ error: 'Không tìm thấy user' });
    if (u.email === 'admin@comem.local') return res.status(400).json({ error: 'Không thể hạ quyền admin gốc' });
    const newRole = u.role === 'admin' ? 'user' : 'admin';
    db.prepare('UPDATE users SET role=? WHERE id=?').run(newRole, u.id);
    res.json({ ok: true, role: newRole });
});

app.get('/api/admin/stats', authMiddleware, adminOnly, (req, res) => {
    const revenue = db.prepare("SELECT COALESCE(SUM(total),0) AS v FROM orders WHERE status='confirmed'").get().v;
    const totalOrders = db.prepare('SELECT COUNT(*) AS c FROM orders').get().c;
    const pendingOrders = db.prepare("SELECT COUNT(*) AS c FROM orders WHERE status='pending'").get().c;
    const totalUsers = db.prepare("SELECT COUNT(*) AS c FROM users WHERE role='user'").get().c;
    const totalProducts = db.prepare('SELECT COUNT(*) AS c FROM products WHERE is_active=1').get().c;
    const topProducts = db.prepare(`SELECT product_name, SUM(qty) AS sold FROM order_items GROUP BY product_id ORDER BY sold DESC LIMIT 5`).all();
    const recentOrders = db.prepare(`SELECT o.id, o.total, o.status, o.created_at, u.email AS user_email FROM orders o JOIN users u ON u.id=o.user_id ORDER BY o.id DESC LIMIT 5`).all();
    res.json({ revenue, totalOrders, pendingOrders, totalUsers, totalProducts, topProducts, recentOrders });
});

/* ================= SEED ADMIN ================= */
const adminEmail = 'admin@comem.local';
if (!db.prepare('SELECT id FROM users WHERE email=?').get(adminEmail)) {
    const hash = bcrypt.hashSync('admin123', 10);
    db.prepare('INSERT INTO users (email,password_hash,name,role) VALUES (?,?,?,?)').run(adminEmail, hash, 'Admin', 'admin');
    console.log('👑 Admin demo:', adminEmail, '/ admin123');
}

app.listen(PORT, () => {
    console.log(`✅ Cỏ Mềm chạy tại http://localhost:${PORT}`);
});