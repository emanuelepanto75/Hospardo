/* Tombola — shared code for the player page and the tabellone */
(function(){
const T = window.Tombola = {};

T.PRIZES = ['Ambo','Terno','Quaterna','Cinquina','Tombola'];

T.esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

function rnd(){ const b = new Uint32Array(1); crypto.getRandomValues(b); return b[0] / 4294967296; }
function shuffle(a){ for(let i=a.length-1;i>0;i--){ const j=Math.floor(rnd()*(i+1)); [a[i],a[j]]=[a[j],a[i]]; } return a; }
T.rndInt = n => Math.floor(rnd()*n);

/* Standard cartella: 3 rows x 9 columns, 5 numbers per row, column c holds c*10..c*10+9 (1-9 and 80-90 at the ends).
   Returned flat (27 cells, row by row, 0 = empty) because Firestore does not store nested arrays. */
T.newCard = function(){
  let rows, counts;
  do{
    rows = [0,1,2].map(() => shuffle([0,1,2,3,4,5,6,7,8]).slice(0,5));
    counts = Array(9).fill(0); rows.flat().forEach(c => counts[c]++);
  }while(counts.some(c => c === 0));
  const flat = Array(27).fill(0);
  for(let c=0;c<9;c++){
    const lo = c===0 ? 1 : c*10, hi = c===8 ? 90 : c*10+9, pool = [];
    for(let n=lo;n<=hi;n++) pool.push(n);
    const nums = shuffle(pool).slice(0, counts[c]).sort((a,b) => a-b);
    let k = 0;
    for(let r=0;r<3;r++) if(rows[r].includes(c)) flat[r*9+c] = nums[k++];
  }
  return flat;
};
T.cardKey = flat => flat.filter(Boolean).slice().sort((a,b)=>a-b).join('-');

/* What a card has achieved with the drawn numbers: per-row hits, total, prizes it qualifies for */
T.score = function(flat, drawnSet){
  const per = [0,1,2].map(r => flat.slice(r*9, r*9+9).filter(n => n && drawnSet.has(n)).length);
  const tot = per[0]+per[1]+per[2], best = Math.max(...per);
  const ok = T.PRIZES.filter((p,i) => i < 4 ? best >= i+2 : tot === 15);
  return {per, tot, best, ok};
};

/* Musica natalizia di sottofondo.
   1) Se nella cartella della tombola sul server (TOMBOLA_DIR) c'è la sottocartella "musica" con i file
      brano1.mp3, brano2.mp3, ... li suona in fila (e ricomincia dal primo).
   2) Altrimenti suona da solo, con un suono di carillon, canti natalizi di pubblico dominio:
      Jingle Bells, Astro del ciel (Silent Night), Deck the Halls, Joy to the World, We Wish You a Merry Christmas.
   Mentre Turiddu parla la musica si abbassa (duck). */
const N = {_:0};
['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'].forEach((n, i) => { for(let o=2;o<=6;o++) N[n+o] = 440 * Math.pow(2, (i - 9) / 12 + (o - 4)); });
const parse = s => s.split(',').map(x => { const [n,d] = x.trim().split(/\s+/); return [N[n]||0, +d]; });
const SONGS = [
  {beat: .27, notes: parse('E4 1,E4 1,E4 2,E4 1,E4 1,E4 2,E4 1,G4 1,C4 1.5,D4 .5,E4 4,F4 1,F4 1,F4 1.5,F4 .5,F4 1,E4 1,E4 1,E4 .5,E4 .5,E4 1,D4 1,D4 1,E4 1,D4 2,G4 2,E4 1,E4 1,E4 2,E4 1,E4 1,E4 2,E4 1,G4 1,C4 1.5,D4 .5,E4 4,F4 1,F4 1,F4 1.5,F4 .5,F4 1,E4 1,E4 1,E4 .5,E4 .5,G4 1,G4 1,F4 1,D4 1,C4 4,_ 2')},
  /* Astro del ciel / Silent Night */
  {beat: .42, notes: parse('G4 1.5,A4 .5,G4 1,E4 3,G4 1.5,A4 .5,G4 1,E4 3,D5 2,D5 1,B4 3,C5 2,C5 1,G4 3,A4 2,A4 1,C5 1.5,B4 .5,A4 1,G4 1.5,A4 .5,G4 1,E4 3,A4 2,A4 1,C5 1.5,B4 .5,A4 1,G4 1.5,A4 .5,G4 1,E4 3,D5 2,D5 1,F5 1.5,D5 .5,B4 1,C5 3,E5 3,C5 1,G4 1,E4 1,G4 1.5,F4 .5,D4 1,C4 5,_ 2')},
  /* Deck the Halls */
  {beat: .3, notes: parse('G4 1.5,F4 .5,E4 1,D4 1,C4 1,D4 1,E4 1,C4 1,D4 .5,E4 .5,F4 .5,D4 .5,E4 1.5,D4 .5,C4 1,B3 1,C4 2,G4 1.5,F4 .5,E4 1,D4 1,C4 1,D4 1,E4 1,C4 1,D4 .5,E4 .5,F4 .5,D4 .5,E4 1.5,D4 .5,C4 1,B3 1,C4 2,D4 1.5,E4 .5,F4 1,D4 1,E4 1.5,F4 .5,G4 1,D4 1,E4 .5,F#4 .5,G4 1,A4 .5,B4 .5,C5 1,B4 1,A4 1,G4 2,G4 1.5,F4 .5,E4 1,D4 1,C4 1,D4 1,E4 1,C4 1,A4 .5,A4 .5,A4 .5,A4 .5,G4 1.5,F4 .5,E4 1,D4 1,C4 2,_ 2')},
  /* Joy to the World */
  {beat: .3, notes: parse('C5 2,B4 1.5,A4 .5,G4 3,F4 1,E4 2,D4 2,C4 3,G4 1,A4 3,A4 1,B4 3,B4 1,C5 3,C5 1,C5 1,B4 1,A4 1,G4 1,G4 1.5,F4 .5,E4 1,C5 1,C5 1,B4 1,A4 1,G4 1,G4 1.5,F4 .5,E4 1,E4 1,E4 1,E4 1,E4 1,E4 .5,F4 .5,G4 3,F4 .5,E4 .5,D4 1,D4 1,D4 1,D4 .5,E4 .5,F4 3,E4 .5,D4 .5,C4 1,C5 2,A4 1,G4 1.5,F4 .5,E4 1,F4 1,E4 2,D4 2,C4 4,_ 2')},
  /* We Wish You a Merry Christmas */
  {beat: .27, notes: parse('D4 1,G4 1,G4 .5,A4 .5,G4 .5,F#4 .5,E4 1,C4 1,E4 1,A4 1,A4 .5,B4 .5,A4 .5,G4 .5,F#4 1,D4 1,D4 1,B4 1,B4 .5,C5 .5,B4 .5,A4 .5,G4 1,E4 1,D4 .5,D4 .5,E4 1,A4 1,F#4 1,G4 2,_ 2')},
];
let ctx = null, musicTimer = null, master = null, songIdx = 0, level = 0.5, audio = null, mp3 = null, mp3Idx = 1;
/* carillon: due sinusoidi con un po' di eco */
function bell(t, f, d){
  if(!f) return;
  const o = ctx.createOscillator(), o2 = ctx.createOscillator(), g = ctx.createGain(), g2 = ctx.createGain();
  o.type = 'sine'; o.frequency.value = f; o2.type = 'sine'; o2.frequency.value = f*3; g2.gain.value = 0.12;
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.3, t+0.008); g.gain.exponentialRampToValueAtTime(0.0001, t+Math.max(0.6, d*2.2));
  o.connect(g); o2.connect(g2); g2.connect(g); g.connect(master);
  if(master.echo) g.connect(master.echo);
  o.start(t); o2.start(t); o.stop(t+d*2.3+0.7); o2.stop(t+d*2.3+0.7);
}
function bass(t, f, d){
  if(!f) return;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = 'sine'; o.frequency.value = f/2;
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.12, t+0.03); g.gain.exponentialRampToValueAtTime(0.0001, t+d);
  o.connect(g); g.connect(master); o.start(t); o.stop(t+d+0.05);
}
function playSong(){
  const song = SONGS[songIdx++ % SONGS.length], beat = song.beat;
  let t = ctx.currentTime + 0.1, i = 0;
  for(const [f,d] of song.notes){ bell(t, f, d*beat); if(i++ % 4 === 0 && f) bass(t, f, d*beat*2); t += d*beat; }
  musicTimer = setTimeout(() => { if(musicTimer) playSong(); }, (t - ctx.currentTime + 1) * 1000);
}
function startSynth(){
  ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
  if(ctx.state === 'suspended') ctx.resume();
  master = ctx.createGain(); master.gain.value = level; master.connect(ctx.destination);
  const echo = ctx.createDelay(); echo.delayTime.value = 0.28; const fb = ctx.createGain(); fb.gain.value = 0.25;
  echo.connect(fb); fb.connect(echo); echo.connect(master); master.echo = echo;
  musicTimer = 1; playSong();
}
/* brani mp3 dalla cartella musica/: brano1.mp3, brano2.mp3, ... */
function playMp3(first){
  audio = new Audio('musica/brano' + mp3Idx + '.mp3');
  audio.volume = Math.min(1, level * 1.4);
  audio.onended = () => { mp3Idx++; if(T.music.playing) playMp3(false); };
  audio.onerror = () => {
    if(!T.music.playing) return;
    if(mp3Idx > 1){ mp3Idx = 1; playMp3(false); return; } /* finiti i brani: si ricomincia */
    mp3 = false; audio = null; startSynth();                 /* nessun brano: carillon */
  };
  audio.oncanplay = () => { mp3 = true; };
  audio.play().catch(() => {});
}
T.music = {
  playing: false,
  /* volume: 'lobby' più alto, 'game' sottofondo durante l'estrazione */
  level(kind){ level = kind === 'game' ? 0.22 : 0.5; this.duck(false); },
  start(){ try{
    if(this.playing) return;
    this.playing = true;
    if(mp3 === false) startSynth(); else playMp3(true);
  }catch(e){} },
  duck(on){ try{
    const v = on ? level * 0.25 : level;
    if(audio) audio.volume = Math.min(1, v * 1.4);
    if(master) master.gain.setTargetAtTime(v, ctx.currentTime, 0.2);
  }catch(e){} },
  stop(){ try{
    this.playing = false; clearTimeout(musicTimer); musicTimer = null;
    if(audio){ audio.onended = audio.onerror = null; audio.pause(); audio = null; }
    if(master){ const m = master; m.gain.setTargetAtTime(0, ctx.currentTime, 0.15); setTimeout(() => m.disconnect(), 800); master = null; }
  }catch(e){} }
};

