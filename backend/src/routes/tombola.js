// Tombola di Natale (hospardo.it/giochi/tombola/): il "collegamento" tra tabellone e telefoni.
// Sostituisce Firebase/Firestore: stanze, giocatori e presenze stanno in memoria nel server dell'agenda
// (con una copia su file per sopravvivere a un riavvio) e gli aggiornamenti arrivano ai telefoni
// in tempo reale con una connessione Server-Sent Events. Le regole sono le stesse del vecchio firestore.rules.
const express = require('express');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const config = require('../lib/config');

const router = express.Router();

const ROOM_RE = /^[a-z0-9]{4,20}$/;
const ID_RE = /^[A-Za-z0-9_-]{6,40}$/;
const MAX_ROOMS = 100;
const MAX_PLAYERS = 500;             // cartelle per tombola
const MAX_PRESENCE = MAX_PLAYERS + 50; // telefoni collegati (anche chi rientra) + tabellone
const MAX_BIG_DOC = 16 * 1024;       // stanza e numeri estratti dal tabellone
const MAX_SMALL_DOC = 2 * 1024;      // cartella o presenza di un telefono
const ROOM_TTL_MS = 3 * 24 * 3600 * 1000; // stanze non usate da 3 giorni: cancellate
const KEEPALIVE_MS = 15000;
const STATE_FILE = process.env.TOMBOLA_STATE_FILE || path.join(os.tmpdir(), 'hospardo-tombola.json');

/* ---------- errori con codice "alla Firestore" (il tabellone li traduce in messaggi) ---------- */
class TErr extends Error {
  constructor(status, code, message) { super(message || code); this.status = status; this.code = code; }
}
const deny = (msg) => new TErr(403, 'permission-denied', msg || 'Operazione non permessa');

/* ---------- accesso anonimo: un codice per dispositivo firmato dal server ---------- */
const sign = (uid) => crypto.createHmac('sha256', config.jwtSecret).update('tombola:' + uid).digest('base64url').slice(0, 32);
function newIdentity() {
  const uid = crypto.randomBytes(15).toString('base64url'); // 20 caratteri
  return { uid, token: uid + '.' + sign(uid) };
}
function uidFromToken(token) {
  const m = /^([A-Za-z0-9_-]{6,40})\.([A-Za-z0-9_-]{32})$/.exec(String(token || ''));
  if (!m) return null;
  const a = Buffer.from(sign(m[1])), b = Buffer.from(m[2]);
  return a.length === b.length && crypto.timingSafeEqual(a, b) ? m[1] : null;
}
function auth(req, res, next) {
  const h = req.get('authorization') || '';
  const uid = uidFromToken(h.startsWith('Bearer ') ? h.slice(7) : req.query.t);
  if (!uid) return res.status(401).json({ code: 'unauthenticated', error: 'Accesso scaduto: ricarica la pagina' });
  req.uid = uid;
  next();
}

/* ---------- archivio in memoria ---------- */
// code -> { doc: {...} | null, presence: Map(id -> data), players: Map(id -> data), touched: ms }
const rooms = new Map();
// code -> Set(client) ; client = { res, uid }
const streams = new Map();

function getRoom(code, create) {
  let r = rooms.get(code);
  if (!r && create) {
    if (rooms.size >= MAX_ROOMS) {
      // posto per la nuova: si toglie la stanza usata meno di recente senza nessuno collegato
      let oldest = null;
      for (const [c, x] of rooms) if (!streams.has(c) && (!oldest || x.touched < rooms.get(oldest).touched)) oldest = c;
      if (!oldest) throw new TErr(429, 'resource-exhausted', 'Troppe tombole aperte sul server');
      rooms.delete(oldest);
    }
    r = { doc: null, presence: new Map(), players: new Map(), touched: Date.now() };
    rooms.set(code, r);
  }
  return r;
}

/** "rooms/abc" | "rooms/abc/players/uid" | "rooms/abc/presence/uid" */
function parsePath(p) {
  const m = /^rooms\/([^/]+)(?:\/(players|presence)\/([^/]+))?$/.exec(String(p || ''));
  if (!m || !ROOM_RE.test(m[1]) || (m[3] && !ID_RE.test(m[3]))) throw new TErr(400, 'invalid-argument', 'Percorso non valido');
  return { room: m[1], coll: m[2] || null, id: m[3] || null };
}
const pathOf = (room, coll, id) => 'rooms/' + room + (coll ? '/' + coll + '/' + id : '');

function readDoc(r, coll, id) {
  if (!r) return null;
  return coll ? (r[coll].get(id) || null) : r.doc;
}

