import 'dotenv/config';
import express from 'express';
import session from 'express-session';
import SQLiteStoreFactory from 'connect-sqlite3';
import bcrypt from 'bcryptjs';
import multer from 'multer';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';
const DATA_DIR = path.join(__dirname, 'data');
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

// First start with an empty data dir: copy the bundled photos so the gallery is not blank.
const SEED_DIR = path.join(__dirname, 'seed');
if (!fs.existsSync(path.join(DATA_DIR, 'photos.json')) && fs.existsSync(path.join(SEED_DIR, 'photos.json'))) {
  const seedUploads = path.join(SEED_DIR, 'uploads');
  for (const f of fs.readdirSync(seedUploads)) fs.copyFileSync(path.join(seedUploads, f), path.join(UPLOAD_DIR, f));
  fs.copyFileSync(path.join(SEED_DIR, 'photos.json'), path.join(DATA_DIR, 'photos.json'));
}

const username = process.env.ADMIN_USERNAME;
const password = process.env.ADMIN_PASSWORD;
const sessionSecret = process.env.SESSION_SECRET;

if (!username || !password || !sessionSecret || sessionSecret.length < 32) {
  console.error('Set ADMIN_USERNAME, ADMIN_PASSWORD and a SESSION_SECRET of at least 32 characters in .env.');
  process.exit(1);
}
if (isProduction && password === 'adad1') {
  console.error('For production, change ADMIN_PASSWORD from the starter password before deploying.');
  process.exit(1);
}

const passwordHash = bcrypt.hashSync(password, 12);
const SQLiteStore = SQLiteStoreFactory(session);

app.set('trust proxy', 1);
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
      fontSrc: ["'self'", "https://fonts.gstatic.com", "data:"],
      mediaSrc: ["'self'", "blob:"],
      imgSrc: ["'self'", "data:", "blob:"],
      scriptSrc: ["'self'"],
      connectSrc: ["'self'"],
      objectSrc: ["'none'"],
      frameAncestors: ["'none'"],
      upgradeInsecureRequests: isProduction ? [] : null
    }
  }
}));
app.use(express.json({ limit: '100kb' }));
app.use(session({
  store: new SQLiteStore({ db: 'sessions.sqlite', dir: DATA_DIR }),
  name: 'adamin.sid',
  secret: sessionSecret,
  resave: false,
  saveUninitialized: false,
  rolling: true,
  cookie: {
    httpOnly: true,
    secure: isProduction,
    sameSite: 'strict',
    maxAge: 1000 * 60 * 60 * 8
  }
}));

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 8,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Too many login attempts. Try again in 15 minutes.' }
});

function requireAdmin(req, res, next) {
  if (req.session?.admin === true) return next();
  return res.status(401).json({ error: 'Please log in first.' });
}

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOAD_DIR),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    cb(null, `${crypto.randomUUID()}${ext}`);
  }
});
const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    const allowed = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
    cb(allowed.includes(file.mimetype) ? null : new Error('Only JPG, PNG, WEBP and GIF images are allowed.'), allowed.includes(file.mimetype));
  }
});

const DB_FILE = path.join(DATA_DIR, 'photos.json');
function readPhotos() {
  try { return JSON.parse(fs.readFileSync(DB_FILE, 'utf8')); }
  catch { return []; }
}
function writePhotos(items) {
  fs.writeFileSync(DB_FILE, JSON.stringify(items, null, 2));
}
function safePhoto(p) {
  return { id: p.id, caption: p.caption, alt: p.alt, image: `/uploads/${encodeURIComponent(p.filename)}` };
}
app.use('/uploads', express.static(UPLOAD_DIR, {
  fallthrough: false,
  immutable: true,
  maxAge: '7d',
  setHeaders(res) { res.setHeader('X-Content-Type-Options', 'nosniff'); }
}));

app.get('/api/session', (req, res) => {
  res.json({ loggedIn: req.session?.admin === true, username: req.session?.admin ? username : null });
});
app.post('/api/login', loginLimiter, async (req, res, next) => {
  try {
    const suppliedUser = String(req.body?.username || '');
    const suppliedPass = String(req.body?.password || '');
    const userOk = suppliedUser.length === username.length &&
      crypto.timingSafeEqual(Buffer.from(suppliedUser), Buffer.from(username));
    const passOk = await bcrypt.compare(suppliedPass, passwordHash);
    if (!userOk || !passOk) return res.status(401).json({ error: 'Incorrect username or password.' });
    req.session.regenerate(err => {
      if (err) return next(err);
      req.session.admin = true;
      req.session.save(err2 => {
        if (err2) return next(err2);
        res.json({ ok: true });
      });
    });
  } catch (e) { next(e); }
});
app.post('/api/logout', requireAdmin, (req, res, next) => {
  req.session.destroy(err => {
    if (err) return next(err);
    res.clearCookie('adamin.sid', { httpOnly: true, sameSite: 'strict', secure: isProduction });
    res.json({ ok: true });
  });
});

app.get('/api/photos', (_req, res) => {
  res.json(readPhotos().map(safePhoto));
});
app.post('/api/photos', requireAdmin, upload.single('photo'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Choose a photo.' });
  const photos = readPhotos();
  const item = {
    id: crypto.randomUUID(),
    filename: req.file.filename,
    caption: String(req.body.caption || '').slice(0, 100),
    alt: String(req.body.alt || '').slice(0, 160)
  };
  photos.unshift(item);
  writePhotos(photos);
  res.status(201).json(safePhoto(item));
});
app.patch('/api/photos/:id', requireAdmin, upload.single('photo'), (req, res) => {
  const photos = readPhotos();
  const item = photos.find(p => p.id === req.params.id);
  if (!item) return res.status(404).json({ error: 'Photo not found.' });
  item.caption = String(req.body.caption || '').slice(0, 100);
  item.alt = String(req.body.alt || '').slice(0, 160);
  if (req.file) {
    const old = path.join(UPLOAD_DIR, item.filename);
    item.filename = req.file.filename;
    if (fs.existsSync(old)) fs.unlinkSync(old);
  }
  writePhotos(photos);
  res.json(safePhoto(item));
});
app.delete('/api/photos/:id', requireAdmin, (req, res) => {
  const photos = readPhotos();
  const item = photos.find(p => p.id === req.params.id);
  if (!item) return res.status(404).json({ error: 'Photo not found.' });
  const filename = path.join(UPLOAD_DIR, item.filename);
  if (fs.existsSync(filename)) fs.unlinkSync(filename);
  writePhotos(photos.filter(p => p.id !== item.id));
  res.json({ ok: true });
});

app.use(express.static(path.join(__dirname, 'public')));
app.get('*', (_req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));
app.use((err, _req, res, _next) => {
  console.error(err);
  const status = err instanceof multer.MulterError ? 400 : 500;
  res.status(status).json({ error: err.message || 'Server error.' });
});

app.listen(PORT, () => console.log(`ADAMIN fanpage running on http://localhost:${PORT}`));
