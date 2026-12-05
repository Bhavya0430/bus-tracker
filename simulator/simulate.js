// Fake GPS feed so you can demo the system without real hardware.
// Usage: node simulate.js   (env: API_URL, API_KEY, CENTER_LAT, CENTER_LNG)
const BASE = process.env.API_URL || 'http://localhost:3000';
const KEY = process.env.API_KEY || '';
const CENTER = [
  Number(process.env.CENTER_LAT || 17.385),
  Number(process.env.CENTER_LNG || 78.4867),
];
const TICK_MS = 3000;

const headers = { 'Content-Type': 'application/json', ...(KEY ? { 'x-api-key': KEY } : {}) };

const buses = [
  { id: 'BUS-01', route: 'Main Gate to Hostel Block', rLat: 0.020, rLng: 0.030, phase: 0.0, step: 0.020 },
  { id: 'BUS-02', route: 'Railway Station to Campus', rLat: 0.035, rLng: 0.020, phase: 2.1, step: 0.016, delayFrom: 0.4, delayTo: 0.7 },
  { id: 'BUS-03', route: 'City Centre to Campus', rLat: 0.015, rLng: 0.045, phase: 4.2, step: 0.024 },
].map((b) => ({ ...b, progress: Math.random() * 0.5, hold: 0 }));

async function call(method, path, body) {
  const res = await fetch(BASE + path, { method, headers, body: JSON.stringify(body) });
  if (!res.ok && res.status !== 409) {
    console.error(`${method} ${path} -> ${res.status} ${await res.text()}`);
  }
}

function position(b) {
  const angle = b.phase + b.progress * Math.PI * 2;
  return [CENTER[0] + b.rLat * Math.sin(angle), CENTER[1] + b.rLng * Math.cos(angle)];
}

async function tick(b) {
  if (b.hold > 0) {
    b.hold -= 1;
    if (b.hold === 0) b.progress = 0;
    return;
  }
  const delayed = b.delayFrom !== undefined && b.progress >= b.delayFrom && b.progress < b.delayTo;
  b.progress += delayed ? b.step * 0.3 : b.step;

  let status = delayed ? 'Delayed' : 'Running';
  if (b.progress >= 1) {
    b.progress = 1;
    status = 'Reached';
    b.hold = 5;
  }
  const [lat, lng] = position(b);
  const speed = status === 'Reached' ? 0 : delayed ? 6 + Math.random() * 4 : 26 + Math.random() * 10;
  await call('POST', `/api/buses/${b.id}/location`, { lat, lng, speed, status });
  console.log(`${b.id} ${status.padEnd(8)} ${lat.toFixed(5)}, ${lng.toFixed(5)}`);
}

(async () => {
  for (const b of buses) await call('POST', '/api/buses', { id: b.id, route: b.route });
  console.log(`Simulating ${buses.length} buses against ${BASE}. Ctrl+C to stop.`);
  setInterval(() => buses.forEach((b) => tick(b).catch((e) => console.error(e.message))), TICK_MS);
})();
