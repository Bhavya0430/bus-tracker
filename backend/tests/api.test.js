const request = require('supertest');
const { createApp } = require('../app');

describe('Bus tracker API', () => {
  let app;
  let updates;

  beforeEach(() => {
    updates = [];
    app = createApp({ onUpdate: (bus) => updates.push(bus) });
  });

  afterEach(() => app.locals.db.close());

  test('health check returns ok', async () => {
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
  });

  test('registers a bus and lists it', async () => {
    const created = await request(app).post('/api/buses').send({ id: 'BUS-01', route: 'Gate to Hostel' });
    expect(created.status).toBe(201);
    expect(created.body.status).toBe('Not started');

    const list = await request(app).get('/api/buses');
    expect(list.body).toHaveLength(1);
    expect(list.body[0].id).toBe('BUS-01');
  });

  test('rejects a duplicate bus', async () => {
    await request(app).post('/api/buses').send({ id: 'BUS-01', route: 'A' });
    const res = await request(app).post('/api/buses').send({ id: 'BUS-01', route: 'A' });
    expect(res.status).toBe(409);
  });

  test('location update stores position, sets Running, and notifies listeners', async () => {
    await request(app).post('/api/buses').send({ id: 'BUS-01', route: 'A' });
    const res = await request(app)
      .post('/api/buses/BUS-01/location')
      .send({ lat: 17.38, lng: 78.48, speed: 32 });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ lat: 17.38, lng: 78.48, speed: 32, status: 'Running', offline: false });
    expect(updates.at(-1).id).toBe('BUS-01');
  });

  test('rejects invalid coordinates', async () => {
    await request(app).post('/api/buses').send({ id: 'BUS-01', route: 'A' });
    const res = await request(app).post('/api/buses/BUS-01/location').send({ lat: 999, lng: 78 });
    expect(res.status).toBe(400);
  });

  test('returns 404 for an unknown bus', async () => {
    const res = await request(app).post('/api/buses/NOPE/location').send({ lat: 1, lng: 1 });
    expect(res.status).toBe(404);
  });

  test('status can be changed and invalid values are rejected', async () => {
    await request(app).post('/api/buses').send({ id: 'BUS-01', route: 'A' });
    const ok = await request(app).patch('/api/buses/BUS-01/status').send({ status: 'Delayed' });
    expect(ok.body.status).toBe('Delayed');
    const bad = await request(app).patch('/api/buses/BUS-01/status').send({ status: 'Flying' });
    expect(bad.status).toBe(400);
  });

  test('a running bus with no recent update is flagged offline', async () => {
    await request(app).post('/api/buses').send({ id: 'BUS-01', route: 'A' });
    await request(app).post('/api/buses/BUS-01/location').send({ lat: 1, lng: 1 });
    app.locals.db
      .prepare('UPDATE buses SET updated_at = ? WHERE id = ?')
      .run(new Date(Date.now() - 5 * 60_000).toISOString(), 'BUS-01');
    const res = await request(app).get('/api/buses/BUS-01');
    expect(res.body.offline).toBe(true);
  });

  test('write endpoints require the API key when one is configured', async () => {
    const secured = createApp({ apiKey: 'secret' });
    const denied = await request(secured).post('/api/buses').send({ id: 'B', route: 'A' });
    expect(denied.status).toBe(401);
    const allowed = await request(secured).post('/api/buses').set('x-api-key', 'secret').send({ id: 'B', route: 'A' });
    expect(allowed.status).toBe(201);
    const read = await request(secured).get('/api/buses');
    expect(read.status).toBe(200);
    secured.locals.db.close();
  });

  test('metrics endpoint exposes custom gauges', async () => {
    const res = await request(app).get('/metrics');
    expect(res.status).toBe(200);
    expect(res.text).toContain('buses_active');
    expect(res.text).toContain('bus_location_updates_total');
  });
});