/* valori speciali inviati dai client: ora del server e aggiunta a una lista */
const nowTs = () => ({ seconds: Math.floor(Date.now() / 1000), nanoseconds: 0 });
function resolve(value, old) {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    if (value.__sv === 'ts') return nowTs();
    if (value.__sv === 'union') {
      const out = Array.isArray(old) ? old.slice() : [];
      (Array.isArray(value.v) ? value.v : []).forEach((x) => { if (!out.some((y) => JSON.stringify(y) === JSON.stringify(x))) out.push(x); });
      return out;
    }
    const o = {};
    for (const [k, v] of Object.entries(value)) {
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
      o[k] = resolve(v, old && typeof old === 'object' ? old[k] : undefined);
    }
    return o;
  }
  if (Array.isArray(value)) return value.map((v) => resolve(v));
  return value;
}

function validPlayer(d, room) {
  return room && room.status === 'lobby'
    && d.round === room.round
    && typeof d.name === 'string' && d.name.length > 0 && d.name.length <= 40
    && Array.isArray(d.card) && d.card.length === 27
    && d.card.every((n) => n === null || (Number.isInteger(n) && n >= 0 && n <= 90));
}

/** applica una scrittura con le stesse regole del vecchio firestore.rules */
function write(uid, op, p, data) {
  const { room: code, coll, id } = parsePath(p);
  if (!['set', 'update', 'delete'].includes(op)) throw new TErr(400, 'invalid-argument', 'Operazione non valida');
  if (op !== 'delete' && (!data || typeof data !== 'object' || Array.isArray(data))) throw new TErr(400, 'invalid-argument', 'Dati non validi');
  const r = getRoom(code, op !== 'delete' && !coll);
  const old = readDoc(r, coll, id);
  if (op === 'update' && !old) throw new TErr(404, 'not-found', 'Documento non trovato');
  if (op === 'delete' && !old) return; // come Firestore: cancellare ciò che non c'è non è un errore

  let next = null;
  if (op === 'set') next = resolve(data);
  if (op === 'update') next = { ...old, ...resolve(data, old) };
  if (next) {
    const big = !coll || (coll === 'presence' && r && r.doc && r.doc.host === uid);
    if (Buffer.byteLength(JSON.stringify(next)) > (big ? MAX_BIG_DOC : MAX_SMALL_DOC)) throw new TErr(413, 'invalid-argument', 'Dati troppo grandi');
  }

  if (!coll) {
    // stanza: la crea chi ne diventa il tabellone (host); poi la modifica solo lui
    if (old ? old.host !== uid : (op !== 'set' || next.host !== uid)) throw deny();
    if (next && next.host !== uid) throw deny('Il tabellone non si può cedere');
    if (!next) {
      // stanza cancellata: con lei spariscono giocatori e presenze
      rooms.delete(code);
      broadcast(code, pathOf(code), null, true);
      persistSoon();
      return;
    }
    r.doc = next;
  } else {
    if (!r || !r.doc) throw new TErr(404, 'not-found', 'Tombola non trovata');
    if (coll === 'presence') {
      if (id !== uid) throw deny();
    } else if (op === 'delete') {
      if (id !== uid && r.doc.host !== uid) throw deny();
    } else if (id !== uid || !validPlayer(next, r.doc)) {
      throw deny('La partita è già iniziata oppure la cartella non è valida');
    }
    // il tabellone ha sempre posto: i numeri estratti stanno nella sua presenza
    if (!old && next && id !== r.doc.host && r[coll].size >= (coll === 'players' ? MAX_PLAYERS : MAX_PRESENCE)) {
      throw new TErr(429, 'resource-exhausted', 'Tombola al completo: massimo ' + MAX_PLAYERS + ' giocatori');
    }
    if (next) r[coll].set(id, next); else r[coll].delete(id);
  }
  r.touched = Date.now();
  broadcast(code, pathOf(code, coll, id), next);
  persistSoon();
}

