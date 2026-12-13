/* Scene 3D della tombola: Turiddu (pupazzo di neve con la coppola) e le decorazioni natalizie.
   Usa three.js; se il 3D non è disponibile le pagine restano con i disegni piatti. */
(function(){
const S = window.Scena3D = {};
S.ok = (() => { try{ const c = document.createElement('canvas'); return !!(window.THREE && (c.getContext('webgl2') || c.getContext('webgl'))); }catch(e){ return false; } })();
if(!S.ok) return;
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

function setup(canvas, fov){
  const r = new THREE.WebGLRenderer({canvas, antialias: true, alpha: true});
  r.setPixelRatio(Math.min(2, devicePixelRatio || 1));
  r.outputEncoding = THREE.sRGBEncoding;
  r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.35;
  r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(fov || 30, 1, .1, 100);
  scene.add(new THREE.HemisphereLight(0xfff4e8, 0x5a1020, .9));
  const key = new THREE.DirectionalLight(0xffffff, 1.5);
  key.position.set(3, 6, 5); key.castShadow = true; key.shadow.mapSize.set(1024, 1024);
  key.shadow.camera.left = -4; key.shadow.camera.right = 4; key.shadow.camera.top = 5; key.shadow.camera.bottom = -2; key.shadow.radius = 4;
  scene.add(key);
  const rim = new THREE.DirectionalLight(0xffd27a, .8); rim.position.set(-4, 3, -3); scene.add(rim);
  const resize = () => { const w = canvas.clientWidth || 1, h = canvas.clientHeight || 1; r.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); };
  const ro = new ResizeObserver(resize); ro.observe(canvas); resize();
  return {r, scene, cam};
}
const lin = c => new THREE.Color(c).convertSRGBToLinear();
const std = (color, o) => { const m = new THREE.MeshStandardMaterial(Object.assign({roughness: .6, metalness: 0}, o || {})); m.color = lin(color); if(o && o.emissive !== undefined) m.emissive = lin(o.emissive); return m; };
function mesh(geo, mat, x, y, z, parent){ const m = new THREE.Mesh(geo, mat); m.position.set(x||0, y||0, z||0); m.castShadow = true; m.receiveShadow = true; if(parent) parent.add(m); return m; }

/* snow texture: soft speckles so the snowman does not look like plastic */
function snowTex(){
  const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d');
  x.fillStyle = '#ffffff'; x.fillRect(0,0,256,256);
  for(let i=0;i<2600;i++){ const g = 228 + Math.random()*27|0; x.fillStyle = `rgb(${g},${g},${Math.min(255,g+6)})`; x.fillRect(Math.random()*256, Math.random()*256, 2, 2); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.encoding = THREE.sRGBEncoding; return t;
}
function stripeTex(a, b, n){
  const c = document.createElement('canvas'); c.width = 64; c.height = 256; const x = c.getContext('2d');
  for(let i=0;i<n;i++){ x.fillStyle = i%2 ? b : a; x.fillRect(0, i*256/n, 64, 256/n); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.encoding = THREE.sRGBEncoding; return t;
}
function tweedTex(){
  const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d');
  x.fillStyle = '#6b5640'; x.fillRect(0,0,128,128);
  for(let i=0;i<128;i+=4){ x.fillStyle = i%8 ? 'rgba(40,28,18,.35)' : 'rgba(150,125,95,.35)'; x.fillRect(i,0,2,128); x.fillRect(0,i,128,2); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(3,3); t.encoding = THREE.sRGBEncoding; return t;
}

/* ---------------- Turiddu ---------------- */
S.turiddu = function(canvas, isTalking, walkDir){
  const {r, scene, cam} = setup(canvas, 26);
  cam.position.set(0, 2.3, 10.8); cam.lookAt(0, 2.05, 0);
  const snow = std(0xffffff, {map: snowTex(), roughness: .85});
  const coal = std(0x151515, {roughness: .3, metalness: .2});
  const guy = new THREE.Group(); scene.add(guy);
  // shadow catcher
  const ground = new THREE.Mesh(new THREE.CircleGeometry(1.6, 40), new THREE.ShadowMaterial({opacity: .28}));
  ground.rotation.x = -Math.PI/2; ground.receiveShadow = true; scene.add(ground);
  mesh(new THREE.SphereGeometry(1, 48, 32), snow, 0, .9, 0, guy).scale.set(1, .92, 1);
  const torso = mesh(new THREE.SphereGeometry(.74, 48, 32), snow, 0, 2.15, 0, guy);
  [2.45, 2.15, 1.85].forEach(y => mesh(new THREE.SphereGeometry(.07, 16, 12), coal, 0, y, .72, guy));
  // scarf
  const red = std(0xc8102e, {roughness: .8});
  const scarf = mesh(new THREE.TorusGeometry(.5, .13, 16, 40), red, 0, 2.78, 0, guy); scarf.rotation.x = Math.PI/2;
  const tail = mesh(new THREE.BoxGeometry(.24, .7, .08), red, .3, 2.45, .5, guy); tail.rotation.z = .25; tail.rotation.x = -.25;
  const fringe = std(0xffffff); mesh(new THREE.BoxGeometry(.26, .06, .09), fringe, .38, 2.12, .58, guy).rotation.z = .25;
  // head
  const head = new THREE.Group(); head.position.set(0, 3.25, 0); guy.add(head);
  mesh(new THREE.SphereGeometry(.56, 48, 32), snow, 0, 0, 0, head);
  const eyeMat = std(0x111111, {roughness: .15, metalness: .3});
  const eyes = [-.2, .2].map(x => { const e = mesh(new THREE.SphereGeometry(.075, 20, 14), eyeMat, x, .03, .52, head); return e; });
  const glint = std(0xffffff, {emissive: 0xffffff, emissiveIntensity: .6});
  [-.18, .22].forEach(x => mesh(new THREE.SphereGeometry(.022, 10, 8), glint, x, .06, .59, head));
  // eyebrows
  const brow = std(0x2a2a2a);
  [-.2, .2].forEach((x, i) => { const b = mesh((THREE.CapsuleGeometry ? new THREE.CapsuleGeometry(.025, .12, 4, 8) : new THREE.CylinderGeometry(.025, .025, .14, 8)), brow, x, .15, .53, head); b.rotation.z = Math.PI/2 + (i ? -.25 : .25); });
  const nose = mesh(new THREE.ConeGeometry(.08, .5, 24), std(0xf07c1a, {roughness: .55}), 0, -.08, .78, head); nose.rotation.x = Math.PI/2;
  // mustache, Sicilian style
  const must = std(0x2b2018, {roughness: .9});
  [-1, 1].forEach(s => { const m = mesh(new THREE.TorusGeometry(.11, .035, 10, 20, Math.PI*.9), must, s*.1, -.21, .5, head); m.rotation.z = s > 0 ? Math.PI*1.05 : -Math.PI*.05 + Math.PI; m.rotation.y = s*.35; });
  const mouth = mesh(new THREE.SphereGeometry(.09, 20, 14), std(0x5a0a12, {roughness: .4}), 0, -.33, .46, head); mouth.scale.set(1.1, .25, .5);
  // coppola (flat cap)
  const tw = std(0xffffff, {map: tweedTex(), roughness: .95});
  const cap = mesh(new THREE.SphereGeometry(.6, 40, 20, 0, Math.PI*2, 0, Math.PI/2), tw, 0, .14, -.04, head); cap.scale.set(1.04, .68, 1.12); cap.rotation.x = .08;
  const brim = mesh(new THREE.SphereGeometry(.5, 32, 12, 0, Math.PI*2, 0, Math.PI/2), std(0x4e3c2b, {roughness: .95}), 0, .2, .34, head); brim.scale.set(.85, .14, .7); brim.rotation.x = .45;
  mesh(new THREE.SphereGeometry(.05, 12, 8), tw, 0, .57, .02, head);
  // stick arms
  const wood = std(0x6b4423, {roughness: .9});
  function arm(side){
    const g = new THREE.Group(); g.position.set(side*.68, 2.3, 0); guy.add(g);
    const a = mesh(new THREE.CylinderGeometry(.04, .055, 1.25, 8), wood, 0, .55, 0, g); a.rotation.z = -side*.0;
    const f1 = mesh(new THREE.CylinderGeometry(.025, .03, .35, 6), wood, -side*.1, 1.12, 0, g); f1.rotation.z = side*.6;
    const f2 = mesh(new THREE.CylinderGeometry(.025, .03, .3, 6), wood, side*.1, 1.1, 0, g); f2.rotation.z = -side*.6;
    g.rotation.z = -side*1.0; return g;
  }
  const armL = arm(-1), armR = arm(1);
  let t = 0, blink = 0, talkAmt = 0, turn = 0;
  const visible = () => canvas.offsetParent !== null;
  (function tick(){
    requestAnimationFrame(tick);
    if(!visible()) return;
    t += reduce ? 0 : .016;
    const talking = isTalking();
    talkAmt += ((talking ? 1 : 0) - talkAmt) * .15;
    guy.position.y = Math.abs(Math.sin(t*2.2)) * .06;
    guy.rotation.z = Math.sin(t*1.1) * .03;
    const dir = walkDir ? walkDir() : 0;
    turn += ((dir ? dir*.95 : Math.sin(t*.6)*.25) - turn) * .08;
    guy.rotation.y = turn;
    if(dir){ guy.position.y = Math.abs(Math.sin(t*7)) * .14; guy.rotation.z = Math.sin(t*7) * .07; }
    head.rotation.z = Math.sin(t*1.7) * .08 + talkAmt * Math.sin(t*6) * .05;
    head.rotation.x = talkAmt * Math.sin(t*9) * .04;
    mouth.scale.y = .25 + talkAmt * (.6 + .5*Math.sin(t*22)) ;
    armR.rotation.z = -1.0 - talkAmt * (.7 + .35*Math.sin(t*8));
    armL.rotation.z = 1.0 + Math.sin(t*1.3) * .1;
    blink -= .016; const closed = blink < .12 && blink > 0; if(blink < -3 - Math.random()*3) blink = .15;
    eyes.forEach(e => e.scale.y = closed ? .15 : 1);
    r.render(scene, cam);
  })();
};

/* ---------------- Christmas scene: tree, gifts, candy cane ---------------- */
S.deco = function(canvas){
  const {r, scene, cam} = setup(canvas, 32);
  cam.position.set(0, 2.5, 10); cam.lookAt(0, 2.25, 0);
  const ground = mesh(new THREE.CylinderGeometry(4.2, 4.4, .3, 64), std(0xffffff, {map: snowTex(), roughness: .9}), 0, -.15, 0, scene);
  ground.castShadow = false;
  // tree
  const tree = new THREE.Group(); scene.add(tree);
  mesh(new THREE.CylinderGeometry(.22, .28, .7, 16), std(0x6b3e1f, {roughness: .95}), 0, .35, 0, tree);
  const green = std(0x0e5a2f, {roughness: .7, flatShading: true});
  const snowCap = std(0xffffff, {roughness: .9});
  [[1.75, 1.6, 1.3], [1.4, 1.4, 2.25], [1.0, 1.2, 3.05], [.6, .95, 3.7]].forEach(([rad, h, y]) => {
    mesh(new THREE.ConeGeometry(rad, h, 9, 1), green, 0, y, 0, tree);
  });
  // tinsel spiral
  const pts = []; for(let i=0;i<=120;i++){ const k = i/120, a = k*Math.PI*7; const rad = 1.65*(1-k)+.25; pts.push(new THREE.Vector3(Math.cos(a)*rad, .9 + k*3.2, Math.sin(a)*rad)); }
  mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 240, .035, 6), std(0xf5c518, {metalness: .9, roughness: .25}), 0, 0, 0, tree);
  // baubles
  const colors = [0xd4172a, 0xf5c518, 0xe8e8f0, 0x1f4fbf, 0xd4172a];
  for(let i=0;i<22;i++){
    const k = Math.random(), y = .8 + k*2.9, rad = (1.7 - k*1.35) * .95, a = Math.random()*Math.PI*2;
    mesh(new THREE.SphereGeometry(.12 + Math.random()*.05, 20, 14), std(colors[i%colors.length], {metalness: .8, roughness: .18}), Math.cos(a)*rad, y, Math.sin(a)*rad, tree);
  }
  // fairy lights
  const lights = [];
  for(let i=0;i<34;i++){
    const k = i/34, a = k*Math.PI*9 + 1, y = .75 + k*3.1, rad = (1.72 - k*1.38);
    const m = std(0xfff1c0, {emissive: [0xffd24a, 0xff5a5a, 0x7ad7ff, 0x9cff8a][i%4], emissiveIntensity: 1.5});
    lights.push(mesh(new THREE.SphereGeometry(.055, 10, 8), m, Math.cos(a)*rad, y, Math.sin(a)*rad, tree));
  }
  // star
  const shape = new THREE.Shape();
  for(let i=0;i<10;i++){ const a = i/10*Math.PI*2 + Math.PI/2, rad = i%2 ? .16 : .38; const x = Math.cos(a)*rad, y = Math.sin(a)*rad; i ? shape.lineTo(x, y) : shape.moveTo(x, y); }
  const star = mesh(new THREE.ExtrudeGeometry(shape, {depth: .1, bevelEnabled: true, bevelThickness: .04, bevelSize: .03, bevelSegments: 2}), std(0xf5c518, {metalness: .9, roughness: .2, emissive: 0x8a6400, emissiveIntensity: .7}), 0, 4.35, -.05, tree);
  const glow = new THREE.PointLight(0xffd76a, 1.2, 5); glow.position.set(0, 4.3, .6); tree.add(glow);
  // gifts
  function gift(x, z, w, h, d, col, rib, rot){
    const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = rot; scene.add(g);
    mesh(new THREE.BoxGeometry(w, h, d), std(col, {roughness: .5}), 0, h/2, 0, g);
    const rm = std(rib, {metalness: .5, roughness: .3});
    mesh(new THREE.BoxGeometry(w+.02, h+.02, .12), rm, 0, h/2, 0, g);
    mesh(new THREE.BoxGeometry(.12, h+.02, d+.02), rm, 0, h/2, 0, g);
    [-1, 1].forEach(s => { const b = mesh(new THREE.TorusGeometry(.13, .045, 10, 20), rm, s*.12, h+.1, 0, g); b.rotation.y = Math.PI/2; b.rotation.x = s*.5; b.scale.set(1, 1, .6); });
    return g;
  }
  gift(-2.3, .9, .9, .75, .9, 0xc8102e, 0xf5c518, .4);
  gift(-1.6, 1.8, .7, .55, .7, 0x13693a, 0xffffff, -.3);
  gift(2.1, 1.1, 1.0, .9, .8, 0xffffff, 0xc8102e, -.5);
  gift(1.5, 2.0, .6, .45, .6, 0x1f4fbf, 0xf5c518, .2);
  gift(2.9, .2, .55, .5, .55, 0xf5c518, 0xc8102e, .7);
  // candy cane
  const cpts = []; for(let i=0;i<=30;i++){ const k = i/30; if(k < .7) cpts.push(new THREE.Vector3(0, k/.7*1.6, 0)); else { const a = (k-.7)/.3*Math.PI; cpts.push(new THREE.Vector3(.25 - Math.cos(a)*.25, 1.6 + Math.sin(a)*.25, 0)); } }
  const ct = stripeTex('#ffffff', '#d4172a', 16); ct.repeat.set(1, 1);
  const cane = mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(cpts), 80, .07, 12), std(0xffffff, {map: ct, roughness: .35}), -3.1, 0, -.3, scene); cane.rotation.z = .15;
  let t = 0;
  const visible = () => canvas.offsetParent !== null;
  (function tick(){
    requestAnimationFrame(tick);
    if(!visible()) return;
    t += reduce ? 0 : .016;
    tree.rotation.y = Math.sin(t*.25) * .35;
    star.rotation.y = t * .8;
    lights.forEach((l, i) => l.material.emissiveIntensity = .5 + 1.4 * (0.5 + 0.5*Math.sin(t*3 + i*1.7)));
    glow.intensity = 1 + .3*Math.sin(t*2);
    r.render(scene, cam);
  })();
};
})();
