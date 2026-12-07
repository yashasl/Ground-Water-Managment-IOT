const crypto = require('crypto');
const logger = require('../utils/logger');

// Live dashboard updates over Server-Sent Events (SSE).
//
// Privacy: events are delivered only to the connections of the household
// (user ID) that owns the changed data. An event carries no household data,
// only what kind of thing changed ("reading", "device", "pump", "payment",
// "entitlement"); the browser then re-loads through the normal authenticated
// APIs, which already enforce ownership.
//
// Authentication: a browser EventSource cannot send an Authorization header,
// so the client first exchanges its JWT for a short-lived, single-use ticket
// (POST /api/events/ticket) and opens GET /api/events?ticket=...
//
// Connections live in this process's memory, which suits a single backend
// instance. Several instances would need a shared message bus.

const TICKET_TTL_MS = 60 * 1000;
const HEARTBEAT_MS = 25 * 1000;
const COALESCE_MS = 400;

const tickets = new Map(); // ticket -> { userId, expiresAt }
const clients = new Map(); // userId -> Set<res>
const pending = new Map(); // userId -> { types:Set, timer }

const pruneTickets = () => {
  const now = Date.now();
  for (const [ticket, info] of tickets) {
    if (info.expiresAt <= now) tickets.delete(ticket);
  }
};

const createTicket = (userId) => {
  pruneTickets();
  const ticket = crypto.randomBytes(24).toString('hex');
  tickets.set(ticket, { userId, expiresAt: Date.now() + TICKET_TTL_MS });
  return { ticket, expiresInSeconds: TICKET_TTL_MS / 1000 };
};

// Single use: a ticket is removed as soon as it is redeemed.
const redeemTicket = (ticket) => {
  if (typeof ticket !== 'string' || !ticket) return null;
  const info = tickets.get(ticket);
  tickets.delete(ticket);
  if (!info || info.expiresAt <= Date.now()) return null;
  return info.userId;
};

const write = (res, event, data) => {
  try {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  } catch (error) {
    logger.debug('SSE write failed.', { message: error.message });
  }
};

const subscribe = (req, res, userId) => {
  res.status(200);
  res.set({
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.flushHeaders?.();
  res.write('retry: 5000\n\n');
  write(res, 'ready', { at: new Date().toISOString() });

  if (!clients.has(userId)) clients.set(userId, new Set());
  clients.get(userId).add(res);

  const heartbeat = setInterval(() => {
    try {
      res.write(': ping\n\n');
    } catch {
      /* closed */
    }
  }, HEARTBEAT_MS);
  heartbeat.unref?.();

  req.on('close', () => {
    clearInterval(heartbeat);
    const set = clients.get(userId);
    if (set) {
      set.delete(res);
      if (set.size === 0) clients.delete(userId);
    }
  });
};

// Tell one household that something changed. Bursts (e.g. several readings
// in quick succession) are coalesced into one event.
const notifyUser = (userId, type) => {
  if (!userId || !clients.has(userId)) return;
  let entry = pending.get(userId);
  if (!entry) {
    entry = { types: new Set(), timer: null };
    pending.set(userId, entry);
  }
  entry.types.add(type);
  if (entry.timer) return;
  entry.timer = setTimeout(() => {
    pending.delete(userId);
    const set = clients.get(userId);
    if (!set) return;
    const data = { types: [...entry.types], at: new Date().toISOString() };
    for (const res of set) write(res, 'update', data);
  }, COALESCE_MS);
  entry.timer.unref?.();
};

const connectionCount = (userId) => (userId ? clients.get(userId)?.size || 0 : [...clients.values()].reduce((n, s) => n + s.size, 0));

const closeAll = () => {
  for (const set of clients.values()) for (const res of set) {
    try { res.end(); } catch { /* ignore */ }
  }
  clients.clear();
  tickets.clear();
};

module.exports = {
  createTicket,
  redeemTicket,
  subscribe,
  notifyUser,
  connectionCount,
  closeAll,
};
