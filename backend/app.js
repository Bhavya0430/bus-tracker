const express = require('express');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');
const client = require('prom-client');

const STATUSES = ['Not started', 'Running', 'Delayed', 'Reached'];
const LIVE_STATUSES = ['Running', 'Delayed'];
const OFFLINE_AFTER_MS = 60_000;

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

function createApp({ dbPath = ':memory:', apiKey = '', onUpdate = () => {} } = {}) {
  const db = new DatabaseSync(dbPath);
  db.exec(`
    CREATE TABLE IF NOT EXISTS buses (
      id         TEXT PRIMARY KEY,
      route      TEXT NOT NULL,
      lat        REAL,
      lng        REAL,
      speed      REAL NOT NULL DEFAULT 0,
      status     TEXT NOT NULL DEFAULT 'Not started',
      updated_at TEXT
    )
  `);

  const toBus = (r) => ({
    id: r.id,
    route: r.route,
    lat: r.lat,
    lng: r.lng,
    speed: r.speed,
    status: r.status,
    updatedAt: r.updated_at,
    offline:
      LIVE_STATUSES.includes(r.status) &&
      (!r.updated_at || Date.now() - Date.parse(r.updated_at) > OFFLINE_AFTER_MS),
  });

  const getBus = (id) => {
    const row = db.prepare('SELECT * FROM buses WHERE id = ?').get(id);
    return row ? toBus(row) : null;
  };

  // Prometheus metrics
  const register = new client.Registry();
  client.collectDefaultMetrics({ register });
  const updatesTotal = new client.Counter({
    name: 'bus_location_updates_total',
    help: 'Total location updates received',
    registers: [register],
  });
  new client.Gauge({
    name: 'buses_active',
    help: 'Buses running or delayed that reported in the last 60 seconds',
    registers: [register],
    collect() {
      const rows = db.prepare('SELECT * FROM buses').all().map(toBus);
      this.set(rows.filter((b) => LIVE_STATUSES.includes(b.status) && !b.offline).length);
    },
  });
  new client.Gauge({
    name: 'buses_offline',
    help: 'Buses running or delayed with no update for over 60 seconds',
    registers: [register],
    collect() {
      const rows = db.prepare('SELECT * FROM buses').all().map(toBus);
      this.set(rows.filter((b) => b.offline).length);
    },
  });

  const requireKey = (req, res, next) => {
    if (apiKey && req.get('x-api-key') !== apiKey) {
      return res.status(401).json({ error: 'Missing or invalid API key' });
    }
    next();
  };

  const app = express();
  app.use(express.json());
  app.use(express.static(path.join(__dirname, 'public')));

  app.get('/health', (_req, res) => res.json({ status: 'ok' }));

  app.get('/metrics', async (_req, res) => {
    res.set('Content-Type', register.contentType);
    res.end(await register.metrics());
  });

  app.get('/api/buses', (_req, res) => {
    const rows = db.prepare('SELECT * FROM buses ORDER BY id').all();
    res.json(rows.map(toBus));
  });

  app.get('/api/buses/:id', (req, res) => {
    const bus = getBus(req.params.id);
    if (!bus) return res.status(404).json({ error: 'Bus not found' });
    res.json(bus);
  });

  app.post('/api/buses', requireKey, (req, res) => {
    const { id, route } = req.body || {};
    if (typeof id !== 'string' || !id.trim() || typeof route !== 'string' || !route.trim()) {
      return res.status(400).json({ error: 'id and route are required strings' });
    }
    if (getBus(id)) return res.status(409).json({ error: 'Bus already exists' });
    db.prepare('INSERT INTO buses (id, route) VALUES (?, ?)').run(id.trim(), route.trim());
    const bus = getBus(id.trim());
    onUpdate(bus);
    res.status(201).json(bus);
  });

  app.post('/api/buses/:id/location', requireKey, (req, res) => {
    const bus = getBus(req.params.id);
    if (!bus) return res.status(404).json({ error: 'Bus not found' });

    const { lat, lng, speed = 0, status } = req.body || {};
    if (!isNum(lat) || lat < -90 || lat > 90 || !isNum(lng) || lng < -180 || lng > 180) {
      return res.status(400).json({ error: 'lat and lng must be valid numbers' });
    }
    if (!isNum(speed) || speed < 0) {
      return res.status(400).json({ error: 'speed must be a number >= 0' });
    }
    if (status !== undefined && !STATUSES.includes(status)) {
      return res.status(400).json({ error: `status must be one of: ${STATUSES.join(', ')}` });
    }

    // A bus that reports a position without a status is assumed to be running.
    const nextStatus = status ?? (bus.status === 'Not started' ? 'Running' : bus.status);
    db.prepare(
      'UPDATE buses SET lat = ?, lng = ?, speed = ?, status = ?, updated_at = ? WHERE id = ?'
    ).run(lat, lng, speed, nextStatus, new Date().toISOString(), req.params.id);

    updatesTotal.inc();
    const updated = getBus(req.params.id);
    onUpdate(updated);
    res.json(updated);
  });

  app.patch('/api/buses/:id/status', requireKey, (req, res) => {
    const bus = getBus(req.params.id);
    if (!bus) return res.status(404).json({ error: 'Bus not found' });

    const { status } = req.body || {};
    if (!STATUSES.includes(status)) {
      return res.status(400).json({ error: `status must be one of: ${STATUSES.join(', ')}` });
    }
    db.prepare('UPDATE buses SET status = ?, updated_at = ? WHERE id = ?').run(
      status,
      new Date().toISOString(),
      req.params.id
    );
    const updated = getBus(req.params.id);
    onUpdate(updated);
    res.json(updated);
  });

  app.use((err, _req, res, _next) => {
    if (err.type === 'entity.parse.failed') {
      return res.status(400).json({ error: 'Invalid JSON body' });
    }
    console.error(err);
    res.status(500).json({ error: 'Internal server error' });
  });

  app.locals.db = db;
  return app;
}

module.exports = { createApp, STATUSES };