/* Falling snow on a canvas behind the page */
T.snow = function(canvas, count){
  if(matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const c = canvas.getContext('2d'); let w, h, flakes;
  const size = () => { w = canvas.width = innerWidth; h = canvas.height = innerHeight; };
  size(); addEventListener('resize', size);
  flakes = Array.from({length: count || 80}, () => ({x: Math.random()*w, y: Math.random()*h, r: 1+Math.random()*3.5, s: .3+Math.random()*1.1, d: Math.random()*6}));
  (function tick(){
    c.clearRect(0,0,w,h); c.fillStyle = 'rgba(255,255,255,.85)';
    for(const f of flakes){
      f.y += f.s; f.d += .01; f.x += Math.sin(f.d)*.4;
      if(f.y > h+5){ f.y = -5; f.x = Math.random()*w; }
      c.beginPath(); c.arc(f.x, f.y, f.r, 0, 7); c.fill();
    }
    requestAnimationFrame(tick);
  })();
};

/* Italian voice */
let voice = null, wanted = '';
/* le voci "Natural"/"Online" (Microsoft Edge) sono le più umane; poi Google; maschili prima, Turiddu è un lui */
function score(x){ let s = 0; const n = x.name;
  if(/natural|online|neural/i.test(n)) s += 100;
  if(/diego|giuseppe|benigno|calimero|cataldo|gianni|lisandro|rinaldo|luca|cosimo/i.test(n)) s += 20;
  if(/google/i.test(n)) s += 50;
  if(/isabella|elsa|fabiola|fiamma|imelda|irma|palmira|pierina|alice|federica|paola/i.test(n)) s += 10;
  return s; }
T.voices = () => { try{ return speechSynthesis.getVoices().filter(x => /^it/i.test(x.lang)).sort((a,b) => score(b) - score(a)); }catch(e){ return []; } };
function pick(){ const v = T.voices(); voice = v.find(x => x.name === wanted) || v[0] || null; if(T.onVoices) T.onVoices(); }
T.setVoice = name => { wanted = name || ''; pick(); };
T.voiceName = () => voice ? voice.name : '';
try{ pick(); speechSynthesis.addEventListener('voiceschanged', pick); }catch(e){}
T.say = function(text, rate, onStart, onEnd){
  try{ speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(text); u.lang = 'it-IT'; if(voice) u.voice = voice; u.rate = voice && /natural|online|neural/i.test(voice.name) ? Math.min(1.05, (rate || .9) + .1) : (rate || .9); u.pitch = 1;
    if(onStart) u.onstart = onStart; if(onEnd){ u.onend = onEnd; u.onerror = onEnd; } speechSynthesis.speak(u); }catch(e){ if(onEnd) onEnd(); }
};
/* Turiddu, the snowman host with a coppola (original character) */
(Tombola.art = Tombola.art || {}).turiddu = `<svg viewBox="0 0 160 220" aria-hidden="true">
<ellipse cx="80" cy="212" rx="58" ry="7" fill="rgba(0,0,0,.25)"/>
<circle cx="80" cy="160" r="52" fill="#fff"/><circle cx="80" cy="160" r="52" fill="url(#sh)"/>
<defs><radialGradient id="sh" cx=".35" cy=".3" r=".8"><stop offset=".6" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#c9d6e3"/></radialGradient></defs>
<circle cx="80" cy="140" r="4" fill="#1d1416"/><circle cx="80" cy="160" r="4" fill="#1d1416"/><circle cx="80" cy="180" r="4" fill="#1d1416"/>
<g class="arm-l"><path d="M34 140 L6 116 M14 123 L4 128 M14 123 L12 111" stroke="#6b3e1f" stroke-width="4" stroke-linecap="round" fill="none"/></g>
<g class="arm-r"><path d="M126 140 L154 112 M146 120 L156 124 M146 120 L148 108" stroke="#6b3e1f" stroke-width="4" stroke-linecap="round" fill="none"/></g>
<g class="head"><circle cx="80" cy="74" r="38" fill="#fff"/><circle cx="80" cy="74" r="38" fill="url(#sh)"/>
<path d="M44 92 Q80 112 116 92 L118 104 Q80 122 42 104Z" fill="#d4172a"/><path d="M98 104 l10 30 l12 -4 l-8 -28z" fill="#d4172a"/><path d="M100 112 l6 0 M103 122 l7 -1" stroke="#fff" stroke-width="2"/>
<circle cx="66" cy="66" r="5" fill="#1d1416"/><circle cx="94" cy="66" r="5" fill="#1d1416"/><circle cx="68" cy="64" r="1.6" fill="#fff"/><circle cx="96" cy="64" r="1.6" fill="#fff"/>
<path d="M58 56 q8 -6 14 -1 M86 55 q7 -5 14 1" stroke="#1d1416" stroke-width="3" fill="none" stroke-linecap="round"/>
<path d="M80 74 L108 80 L80 82Z" fill="#f08a24"/>
<path d="M62 86 q18 4 36 0" stroke="#1d1416" stroke-width="3" fill="none" stroke-linecap="round"/>
<path d="M62 84 q8 -10 18 -4 q10 -6 18 4 q-8 -3 -18 2 q-10 -5 -18 -2z" fill="#1d1416"/>
<ellipse class="mouth" cx="80" cy="91" rx="7" ry="2" fill="#7a0a14"/>
<path d="M40 48 Q46 22 80 22 Q116 22 122 46 Q132 48 134 54 Q100 58 40 54Z" fill="#5b4a3a"/><path d="M40 54 Q90 60 134 54" stroke="#3b2f25" stroke-width="3" fill="none"/>
<path d="M50 36 q30 -8 64 2" stroke="#7a6652" stroke-width="2" fill="none"/></g>
</svg>`;
})();