/* ---------- tempo reale (Server-Sent Events) ---------- */
// I telefoni ricevono solo ciò che usano: la stanza, la propria cartella, la propria presenza e i numeri
// del tabellone (presenza dell'host). Il tabellone riceve tutto.
function visible(client, code, p) {
  const r = rooms.get(code);
  if (r && r.doc && r.doc.host === client.uid) return true;
  const { coll, id } = parsePath(p);
  if (!coll) return true;
  if (id === client.uid) return true;
  return coll === 'presence' && r && r.doc && id === r.doc.host;
}
function send(res, event, obj) {
  res.write('event: ' + event + '\ndata: ' + JSON.stringify(obj) + '\n\n');
}
function snapshotFor(client, code) {
  const r = rooms.get(code), docs = [];
  if (r && r.doc) {
    docs.push([pathOf(code), r.doc]);
    for (const coll of ['presence', 'players']) {
      for (const [id, d] of r[coll]) {
        const p = pathOf(code, coll, id);
        if (visible(client, code, p)) docs.push([p, d]);
      }
    }
  }
  return { docs };
}
function broadcast(code, p, data, all) {
  const set = streams.get(code);
  if (!set) return;
  for (const c of set) {
    // se cambia la stanza (es. è appena stata creata) chi non è il tabellone riceve comunque tutto lo stato visibile
    if (all) { send(c.res, 'snap', snapshotFor(c, code)); continue; }
    if (visible(c, code, p)) send(c.res, 'doc', { p, d: data });
  }
}

router.post('/auth', (req, res) => res.json(newIdentity()));

router.get('/doc', auth, (req, res, next) => {
  try {
    const { room, coll, id } = parsePath(req.query.p);
    const d = readDoc(rooms.get(room), coll, id);
    res.set('Cache-Control', 'no-store').json({ exists: !!d, data: d });
  } catch (e) { next(e); }
});

// unica ricerca usata dai telefoni: "c'è già un giocatore con questo nome?"
router.get('/players', auth, (req, res, next) => {
  try {
    const { room } = parsePath('rooms/' + req.query.room);
    const r = rooms.get(room), key = String(req.query.key || '');
    const docs = [];
    if (r) for (const [id, d] of r.players) if (d.key === key) docs.push({ id, data: d });
    res.set('Cache-Control', 'no-store').json({ docs });
  } catch (e) { next(e); }
});

router.post('/write', auth, (req, res, next) => {
  try {
    const { op, p, data } = req.body || {};
    write(req.uid, op, p, data);
    res.json({ ok: true });
  } catch (e) { next(e); }
});

router.get('/stream', auth, (req, res, next) => {
  let code;
  try { code = parsePath('rooms/' + req.query.room).room; } catch (e) { return next(e); }
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-store, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.flushHeaders();
  const client = { res, uid: req.uid };
  let set = streams.get(code);
  if (!set) { set = new Set(); streams.set(code, set); }
  set.add(client);
  res.write('retry: 2000\n\n');
  send(res, 'snap', snapshotFor(client, code));
  // commento periodico: tiene aperta la connessione attraverso Cloudflare e Caddy
  const ka = setInterval(() => res.write(': ka\n\n'), KEEPALIVE_MS);
  req.on('close', () => {
    clearInterval(ka);
    set.delete(client);
    if (!set.size) streams.delete(code);
  });
});

router.use((err, req, res, next) => {
  if (err instanceof TErr) return res.status(err.status).json({ code: err.code, error: err.message });
  if (err && err.type === 'entity.too.large') return res.status(413).json({ code: 'invalid-argument', error: 'Dati troppo grandi' });
  next(err);
});

/* ---------- copia su file e pulizia ---------- */
let persistTimer = null;
function persistSoon() {
  if (persistTimer) return;
  persistTimer = setTimeout(() => {
    persistTimer = null;
    const data = [...rooms].map(([code, r]) => [code, { doc: r.doc, presence: [...r.presence], players: [...r.players], touched: r.touched }]);
    const tmp = STATE_FILE + '.tmp';
    fs.writeFile(tmp, JSON.stringify(data), (e) => {
      if (e) return console.warn('Tombola: copia non salvata:', e.message);
      fs.rename(tmp, STATE_FILE, () => {});
    });
  }, 1000);
  persistTimer.unref?.();
}
function load() {
  try {
    const data = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
    for (const [code, r] of data) {
      if (Date.now() - r.touched > ROOM_TTL_MS) continue;
      rooms.set(code, { doc: r.doc, presence: new Map(r.presence), players: new Map(r.players), touched: r.touched });
    }
  } catch (e) { /* nessuna copia: si parte vuoti */ }
}
function cleanup() {
  let changed = false;
  for (const [code, r] of rooms) {
    if (Date.now() - r.touched > ROOM_TTL_MS && !streams.has(code)) { rooms.delete(code); changed = true; }
  }
  if (changed) persistSoon();
}
load();
setInterval(cleanup, 3600 * 1000).unref();

module.exports = router;
module.exports._test = { rooms, streams, write, uidFromToken, newIdentity };
