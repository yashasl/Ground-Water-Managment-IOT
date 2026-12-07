// Live updates (Server-Sent Events): ticket auth and per-household isolation.
const fs = require('fs');
const path = require('path');
const jwt = require('jsonwebtoken');
const request = require('supertest');
const { executeScript, query } = require('../src/config/db');
const { config } = require('../src/config/env');
const realtimeService = require('../src/services/realtimeService');
const app = require('../src/app');

const USER_A = 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1';
const USER_B = 'b2b2b2b2-b2b2-4b2b-8b2b-b2b2b2b2b2b2';
const tokenFor = (id) =>
  jwt.sign({ sub: id, role: 'user' }, config.jwtSecret, { algorithm: 'HS256', issuer: 'groundwater-management-system', expiresIn: '5m' });

let server;
let base;

beforeAll(async () => {
  executeScript(fs.readFileSync(path.resolve(__dirname, '../../database/schema.sql'), 'utf8'));
  for (const [id, email] of [[USER_A, 'a@rt.test'], [USER_B, 'b@rt.test']]) {
    await query(`INSERT INTO users (id, name, email, password_hash, role) VALUES (?, 'RT User', ?, 'x', 'user')`, [id, email]);
  }
  await new Promise((resolve) => {
    server = app.listen(0, resolve);
  });
  base = `http://127.0.0.1:${server.address().port}`;
});

afterAll(async () => {
  realtimeService.closeAll();
  await new Promise((resolve) => server.close(resolve));
});

const ticketFor = async (userId) =>
  (await request(app).post('/api/events/ticket').set('Authorization', `Bearer ${tokenFor(userId)}`).expect(200)).body.data.ticket;

// Opens a stream and collects parsed `update` events.
const openStream = async (ticket) => {
  const controller = new AbortController();
  const response = await fetch(`${base}/api/events?ticket=${ticket}`, { signal: controller.signal });
  const events = [];
  if (response.ok) {
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    (async () => {
      try {
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          let index;
          while ((index = buffer.indexOf('\n\n')) >= 0) {
            const block = buffer.slice(0, index);
            buffer = buffer.slice(index + 2);
            const event = /event: (\S+)/.exec(block)?.[1];
            const data = /data: (.*)/.exec(block)?.[1];
            if (event) events.push({ event, data: data ? JSON.parse(data) : null });
          }
        }
      } catch {
        /* aborted */
      }
    })();
  }
  return { response, events, close: () => controller.abort() };
};

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

test('requires authentication to obtain a ticket', async () => {
  await request(app).post('/api/events/ticket').expect(401);
});

test('rejects a missing or unknown ticket', async () => {
  await request(app).get('/api/events').expect(401);
  await request(app).get('/api/events?ticket=not-a-real-ticket').expect(401);
});

test('a ticket works once only', async () => {
  const ticket = await ticketFor(USER_A);
  const first = await openStream(ticket);
  expect(first.response.status).toBe(200);
  expect(first.response.headers.get('content-type')).toMatch(/text\/event-stream/);
  first.close();

  const second = await openStream(ticket);
  expect(second.response.status).toBe(401);
});

test('a household only receives its own events, and bursts are coalesced', async () => {
  const a = await openStream(await ticketFor(USER_A));
  const b = await openStream(await ticketFor(USER_B));
  await wait(200);

  realtimeService.notifyUser(USER_A, 'reading');
  realtimeService.notifyUser(USER_A, 'reading');
  realtimeService.notifyUser(USER_A, 'pump');
  await wait(900);

  const updatesA = a.events.filter((e) => e.event === 'update');
  const updatesB = b.events.filter((e) => e.event === 'update');
  expect(a.events[0].event).toBe('ready');
  expect(updatesA).toHaveLength(1);
  expect(updatesA[0].data.types.sort()).toEqual(['pump', 'reading']);
  // The event carries no household data, only what kind of thing changed.
  expect(Object.keys(updatesA[0].data).sort()).toEqual(['at', 'types']);
  expect(updatesB).toHaveLength(0);

  a.close();
  b.close();
});