/* Christmas artwork (inline SVG) */
Tombola.art = Object.assign(Tombola.art || {}, {
  tree: `<svg viewBox="0 0 200 260" aria-hidden="true"><polygon points="100,8 108,28 130,28 112,40 119,62 100,49 81,62 88,40 70,28 92,28" fill="#f5c518"/><polygon points="100,40 150,110 125,110 170,170 138,170 190,232 10,232 62,170 30,170 75,110 50,110" fill="#146b3a"/><polygon points="100,40 150,110 125,110 170,170 138,170 190,232 100,232" fill="#0f5a30"/><rect x="86" y="232" width="28" height="24" fill="#6b3e1f"/><path d="M62 120 Q100 140 140 118 M48 178 Q100 202 156 176" stroke="#f5c518" stroke-width="4" fill="none"/><circle cx="80" cy="126" r="7" fill="#d4172a"/><circle cx="120" cy="129" r="7" fill="#fff"/><circle cx="100" cy="92" r="6" fill="#d4172a"/><circle cx="66" cy="186" r="8" fill="#fff"/><circle cx="104" cy="196" r="8" fill="#d4172a"/><circle cx="140" cy="186" r="8" fill="#f5c518"/><circle cx="84" cy="160" r="6" fill="#f5c518"/><circle cx="128" cy="156" r="6" fill="#d4172a"/></svg>`,
  gift: (a,b) => `<svg viewBox="0 0 100 100" aria-hidden="true"><defs><linearGradient id="gs" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".35"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".35"/></linearGradient></defs><ellipse cx="50" cy="97" rx="44" ry="4" fill="rgba(0,0,0,.25)"/><rect x="10" y="38" width="80" height="58" rx="4" fill="${a}"/><rect x="5" y="26" width="90" height="18" rx="3" fill="${a}"/><rect x="44" y="26" width="12" height="70" fill="${b}"/><rect x="10" y="38" width="80" height="58" rx="4" fill="url(#gs)"/><rect x="5" y="26" width="90" height="18" rx="3" fill="url(#gs)"/><rect x="10" y="44" width="80" height="4" fill="rgba(0,0,0,.18)"/><path d="M50 26 C30 2 14 18 50 26 C86 18 70 2 50 26" fill="none" stroke="${b}" stroke-width="7"/><circle cx="50" cy="26" r="6" fill="${b}"/></svg>`,
  holly: `<svg viewBox="0 0 120 80" aria-hidden="true"><path d="M60 40 C40 10 18 26 6 18 C14 30 8 40 18 48 C30 44 40 54 60 40Z" fill="#146b3a"/><path d="M60 40 C80 10 102 26 114 18 C106 30 112 40 102 48 C90 44 80 54 60 40Z" fill="#0f5a30"/><circle cx="52" cy="44" r="8" fill="#d4172a"/><circle cx="66" cy="46" r="8" fill="#d4172a"/><circle cx="59" cy="34" r="8" fill="#e8283c"/></svg>`,
  garland: n => `<svg viewBox="0 0 ${n*60} 44" preserveAspectRatio="none" aria-hidden="true"><defs>${['#f5c518','#ffffff','#2e9e5b','#d4172a'].map((c,k)=>`<radialGradient id="bb${k}" cx=".35" cy=".3" r=".75"><stop offset="0" stop-color="#fff"/><stop offset=".25" stop-color="${c}"/><stop offset="1" stop-color="${['#8a6a00','#9aa3b5','#0f4a2a','#6e0a14'][k]}"/></radialGradient>`).join('')}<linearGradient id="gl" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2a8a4e"/><stop offset="1" stop-color="#0b4a26"/></linearGradient></defs><path d="${Array.from({length:n},(_,i)=>`M${i*60} 4 Q${i*60+30} 30 ${i*60+60} 4`).join(' ')}" stroke="url(#gl)" stroke-width="7" fill="none"/>${Array.from({length:n},(_,i)=>`<rect x="${i*60+27}" y="15" width="6" height="6" rx="1" fill="#d9b23a"/><circle cx="${i*60+30}" cy="30" r="9" fill="url(#bb${i%4})"/>`).join('')}</svg>`
});

