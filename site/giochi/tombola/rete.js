/* Tombola di Natale – collegamento tra tabellone e telefoni tramite il server Hospardo.
   Prende il posto di Firebase: offre gli stessi comandi che il gioco usava (firebase.auth(),
   firebase.firestore().collection().doc()...) ma parla con /api/tombola sullo stesso sito.
   Gli aggiornamenti arrivano in tempo reale con una connessione Server-Sent Events. */
(function(){
  'use strict';
  const API = '/api/tombola';
  const TKEY = 'tombola-accesso-v1';

  function err(code, message){ const e = new Error(message || code); e.code = code; return e; }

  /* ---------- accesso anonimo: un codice per dispositivo, conservato nel browser ---------- */
  let ident = null;
  try{ ident = JSON.parse(localStorage.getItem(TKEY)) || null; }catch(e){}
  const authCbs = [];
  const user = () => ident ? {uid: ident.uid, isAnonymous: true} : null;
  function forget(){ ident = null; try{ localStorage.removeItem(TKEY); }catch(e){} }

  async function call(method, url, body){
    let r;
    try{
      r = await fetch(API + url, {
        method, cache: 'no-store', keepalive: method !== 'GET',
        headers: Object.assign({'Content-Type': 'application/json'}, ident ? {Authorization: 'Bearer ' + ident.token} : {}),
        body: body ? JSON.stringify(body) : undefined,
      });
    }catch(e){ throw err('unavailable', 'Connessione assente'); }
    let j = null; try{ j = await r.json(); }catch(e){}
    if(r.status === 401 && ident){ forget(); setTimeout(() => location.reload(), 300); }
    if(!r.ok) throw err((j && j.code) || (r.status >= 500 ? 'unavailable' : 'unknown'), (j && j.error) || ('Errore ' + r.status));
    return j;
  }

  const auth = {
    get currentUser(){ return user(); },
    onAuthStateChanged(cb){ authCbs.push(cb); setTimeout(() => cb(user()), 0); return () => {}; },
    async signInAnonymously(){
      if(!ident){
        const j = await call('POST', '/auth');
        ident = {uid: j.uid, token: j.token};
        try{ localStorage.setItem(TKEY, JSON.stringify(ident)); }catch(e){}
      }
      const u = user(); authCbs.forEach(cb => { try{ cb(u); }catch(e){ console.error(e); } });
      return {user: u};
    },
  };

  /* ---------- valori speciali (ora del server, aggiunta a una lista) ---------- */
  const FieldValue = {
    serverTimestamp: () => ({__sv: 'ts'}),
    arrayUnion: (...v) => ({__sv: 'union', v}),
  };
  function ts(o){ // {seconds, nanoseconds} come i Timestamp di Firestore
    if(o && typeof o === 'object' && !Array.isArray(o)){
      if(typeof o.seconds === 'number' && typeof o.nanoseconds === 'number' && Object.keys(o).length === 2){
        return {seconds: o.seconds, nanoseconds: o.nanoseconds, toMillis(){ return this.seconds * 1000; }, toDate(){ return new Date(this.seconds * 1000); }};
      }
      const r = {}; for(const k in o) r[k] = ts(o[k]); return r;
    }
    if(Array.isArray(o)) return o.map(ts);
    return o;
  }
  const docSnap = (id, data) => ({id, exists: !!data, data: () => data ? ts(JSON.parse(JSON.stringify(data))) : undefined});
  const querySnap = list => { const docs = list.map(([id, d]) => docSnap(id, d)); return {docs, size: docs.length, empty: !docs.length, forEach: f => docs.forEach(f)}; };

  /* ---------- una connessione in tempo reale per stanza ---------- */
  const conns = {};
  function conn(room){
    if(conns[room]) return conns[room];
    const c = conns[room] = {cache: new Map(), ready: false, listeners: new Set(), es: null, retry: 0};
    const fire = l => {
      if(!c.ready) return;
      try{
        if(l.doc) l.next(docSnap(l.path.split('/').pop(), c.cache.get(l.path) || null));
        else l.next(querySnap([...c.cache].filter(([p]) => p.startsWith(l.path + '/') && p.split('/').length === l.path.split('/').length + 1).map(([p, d]) => [p.split('/').pop(), d])));
      }catch(e){ console.error(e); }
    };
    const touches = (l, p) => l.doc ? l.path === p : p.startsWith(l.path + '/');
    c.fire = fire;
    function open(){
      if(!ident) return;
      const es = c.es = new EventSource(API + '/stream?room=' + encodeURIComponent(room) + '&t=' + encodeURIComponent(ident.token));
      es.addEventListener('snap', e => {
        const j = JSON.parse(e.data), old = c.cache;
        c.cache = new Map(j.docs); c.ready = true; c.retry = 0;
        c.listeners.forEach(l => { if(!l.seen || [...new Set([...old.keys(), ...c.cache.keys()])].some(p => touches(l, p))){ l.seen = true; fire(l); } });
      });
      es.addEventListener('doc', e => {
        const j = JSON.parse(e.data);
        if(j.d === null) c.cache.delete(j.p); else c.cache.set(j.p, j.d);
        c.listeners.forEach(l => { if(touches(l, j.p)) fire(l); });
      });
      es.onerror = () => {
        // il browser riprova da solo; se la connessione è chiusa del tutto (es. server riavviato) riapriamo noi
        if(es.readyState === EventSource.CLOSED){
          es.close(); c.es = null;
          // se l'accesso non è più valido (codice scaduto) call() lo dimentica e ricarica la pagina
          call('GET', '/doc?p=' + encodeURIComponent('rooms/' + room)).catch(() => {});
          setTimeout(open, Math.min(15000, 1000 * Math.pow(2, c.retry++)));
        }
      };
    }
    c.open = open;
    open();
    return c;
  }
  addEventListener('online', () => Object.values(conns).forEach(c => { if(!c.es) c.open(); }));

  function listen(path, isDoc, next, onErr){
    if(typeof next === 'object' && next) { onErr = next.error; next = next.next; }
    const room = path.split('/')[1], c = conn(room);
    const l = {path, doc: isDoc, next: next || (() => {}), error: onErr};
    c.listeners.add(l);
    if(c.ready){ l.seen = true; setTimeout(() => c.listeners.has(l) && c.fire(l), 0); }
    return () => c.listeners.delete(l);
  }

  /* ---------- riferimenti come in Firestore ---------- */
  function DocRef(path){
    this.path = path; this.id = path.split('/').pop();
  }
  DocRef.prototype.collection = function(name){ return new CollRef(this.path + '/' + name); };
  DocRef.prototype.get = async function(){
    const c = conns[this.path.split('/')[1]];
    if(c && c.ready && c.es && c.es.readyState === EventSource.OPEN && (this.path.split('/').length === 2 || c.cache.has(this.path))) return docSnap(this.id, c.cache.get(this.path) || null);
    const j = await call('GET', '/doc?p=' + encodeURIComponent(this.path));
    return docSnap(this.id, j.exists ? j.data : null);
  };
  DocRef.prototype.set = function(data){ return call('POST', '/write', {op: 'set', p: this.path, data}).then(() => {}); };
  DocRef.prototype.update = function(data){ return call('POST', '/write', {op: 'update', p: this.path, data}).then(() => {}); };
  DocRef.prototype.delete = function(){ return call('POST', '/write', {op: 'delete', p: this.path}).then(() => {}); };
  DocRef.prototype.onSnapshot = function(next, onErr){ return listen(this.path, true, next, onErr); };

  function CollRef(path){ this.path = path; this.id = path.split('/').pop(); }
  CollRef.prototype.doc = function(id){ return new DocRef(this.path + '/' + id); };
  CollRef.prototype.onSnapshot = function(next, onErr){ return listen(this.path, false, next, onErr); };
  CollRef.prototype.where = function(field, op, value){
    const path = this.path;
    if(field !== 'key' || op !== '==' || !/^rooms\/[^/]+\/players$/.test(path)) throw err('unimplemented', 'Ricerca non disponibile');
    return {get: async () => {
      const j = await call('GET', '/players?room=' + encodeURIComponent(path.split('/')[1]) + '&key=' + encodeURIComponent(value));
      return querySnap(j.docs.map(d => [d.id, d.data]));
    }};
  };

  const db = {collection: name => new CollRef(name), settings(){}};
  const firestore = () => db;
  firestore.FieldValue = FieldValue;

  window.firebase = {initializeApp(){ return {}; }, auth: () => auth, firestore};
  window.FIREBASE_CONFIG = {apiKey: 'server-hospardo'};
})();
