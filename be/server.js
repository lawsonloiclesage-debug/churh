import 'dotenv/config';
import express from 'express';
import pg from 'pg';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const { Pool, types } = pg;

// Parse PostgreSQL BIGINT (OID 20) as JavaScript Number
types.setTypeParser(20, val => parseInt(val, 10));

const PORT = process.env.PORT || 3000;
const ADMIN_TOKEN = process.env.ADMIN_TOKEN || '';
const MAX_AMOUNT = 10_000_000;
const DATABASE_URL = process.env.DATABASE_URL;

if (!DATABASE_URL) {
  console.warn("ATTENTION : La variable d'environnement DATABASE_URL n'est pas définie.");
}

const pool = new Pool({
  connectionString: DATABASE_URL,
  ssl: DATABASE_URL ? { rejectUnauthorized: false } : false,
});

pool.on('error', (err) => {
  console.error('Erreur inattendue sur un client PostgreSQL inactif :', err);
});

async function initDb() {
  const client = await pool.connect();
  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS deposits (
        id SERIAL PRIMARY KEY,
        montant INTEGER NOT NULL CHECK (montant > 0),
        created_at BIGINT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );
      INSERT INTO settings (key, value) VALUES ('open', '0') ON CONFLICT (key) DO NOTHING;
    `);
    console.log('Base de données PostgreSQL initialisée avec succès.');
  } finally {
    client.release();
  }
}

async function isOpen() {
  const res = await pool.query("SELECT value FROM settings WHERE key = 'open'");
  return res.rows[0]?.value === '1';
}

async function setOpen(open) {
  await pool.query("UPDATE settings SET value = $1 WHERE key = 'open'", [open ? '1' : '0']);
}

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '1kb' }));
app.use(express.static(path.join(path.dirname(fileURLToPath(import.meta.url)), 'public')));

// Anti-spam : 20 dépôts par minute et par adresse IP
const hits = new Map();
function rateLimit(req, res, next) {
  const now = Date.now();
  const recent = (hits.get(req.ip) || []).filter(t => now - t < 60_000);
  if (recent.length >= 20) return res.status(429).json({ error: 'Trop de dépôts, attends une minute.' });
  hits.set(req.ip, [...recent, now]);
  next();
}

// Accès réservé à la finance : en-tête  Authorization: Bearer <ADMIN_TOKEN>
function admin(req, res, next) {
  if (!ADMIN_TOKEN) return res.status(503).json({ error: 'ADMIN_TOKEN non défini sur le serveur.' });
  const given = Buffer.from((req.get('authorization') || '').replace(/^Bearer /, ''));
  const wanted = Buffer.from(ADMIN_TOKEN);
  if (given.length !== wanted.length || !crypto.timingSafeEqual(given, wanted)) {
    return res.status(401).json({ error: 'Accès refusé.' });
  }
  next();
}

app.get('/api/health', async (_req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// Public : savoir si les dépôts sont ouverts
app.get('/api/status', async (_req, res) => {
  try {
    res.json({ open: await isOpen() });
  } catch (err) {
    console.error('Erreur GET /api/status :', err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// Finance : ouvrir ou fermer les dépôts  {"open": true|false}
app.put('/api/status', admin, async (req, res) => {
  if (typeof req.body?.open !== 'boolean') {
    return res.status(400).json({ error: 'Envoie {"open": true} ou {"open": false}.' });
  }
  try {
    await setOpen(req.body.open);
    res.json({ open: await isOpen() });
  } catch (err) {
    console.error('Erreur PUT /api/status :', err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// Public : enregistrer un montant (aucun nom stocké)
app.post('/api/deposits', rateLimit, async (req, res) => {
  try {
    if (!await isOpen()) {
      return res.status(403).json({ error: 'Les dépôts sont fermés pour le moment.' });
    }
    const montant = Number(req.body?.montant);
    if (!Number.isInteger(montant) || montant < 1 || montant > MAX_AMOUNT) {
      return res.status(400).json({ error: `Montant invalide (1 à ${MAX_AMOUNT}).` });
    }
    const { rows } = await pool.query(
      'INSERT INTO deposits (montant, created_at) VALUES ($1, $2) RETURNING id',
      [montant, Date.now()]
    );
    res.status(201).json({ id: rows[0].id, montant });
  } catch (err) {
    console.error('Erreur POST /api/deposits :', err);
    res.status(500).json({ error: 'Erreur lors de l’enregistrement du dépôt.' });
  }
});

// Public : liste anonyme des montants, pour tracer le graphique
app.get('/api/deposits', async (_req, res) => {
  try {
    const { rows } = await pool.query(
      'SELECT id, montant, created_at AS date FROM deposits ORDER BY created_at, id'
    );
    res.json({
      deposits: rows.map(r => ({
        id: r.id,
        montant: Number(r.montant),
        date: Number(r.date)
      }))
    });
  } catch (err) {
    console.error('Erreur GET /api/deposits :', err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// Public : statistiques globales
app.get('/api/stats', async (_req, res) => {
  try {
    const totalsQuery = pool.query(
      'SELECT COUNT(*)::int AS count, COALESCE(SUM(montant), 0)::bigint AS total, COALESCE(MAX(montant), 0)::int AS max, COALESCE(AVG(montant), 0)::float AS average FROM deposits'
    );
    const perDayQuery = pool.query(`
      SELECT to_char(to_timestamp(created_at / 1000.0) AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS day,
             COUNT(*)::int AS count,
             COALESCE(SUM(montant), 0)::bigint AS total
      FROM deposits
      GROUP BY day
      ORDER BY day
    `);

    const [totalsRes, perDayRes] = await Promise.all([totalsQuery, perDayQuery]);
    const t = totalsRes.rows[0];

    res.json({
      count: Number(t.count),
      total: Number(t.total),
      max: Number(t.max),
      average: Math.round(Number(t.average)),
      perDay: perDayRes.rows.map(p => ({
        day: p.day,
        count: Number(p.count),
        total: Number(p.total)
      }))
    });
  } catch (err) {
    console.error('Erreur GET /api/stats :', err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// Finance : export CSV pour Excel
app.get('/api/export.csv', admin, async (_req, res) => {
  try {
    const { rows } = await pool.query(
      'SELECT id, montant, created_at AS date FROM deposits ORDER BY created_at, id'
    );
    const lines = rows.map(r => `${r.id},${r.montant},${new Date(Number(r.date)).toISOString()}`);
    res.type('text/csv').send(['id,montant,date', ...lines].join('\n'));
  } catch (err) {
    console.error('Erreur GET /api/export.csv :', err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// Finance : corriger une erreur de saisie
app.delete('/api/deposits/:id', admin, async (req, res) => {
  try {
    const result = await pool.query('DELETE FROM deposits WHERE id = $1', [Number(req.params.id)]);
    res.status(result.rowCount ? 200 : 404).json({ deleted: result.rowCount });
  } catch (err) {
    console.error('Erreur DELETE /api/deposits/:id :', err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// Fermeture propre des connexions
const shutdown = async () => {
  console.log('Arrêt du serveur et fermeture du pool de connexions...');
  await pool.end();
  process.exit(0);
};

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);

async function start() {
  try {
    await initDb();
    app.listen(PORT, () => console.log(`Projet Ados : http://localhost:${PORT}`));
  } catch (err) {
    console.error('Impossible de démarrer l’application :', err);
    process.exit(1);
  }
}

start();