/* La smorfia napoletana, in italiano */
Tombola.SMORFIA = ['','L\'Italia','La bambina','La gatta','Il maiale','La mano','Quella che guarda a terra','Il vasetto','La Madonna','La figliolanza','I fagioli','I topolini','I soldati','Sant\'Antonio','L\'ubriaco','Il ragazzo','Il culo','La disgrazia','Il sangue','La risata','La festa','La donna nuda','Il pazzo','Lo scemo','Le guardie','Natale','Nannina','Il vaso da notte','Le tette','Il padre dei bambini','Le palle del tenente','Il padrone di casa','Il capitone','Gli anni di Cristo','La testa','L\'uccellino','Le nacchere','Il monaco','Le botte','La corda al collo','La noia','Il coltello','Il caffè','La donna al balcone','Le prigioni','Il vino buono','I soldi','Il morto','Il morto che parla','Il pezzo di carne','Il pane','Il giardino','La mamma','Il vecchio','Il cappello','La musica','La caduta','Il gobbo','Il pacchetto','I peli','Si lamenta','Il cacciatore','Il morto ammazzato','La sposa','La marsina','Il pianto','Le due zitelle','Il totano nella chitarra','La zuppa cotta','Sottosopra','Il palazzo','L\'uomo di merda','La meraviglia','L\'ospedale','La grotta','Pulcinella','La fontana','I diavoli','La bella ragazza','Il ladro','La bocca','I fiori','La tavola imbandita','Il maltempo','La chiesa','Le anime del purgatorio','La bottega','I pidocchi','I caciocavalli','La vecchia','La paura'];

/* Un'immagine (emoji a colori) per ogni significato della smorfia */
Tombola.SMORFIA_EMO = ['','🇮🇹','👧','🐈','🐷','✋','😏👇','🏺','🙏','👨‍👩‍👧‍👦','🫘','🐭','💂','😇','🥴🍷','👦','🍑','💥🙀','🩸','😂','🎉','🫣👩','🤪','🤡','👮','🎄','👩','🚽💩','🍈🍈','👨‍👧','🎖️⚽⚽','🏠','🐟','✝️','🗣️','🐦','🪇🎶','📿','🥊💥','🪢😵','🥱💤','🔪','☕','👩‍🦰🪟','⛓️','🍷','💰','💀','💀💬','🥩','🍞','🌷','👩‍👧','👴','🎩','🎵','🍌🤕','🐪🍀','🎁','🦍','😩🗯️','🏹','💀🔪','👰','🤵','😭','👵🐈👵','🦑🎸','🍲','🙃','🏢','💩🧍‍♂️','😮','🏥','⛰️🦇','🎭','⛲','😈','💃','🦹💰','👄','💐','🍽️','⛈️','⛪','🔥👻','🏪','🐜😖','🧀','👵','😱'];

/* Le stesse immagini come file (Twemoji, CC-BY 4.0, cartella smorfia/): uguali su Windows, iPhone e Android,
   anche dove il sistema non sa disegnare un'emoji (es. le bandiere su Windows) */
Tombola.emoHTML = function(n){
  const e = Tombola.SMORFIA_EMO[n] || '';
  if(!e) return '';
  if(!(window.Intl && Intl.Segmenter)) return Tombola.esc ? Tombola.esc(e) : e; /* browser vecchio: l'emoji del sistema */
  const seg = [...new Intl.Segmenter('it', {granularity: 'grapheme'}).segment(e)].map(x => x.segment);
  return seg.map(g => {
    let cps = [...g].map(c => c.codePointAt(0).toString(16));
    if(!cps.includes('200d')) cps = cps.filter(c => c !== 'fe0f');
    return `<img src="smorfia/${cps.join('-')}.svg" alt="${g}" draggable="false">`;
  }).join('');
};
