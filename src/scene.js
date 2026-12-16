// Cena 3D: carro, chão de vidro com reflexo, sombras, luzes (adaptado do K.I.T.T. Dashboard)
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { INTER_LIGHT } from './floorfont.js';

const REFL_SHADER = {
  uniforms: {
    color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null },
    uStrength: { value: .5 }, uBlur: { value: .45 }, uTexel: { value: new THREE.Vector2(1 / 1024, 1 / 1024) }, uSize: { value: new THREE.Vector2(5.8, 3.4) },
  },
  vertexShader: `uniform mat4 textureMatrix; varying vec4 vUv; varying vec2 vLocal; varying vec3 vWorld;
    #include <common>
    #include <logdepthbuf_pars_vertex>
    void main(){ vUv = textureMatrix * vec4(position, 1.0); vLocal = position.xy; vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      #include <logdepthbuf_vertex>
    }`,
  fragmentShader: `uniform vec3 color; uniform sampler2D tDiffuse; uniform float uStrength; uniform float uBlur; uniform vec2 uTexel; uniform vec2 uSize;
    varying vec4 vUv; varying vec2 vLocal; varying vec3 vWorld;
    #include <logdepthbuf_pars_fragment>
    void main(){
      #include <logdepthbuf_fragment>
      vec2 uv = vUv.xy / vUv.w;
      float d = length(vLocal / uSize);
      float fade = 1.0 - smoothstep(0.45, 1.0, d);
      float c = abs(dot(normalize(cameraPosition - vWorld), vec3(0.0, 1.0, 0.0)));
      float fres = mix(0.55, 1.0, pow(1.0 - c, 2.0));
      float blur = uBlur * (1.0 + 0.8 * d);
      vec4 sum = vec4(0.0); float ws = 0.0;
      for (int i = -1; i <= 1; i++){ for (int j = -1; j <= 1; j++){
        vec2 o = vec2(float(i), float(j)); float w = exp(-dot(o, o) / 1.5);
        sum += texture2D(tDiffuse, uv + o * uTexel * blur) * w; ws += w; } }
      vec4 r = sum / ws;
      gl_FragColor = vec4(r.rgb * color * 0.86, r.a * uStrength * fade * fres);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
};

function radialTex(stops, size = 256) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const x = c.getContext('2d'); const g = x.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  stops.forEach(([o, col]) => g.addColorStop(o, col)); x.fillStyle = g; x.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

// Estúdio escuro com faixas de luz laterais e uma caixa de luz suave em cima
// (o RoomEnvironment tinha um teto muito claro que deixava o capô branco)
function studioEnv(light) {
  const env = new THREE.Scene();
  const basic = (c, k = 1) => new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.BackSide });
  const room = new THREE.Mesh(new THREE.SphereGeometry(20, 32, 16), basic(light ? 0x9a9da2 : 0x45474c)); env.add(room);   // tema claro: estúdio claro (os pretos refletem-no e ganham forma)
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.MeshBasicMaterial({ color: light ? 0x8a8c90 : 0x1c1c1f })); floor.rotation.x = -Math.PI / 2; floor.position.y = -1.2; env.add(floor);
  const panel = (w, h, k, x, y, z, rx, ry) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 1, 1).multiplyScalar(k), side: THREE.DoubleSide })); m.position.set(x, y, z); m.rotation.set(rx, ry, 0); env.add(m); };
  panel(14, 2.2, 1.0, 0, 9, 0, Math.PI / 2, 0);             // caixa de luz em cima (suave)
  panel(18, .9, 3.2, 0, 2.6, -9, 0, 0);                      // faixa lateral esquerda
  panel(18, .9, 3.2, 0, 2.6, 9, 0, Math.PI);                 // faixa lateral direita
  panel(.9, 6, 2.2, 11, 3, 0, 0, -Math.PI / 2);              // faixa à frente
  panel(.9, 6, 1.6, -11, 3, 0, 0, Math.PI / 2);              // faixa atrás
  return env;
}

// Contorno da tampa da bagageira (do desenho do Diogo), calculado em cada pixel para a linha sair lisa.
// vF = posição em fração da caixa do carro: x 0 = traseira → 1 = frente; y 0 = chão → 1 = tejadilho; z 0 = esquerda → 1 = direita
const TRUNK_GLSL = `
float gftTrunk(vec3 f) {
  float zl = f.y >= .66 ? .12 : (f.y >= .6 ? .11 : mix(.25, .15, clamp((f.y - .44) / .16, 0., 1.)));
  return min(min(min(f.z - zl, 1. - zl - f.z), min(f.y - .44, .95 - f.y)), .19 - f.x);
}`;

export class CarScene {
  constructor(canvas, modelUrl, opts = {}) {
    this.canvas = canvas; this.modelUrl = modelUrl; this.opts = opts;
    this.G = { ready: false, fx: {}, glows: {}, anchors: {}, t0: performance.now() };
    this.state = { charging: false, plugged: false, climate: false, dark: true, paint: { hex: '#eef0f2', m: .05, r: .32 } };
    this.bottomInset = 0; this.leftInset = 0;
    this.reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    try {
      this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    } catch (e) { this.failed = true; return; }
    const r = this.renderer;
    r.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap; r.shadowMap.autoUpdate = false;

    const scene = this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(28, 1, 0.5, 60);
    this.HOME = { dir: new THREE.Vector3(0.72, 0.27, -0.64).normalize(), target: new THREE.Vector3(0, 0.62, 0), dist: 9 };
    const pm = new THREE.PMREMGenerator(r);
    this._envDark = pm.fromScene(studioEnv(false), 0.04).texture;
    scene.environment = this._envDark;
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 0.6); scene.add(this.hemi);
    const sun = this.sun = new THREE.DirectionalLight(0xffffff, 1.6);
    sun.position.set(1.5, 8, -2.5); sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048); sun.shadow.radius = 6; sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.03;
    Object.assign(sun.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: 1, far: 20 });
    scene.add(sun);

    const G = this.G;
    const mobile = matchMedia('(pointer: coarse)').matches;
    G.reflBase = mobile ? .7 : 1.4; G.reflQ = G.reflBase; G.lastMove = 0; G.reflNeed = 3;
    const refl = new Reflector(new THREE.PlaneGeometry(12, 7), { shader: REFL_SHADER, textureWidth: 1024, textureHeight: 1024, clipBias: 0.003, color: 0xffffff, multisample: mobile ? 0 : 4 });
    refl.rotation.x = -Math.PI / 2; refl.material.transparent = true; refl.material.depthWrite = false; refl.renderOrder = 0;
    scene.add(refl); G.refl = refl;
    const reflRender = refl.onBeforeRender;
    refl.onBeforeRender = (...a) => { if (G.reflNeed > 0 || G.moving || G.animating) { const ft = G.ftext, v = ft && ft.visible; if (ft) ft.visible = false; reflRender.apply(refl, a); if (ft) ft.visible = v; if (G.reflNeed > 0) G.reflNeed--; } };   // o texto do chão não entra no reflexo

    const ground = G.ground = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.ShadowMaterial({ opacity: .28 }));
    ground.rotation.x = -Math.PI / 2; ground.position.y = 0.001; ground.receiveShadow = true; ground.renderOrder = 1; scene.add(ground);
    const blob = G.blob = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: radialTex([[0, 'rgba(0,0,0,.55)'], [.55, 'rgba(0,0,0,.22)'], [1, 'rgba(0,0,0,0)']]), transparent: true, depthWrite: false }));
    blob.rotation.x = -Math.PI / 2; blob.position.y = 0.002; blob.renderOrder = 2; scene.add(blob);

    const c = this.controls = new OrbitControls(this.camera, canvas);
    c.enableDamping = true; c.dampingFactor = 0.07; c.enablePan = false; c.rotateSpeed = 0.6;
    c.minPolarAngle = 0.55; c.maxPolarAngle = 1.48; c.target.copy(this.HOME.target);
    c.addEventListener('start', () => { G.userAt = performance.now(); G.dragging = true; G.homing = false; });
    c.addEventListener('end', () => { G.userAt = performance.now(); G.dragging = false; });

    // tocar no Wall Connector abre o painel dele (Diogo, 10/12/2026). Só um toque: arrastar continua a rodar o carro
    let dn = null;
    canvas.addEventListener('pointerdown', e => { dn = e.isPrimary && !e.button ? { x: e.clientX, y: e.clientY, t: e.timeStamp } : null; });
    canvas.addEventListener('click', e => {
      if (!dn || Math.hypot(e.clientX - dn.x, e.clientY - dn.y) > 8 || e.timeStamp - dn.t > 700) return;
      if (this._tappable() && this._hitCharger(e.clientX, e.clientY, true)) this.opts.onCharger();
    });
    canvas.addEventListener('pointermove', e => { if (e.pointerType === 'mouse' && !e.buttons) canvas.style.cursor = this._tappable() && this._hitCharger(e.clientX, e.clientY) ? 'pointer' : ''; });

    this._tmp = new THREE.Vector3(); this._camDir = new THREE.Vector3(); this._lastCam = new THREE.Matrix4();
    this.load();
  }

  load() {
    const loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder);
    if (this.opts.buffer) { loader.parse(this.opts.buffer, '', gltf => this._onModel(gltf), err => { this.failed = true; console.error('Garage for Tesla: model', err); }); return; }
    loader.load(this.modelUrl, gltf => this._onModel(gltf), undefined, err => { this.failed = true; console.error('Garage for Tesla: model', err); this.opts.onError && this.opts.onError(err); });
  }

  _onModel(gltf) {
    const G = this.G, scene = this.scene;
    const car = gltf.scene;
    let box = new THREE.Box3().setFromObject(car);
    const size = box.getSize(new THREE.Vector3());
    car.scale.setScalar((this.opts.length || 4.72) / Math.max(size.x, size.z)); car.updateMatrixWorld(true);
    box = new THREE.Box3().setFromObject(car);
    const ctr = box.getCenter(new THREE.Vector3());
    car.position.set(-ctr.x, -box.min.y, -ctr.z); car.updateMatrixWorld(true);
    box = new THREE.Box3().setFromObject(car);
    G.box = box; G.car = car;
    const mats = {};
    car.traverse(o => {
      if (!o.isMesh) return;
      o.castShadow = true; o.receiveShadow = true;
      const n = o.material.name;
      if (n === (this.opts.paintName || 'Paint')) {
        o.material = this.paintMat = this.paintMat || new THREE.MeshPhysicalMaterial({ name: 'Paint', clearcoat: 1, clearcoatRoughness: .06 });
      }
      if (/glass|sub31Mtl/i.test(n)) o.castShadow = false;
      (mats[o.material.name] ||= []).push(o);
    });
    G.mats = mats;
    const lightMat = (name, col) => (mats[name] || []).forEach(o => {
      o.material = o.material.clone(); o.material.emissive = new THREE.Color(col); o.material.emissiveIntensity = 0;
      (G.lightMats ||= {})[name] = (G.lightMats[name] || []).concat(o.material);
    });
    lightMat('HeadLight', 0xfff4dc); lightMat('TailLight', 0xff2020); lightMat('RearLightBar', 0xff2a1a);
    this._handles(box, mats);
    this._applyInterior();
    this._heatParts(box, mats);
    this._seatRims(mats);
    this._regions(box, mats);
    scene.add(car);
    const L = box.max.x - box.min.x, W = box.max.z - box.min.z, H = box.max.y - box.min.y;
    G.blob.scale.set(L * 1.25, W * 1.6, 1);
    const P = (fx, fy, fz) => new THREE.Vector3(box.min.x + fx * L, box.min.y + fy * H, box.min.z + fz * W);
    // frente = +X, lado esquerdo = -Z
    G.anchors = {
      lock: { p: P(.47, 1.0, .5), n: new THREE.Vector3(0, 1, 0) },
      frunk: { p: P(.9, .62, .5), n: new THREE.Vector3(.4, 1, 0) },
      trunk: { p: P(.07, .82, .5), n: new THREE.Vector3(-.4, 1, 0) },
      port: { p: P(.062, .655, .03), n: new THREE.Vector3(-.4, 0, -1) },   // porta de carga: na ponta lateral do farolim esquerdo
    };
    for (const [k, f] of Object.entries(this.opts.anchors || {})) if (G.anchors[k]) G.anchors[k].p = P(...f);
    const boxOf = name => { const list = mats[name]; if (!list || !list.length) return null; const b = new THREE.Box3(); list.forEach(o => b.expandByObject(o)); return b; };
    // brilho das luzes: à altura dos faróis/farolins dos lados, sem contar com as luzes do para-choques nem com a 3.ª luz de travão
    // (no Model S o brilho de trás ficava alto demais e no Model Y 2020–2024 baixo demais; reparo do Diogo, 16/12/2026)
    const lampBox = name => {
      const b = new THREE.Box3(), w = new THREE.Vector3(); let n = 0;
      (mats[name] || []).forEach(o => { const p = o.geometry.attributes.position, ix = o.geometry.index, c = ix ? ix.count : p.count; for (let i = 0; i < c; i++) { w.fromBufferAttribute(p, ix ? ix.getX(i) : i).applyMatrix4(o.matrixWorld); const fy = (w.y - box.min.y) / H, fz = (w.z - box.min.z) / W; if (fy > .42 && fy < .78 && (fz < .3 || fz > .7)) { b.expandByPoint(w); n++; } } });
      return n ? b : boxOf(name);
    };
    const hb = lampBox('HeadLight'), tb = lampBox('TailLight');
    const hy = hb ? (hb.min.y + hb.max.y) / 2 : box.min.y + .55 * H, hx = hb ? hb.max.x : box.max.x - .05;
    const ty = tb ? (tb.min.y + tb.max.y) / 2 : box.min.y + .7 * H, tx = tb ? tb.min.x : box.min.x + .05;
    const hz = [box.min.z + .17 * W, box.max.z - .17 * W], tz = [box.min.z + .14 * W, box.max.z - .14 * W];
    const spr = (color, scale) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: radialTex([[0, 'rgba(255,255,255,1)'], [.25, 'rgba(255,255,255,.55)'], [1, 'rgba(255,255,255,0)']]), color, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending })); s.scale.setScalar(scale); scene.add(s); return s; };
    // opts.headGlow: centro do farol [x, y, distância ao lado], em frações do carro (modelos em que o farol recua muito para o lado)
    const hg = this.opts.headGlow, hp = hg ? [box.min.z + hg[2] * W, box.max.z - hg[2] * W].map(z => new THREE.Vector3(box.min.x + hg[0] * L, box.min.y + hg[1] * H, z)) : hz.map(z => new THREE.Vector3(hx, hy, z));
    G.glows.head = hp.map(p => { const s = spr(0xfff2d6, .9); s.position.copy(p); return s; });
    G.glows.headHalo = hp.map(p => { const s = spr(0xfff0d0, 1.5); s.position.copy(p); s.position.x += .05; return s; });
    G.glows.tail = tz.map(z => { const s = spr(0xff2a2a, .7); s.position.set(tx, ty, z); return s; });
    G.glows.headN = hz.map(z => new THREE.Vector3(1, 0, Math.sign(z) * 1.2).normalize());
    G.glows.tailN = tz.map(z => new THREE.Vector3(-1, 0, Math.sign(z) * 1.2).normalize());
    // rodas: sombra de contacto + aviso de pressão
    const tyreTex = radialTex([[0, 'rgba(0,0,0,.9)'], [.45, 'rgba(0,0,0,.45)'], [1, 'rgba(0,0,0,0)']]);
    const quad = [[0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]], v = new THREE.Vector3();
    (mats['Tyre'] || []).forEach(o => {
      const pos = o.geometry.attributes.position;
      for (let i = 0; i < pos.count; i += 2) {
        v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
        if (v.y > .12) continue; const q = (v.x > 0 ? 1 : 0) + (v.z > 0 ? 2 : 0); quad[q][0] += v.x; quad[q][1] += v.z; quad[q][2]++;
      }
    });
    // q: 0 = trás-esq (rl), 1 = frente-esq (fl), 2 = trás-dir (rr), 3 = frente-dir (fr)
    const names = ['rl', 'fl', 'rr', 'fr'];
    G.wheels = {};
    G.contacts = quad.map((q, i) => {
      if (q[2] <= 10) return null;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: tyreTex, transparent: true, depthWrite: false, opacity: .6 }));
      m.rotation.x = -Math.PI / 2; m.scale.set(.62, .36, 1); m.position.set(q[0] / q[2], .003, q[1] / q[2]); m.renderOrder = 3; scene.add(m);
      G.wheels[names[i]] = { pos: m.position.clone() };
      return m;
    }).filter(Boolean);
    // luz verde no chão, debaixo do carro, enquanto carrega
    // halo com a forma do carro (retângulo arredondado desfocado)
    const gc = document.createElement('canvas'); gc.width = 512; gc.height = 256; const gx = gc.getContext('2d');
    const rr = (x, y, w, h, r) => { gx.beginPath(); gx.moveTo(x + r, y); gx.arcTo(x + w, y, x + w, y + h, r); gx.arcTo(x + w, y + h, x, y + h, r); gx.arcTo(x, y + h, x, y, r); gx.arcTo(x, y, x + w, y, r); gx.closePath(); gx.fill(); };
    // contorno do carro no chão: um brilho largo e fraco + um brilho apertado e forte junto às saias
    const cw = 512 / 1.5, ch = 256 / 2.1, cx0 = (512 - cw) / 2, cy0 = (256 - ch) / 2;
    gx.fillStyle = '#fff';
    gx.globalAlpha = .35; gx.filter = 'blur(26px)'; rr(cx0, cy0, cw, ch, 40);
    gx.globalAlpha = 1; gx.filter = 'blur(9px)'; rr(cx0 + 6, cy0 + 4, cw - 12, ch - 8, 34);
    const gt = new THREE.CanvasTexture(gc); gt.colorSpace = THREE.SRGBColorSpace;
    const ug = G.under = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: gt, color: 0x2bd673, transparent: true, opacity: 0, depthWrite: false, toneMapped: false, premultipliedAlpha: true,
      // soma luz (cor e opacidade) ao que está por baixo: parece luz no chão, não tinta verde
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor }));
    ug.rotation.x = -Math.PI / 2; ug.position.set((box.min.x + box.max.x) / 2, .005, (box.min.z + box.max.z) / 2); ug.scale.set(L * 1.5, W * 2.1, 1); ug.renderOrder = 4; scene.add(ug);
    G.cabin = new THREE.PointLight(0x2f8ff0, 0, 2.2, 2); G.cabin.position.set((box.min.x + box.max.x) / 2 - .1, box.min.y + .75 * H, 0); scene.add(G.cabin);
    G.beam = new THREE.SpotLight(0xfff4dc, 0, 9, .5, .6, 1.2); G.beam.position.set(hx - .2, hy, 0); G.beam.target.position.set(hx + 4, 0, 0); scene.add(G.beam, G.beam.target);
    G.ring = new THREE.Mesh(new THREE.RingGeometry(.9, 1, 64), new THREE.MeshBasicMaterial({ color: 0x5a86ff, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
    G.ring.rotation.x = -Math.PI / 2; G.ring.position.set(box.max.x - .35, .01, 0); scene.add(G.ring);   // centro por baixo da frente (para-choques)
    this._sentryFloor(box);
    this._floorTextInit(box);
    // porta de carga aberta: pequeno ponto laranja a piscar por cima dela (no modelo a porta não é uma peça à parte)
    const pd = G.portDot = new THREE.Sprite(new THREE.SpriteMaterial({ map: radialTex([[0, 'rgba(255,255,255,1)'], [.35, 'rgba(255,255,255,.9)'], [.6, 'rgba(255,255,255,.3)'], [1, 'rgba(255,255,255,0)']]), color: 0xff8a00, transparent: true, opacity: 0, depthWrite: false, depthTest: false, toneMapped: false }));
    // posição a partir do próprio modelo: a ponta de fora do farolim traseiro esquerdo (o ponto mais à esquerda dele)
    let tip = null; (mats['TailLight'] || []).forEach(o => { const p = o.geometry.attributes.position, w = new THREE.Vector3(); for (let i = 0; i < p.count; i++) { w.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld); if (!tip || w.z < tip.z) tip = w.clone(); } });
    if (tip && !(this.opts.anchors || {}).port) G.anchors.port.p.copy(tip).add(new THREE.Vector3(-.015, 0, .012));
    pd.scale.setScalar(.08); pd.position.copy(G.anchors.port.p); pd.renderOrder = 7; scene.add(pd);
    // bagageira aberta: o mesmo ponto laranja, no sítio da etiqueta
    const td = G.trunkDot = pd.clone(); td.material = pd.material.clone(); td.position.copy(G.anchors.trunk.p); scene.add(td);   // desenhado por cima do farolim (sem teste de profundidade)
    this._applyPaint(); this._applyTheme();
    if (G.wcRoot) this._wcPlace();
    if (G.scRoot) this._scPlace();
    this.renderer.shadowMap.needsUpdate = true;
    G.ready = true; G.intro = performance.now();
    this.opts.onReady && this.opts.onReady();
  }

  // Puxadores: no modelo estão na mesma peça que os frisos das janelas e são finíssimos.
  // Copiamos só os triângulos dos puxadores, aumentamo-los um pouco e damos-lhes um acabamento
  // que contrasta com qualquer cor (cinzento-grafite acetinado).
  _handles(box, mats) {
    const src = mats[this.opts.trimName === undefined ? 'Geodoorl2sub11Mtl' : this.opts.trimName]; if (!src || !src.length) return;
    const L = box.max.x - box.min.x, W = box.max.z - box.min.z, H = box.max.y - box.min.y;
    const groups = {}, a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    for (const o of src) {
      const g = o.geometry, pos = g.attributes.position, idx = g.index; if (!idx) continue;
      for (let i = 0; i < idx.count; i += 3) {
        a.fromBufferAttribute(pos, idx.getX(i)).applyMatrix4(o.matrixWorld);
        b.fromBufferAttribute(pos, idx.getX(i + 1)).applyMatrix4(o.matrixWorld);
        c.fromBufferAttribute(pos, idx.getX(i + 2)).applyMatrix4(o.matrixWorld);
        const fx = ((a.x + b.x + c.x) / 3 - box.min.x) / L, fy = ((a.y + b.y + c.y) / 3 - box.min.y) / H, fz = ((a.z + b.z + c.z) / 3 - box.min.z) / W;
        // só a zona dos puxadores (medida no modelo): porta da frente x≈.46–.53, de trás x≈.25–.31
        if (fy < .56 || fy > .632 || (fz > .14 && fz < .86)) continue;
        const front = fx > .455 && fx < .535, rear = fx > .245 && fx < .315 && fy < .617; if (!front && !rear) continue;  // acima de .617 na porta de trás é friso, não puxador
        const key = (fz < .5 ? 'L' : 'R') + (rear ? 'r' : 'f');
        (groups[key] ||= []).push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
      }
    }
    const mat = this.handleMat = new THREE.MeshPhysicalMaterial({ color: 0x4a4e55, metalness: .85, roughness: .32, clearcoat: .6 });
    for (const [key, raw] of Object.entries(groups)) {
      if (raw.length < 27) continue;
      // fica só o puxador: tira triângulos soltos longe do centro do grupo (ex.: um bocado do friso junto ao vidro de trás)
      const cxs = [], cys = [];
      for (let i = 0; i < raw.length; i += 9) { cxs.push((raw[i] + raw[i + 3] + raw[i + 6]) / 3); cys.push((raw[i + 1] + raw[i + 4] + raw[i + 7]) / 3); }
      const med = a => { const b = [...a].sort((p, q) => p - q); return b[b.length >> 1]; }, mx = med(cxs), my = med(cys);
      const arr = [];
      for (let t = 0; t < cxs.length; t++) if (Math.abs(cxs[t] - mx) < .15 && Math.abs(cys[t] - my) < .03) arr.push(...raw.slice(t * 9, t * 9 + 9));
      if (arr.length < 27) continue;
      let cx = 0, cy = 0, cz = 0; const n = arr.length / 3;
      for (let i = 0; i < arr.length; i += 3) { cx += arr[i]; cy += arr[i + 1]; cz += arr[i + 2]; }
      cx /= n; cy /= n; cz /= n; const side = key[0] === 'L' ? -1 : 1;
      for (let i = 0; i < arr.length; i += 3) {
        arr[i] = cx + (arr[i] - cx) * 1.18; arr[i + 1] = cy + (arr[i + 1] - cy) * 1.35; arr[i + 2] = cz + (arr[i + 2] - cz) * 1.18 + side * .004;
      }
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3)); geo.computeVertexNormals();
      const m = new THREE.Mesh(geo, mat); m.castShadow = false; this.scene.add(m);
    }
  }

  // Debaixo do capô há peças escuras (friso/borracha) quase encostadas à chapa que espreitam por ela
  // e fazem os riscos em "XX". De fora nunca se veem: retiram-se os triângulos dessa zona.
  _hideUnderHood(box, mats) {
    const L = box.max.x - box.min.x, H = box.max.y - box.min.y, W = box.max.z - box.min.z, v = new THREE.Vector3();
    (mats[this.opts.trimName || 'Geodoorl2sub11Mtl'] || []).forEach(o => {
      const g = o.geometry, p = g.attributes.position, idx = g.index; if (!idx) return;
      const inHood = i => { v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld); const fx = (v.x - box.min.x) / L, fy = (v.y - box.min.y) / H, fz = (v.z - box.min.z) / W; return fx > .68 && fy > .5 && fy < .75 && fz > .2 && fz < .8; };
      const keep = []; for (let i = 0; i < idx.count; i += 3) { const a = idx.getX(i), b = idx.getX(i + 1), c = idx.getX(i + 2); if (inHood(a) && inHood(b) && inHood(c)) continue; keep.push(a, b, c); }
      if (keep.length !== idx.count) { o.geometry = g.clone(); o.geometry.setIndex(keep); }
    });
  }

  // Aquecimento: cada banco (fl/fr/rl/rr) e o volante passam a peças à parte, com material próprio, para poderem
  // brilhar sozinhos. Bancos: material "Seats" (ou opts.seatName); volante: ilhas de opts.steer.mat dentro de opts.steer.box.
  _heatParts(box, mats) {
    const G = this.G, L = box.max.x - box.min.x, H = box.max.y - box.min.y, W = box.max.z - box.min.z, v = new THREE.Vector3();
    G.heat = { seats: { fl: [], fr: [], rl: [], rr: [] }, steer: [] };
    // ilhas de malha (vértices ligados) com frações por vértice e caixa de cada ilha
    const islands = o => {
      const g = o.geometry, pos = g.attributes.position, idx = g.index, n = pos.count;
      const par = new Int32Array(n); for (let i = 0; i < n; i++) par[i] = i;
      const find = i => { while (par[i] !== i) { par[i] = par[par[i]]; i = par[i]; } return i; };
      const join = (a, b) => { a = find(a); b = find(b); if (a !== b) par[a] = b; };
      const seen = new Map(), F = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        const k = pos.getX(i).toFixed(4) + ',' + pos.getY(i).toFixed(4) + ',' + pos.getZ(i).toFixed(4), j = seen.get(k); if (j === undefined) seen.set(k, i); else join(i, j);
        v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld); F[i * 3] = (v.x - box.min.x) / L; F[i * 3 + 1] = (v.y - box.min.y) / H; F[i * 3 + 2] = (v.z - box.min.z) / W;
      }
      for (let i = 0; i < idx.count; i += 3) { join(idx.getX(i), idx.getX(i + 1)); join(idx.getX(i), idx.getX(i + 2)); }
      const comp = new Map();
      for (let i = 0; i < n; i++) { const r = find(i); let c = comp.get(r); if (!c) comp.set(r, c = { lo: [9, 9, 9], hi: [-9, -9, -9], t: 0 }); for (let j = 0; j < 3; j++) { c.lo[j] = Math.min(c.lo[j], F[i * 3 + j]); c.hi[j] = Math.max(c.hi[j], F[i * 3 + j]); } }
      for (let i = 0; i < idx.count; i += 3) comp.get(find(idx.getX(i))).t++;
      return { find, F, comp };
    };
    // tira os triângulos escolhidos de uma peça e cria uma peça nova por chave (mesmos vértices, material copiado)
    const split = (o, pick) => {
      const g = o.geometry, idx = g.index, out = {}, keep = [];
      for (let i = 0; i < idx.count; i += 3) { const a = idx.getX(i), b = idx.getX(i + 1), c = idx.getX(i + 2), k = pick(a, b, c); if (k) (out[k] ||= []).push(a, b, c); else keep.push(a, b, c); }
      const res = {}; if (!Object.keys(out).length) return res;
      const ng0 = o.geometry = g.clone(); ng0.setIndex(keep);
      for (const [k, arr] of Object.entries(out)) {
        const ng = new THREE.BufferGeometry(); for (const [name, at] of Object.entries(ng0.attributes)) ng.setAttribute(name, at); ng.setIndex(arr);
        const m = new THREE.Mesh(ng, o.material.clone()); m.position.copy(o.position); m.quaternion.copy(o.quaternion); m.scale.copy(o.scale);
        m.castShadow = o.castShadow; m.receiveShadow = o.receiveShadow; o.parent.add(m); m.updateMatrixWorld(true); res[k] = m;
      }
      return res;
    };
    // bancos: frente/trás pela ilha (cada banco é um conjunto de ilhas), esquerda/direita por triângulo; o lugar do meio atrás não tem aquecimento próprio
    const seatName = mats['Seats'] ? 'Seats' : (this.opts.seatName || 'Ln7Mtl'), cut = this.opts.seatSplit || .37;
    for (const o of [...(mats[seatName] || [])]) {
      if (!o.geometry.index) continue;
      const { find, F, comp } = islands(o);
      const parts = split(o, (a, b, c) => {
        const cx = (F[a * 3] + F[b * 3] + F[c * 3]) / 3, cy = (F[a * 3 + 1] + F[b * 3 + 1] + F[c * 3 + 1]) / 3, cz = (F[a * 3 + 2] + F[b * 3 + 2] + F[c * 3 + 2]) / 3;
        if (cx < (this.opts.seatMin || .14) || cx > .84 || cy < .2) return null;   // fora do habitáculo (no Model 3 2024+ o mesmo material tem partes dos faróis)
        const ib = comp.get(find(a)), front = (ib.lo[0] + ib.hi[0]) / 2 > cut, m = front ? .04 : .08;
        const sz = this.opts.seatWhole ? (ib.lo[2] + ib.hi[2]) / 2 : cz;   // seatWhole: cada banco é uma peça só (sem isto, a borda do lugar do meio atrás acendia aos dentes)
        return sz < .5 - m ? (front ? 'fl' : 'rl') : sz > .5 + m ? (front ? 'fr' : 'rr') : null;
      });
      for (const [k, m] of Object.entries(parts)) {
        if (seatName === 'Seats') m.userData.seatMat = m.material;   // o interior branco/preto muda a cor neste material
        G.heat.seats[k].push(m); mats[seatName].push(m);
      }
    }
    // volante
    const st = Object.assign({ mat: 'Georimblurlfsub01Mtl', box: [.55, .7, .45, .72, .22, .45], min: 50 }, this.opts.steer);
    for (const o of [...(mats[st.mat] || [])]) {
      if (!o.geometry.index) continue;
      const { find, comp } = islands(o), bx = st.box;
      const ok = new Set(); for (const [r, c] of comp) { const x = (c.lo[0] + c.hi[0]) / 2, y = (c.lo[1] + c.hi[1]) / 2, z = (c.lo[2] + c.hi[2]) / 2; if (c.t >= st.min && x > bx[0] && x < bx[1] && y > bx[2] && y < bx[3] && z > bx[4] && z < bx[5]) ok.add(r); }
      const parts = split(o, a => ok.has(find(a)) ? 'steer' : null);
      if (parts.steer) G.heat.steer.push(parts.steer);
    }
  }

  // No modelo a face de fora das jantes sai ~3 cm para lá do pneu (parece um tampão solto).
  // Empurra as jantes de cada roda para dentro até ficarem ao nível da parede do pneu.
  _seatRims(mats) {
    const rims = Object.keys(mats).filter(n => /rim/i.test(n)).flatMap(n => mats[n]), tyres = mats['Tyre'] || [];
    if (!rims.length || !tyres.length) return;
    const v = new THREE.Vector3(), q = (x, z) => (x > 0 ? 'f' : 'r') + (z > 0 ? 'R' : 'L');
    const outer = (list) => { const o = {}; list.forEach(m => { const p = m.geometry.attributes.position; for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld); if (!near(v.x, v.y, v.z)) continue; const k = q(v.x, v.z); o[k] = Math.max(o[k] || 0, Math.abs(v.z)); } }); return o; };
    // centro de cada roda (a partir dos pneus) para só mexer no que está mesmo à volta da roda
    const ctr = {}; tyres.forEach(m => { const p = m.geometry.attributes.position; for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld); const k = q(v.x, v.z), c = ctr[k] ||= { x: 0, y: 0, n: 0 }; c.x += v.x; c.y += v.y; c.n++; } });
    for (const c of Object.values(ctr)) { c.x /= c.n; c.y /= c.n; }
    const near = (x, y, z) => { const c = ctr[q(x, z)]; return c && Math.hypot(x - c.x, y - c.y) < .42; };
    const tyreOut = outer(tyres), rimOut = outer(rims);
    rims.forEach(m => {
      // a mesma geometria (e o mesmo buffer comprimido) pode servir várias rodas: cada roda fica com a sua cópia das posições
      const g = m.geometry = m.geometry.clone(), src = g.attributes.position, arr = new Float32Array(src.count * 3);
      for (let i = 0; i < src.count; i++) { arr[i * 3] = src.getX(i); arr[i * 3 + 1] = src.getY(i); arr[i * 3 + 2] = src.getZ(i); }
      g.setAttribute('position', new THREE.BufferAttribute(arr, 3));
      const p = g.attributes.position, inv = new THREE.Matrix4().copy(m.matrixWorld).invert();
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld);
        if (!near(v.x, v.y, v.z)) continue;   // o espelho e outras peças escuras usam o mesmo material
        const k = q(v.x, v.z), d = (rimOut[k] || 0) - (tyreOut[k] || 0) + .004;
        if (d <= 0) continue;
        v.z -= Math.sign(v.z) * d; v.applyMatrix4(inv); p.setXYZ(i, v.x, v.y, v.z);
      }
      p.needsUpdate = true; g.computeBoundingSphere(); g.computeBoundingBox();
    });
  }

  // Zonas da carroçaria (a carroçaria é uma peça só no modelo): marca cada vértice com a zona a que pertence
  // 1 frunk · 2 bagageira · 3 porta frente-esq · 4 porta trás-esq · 5 porta frente-dir · 6 porta trás-dir · 7–10 rodas fl/fr/rl/rr
  // (frente = +X, esquerda = −Z; limites medidos no modelo do Model 3)
  _regions(box, mats) {
    this._regionOn = { value: new Array(11).fill(0) }; this._regionPulse = { value: 0 };
    const L = box.max.x - box.min.x, W = box.max.z - box.min.z, H = box.max.y - box.min.y, v = new THREE.Vector3();
    const R = Object.assign({ door: [.23, .452, .70], frunkX: .72, trunkX: .17, doorMin: 500, hoodY: .4 }, this.opts.regions ? {} : { front: .81, rear: .2 }, this.opts.regions);
    if (R.front === undefined) {   // eixos a partir dos próprios pneus (média das rodas da frente e de trás)
      const ax = [[0, 0], [0, 0]];
      (mats['Tyre'] || []).forEach(o => { const p = o.geometry.attributes.position; for (let i = 0; i < p.count; i += 3) { v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld); const fx = (v.x - box.min.x) / L, k = fx > .5 ? 0 : 1; ax[k][0] += fx; ax[k][1]++; } });
      R.front = ax[0][1] ? ax[0][0] / ax[0][1] : .81; R.rear = ax[1][1] ? ax[1][0] / ax[1][1] : .2;
    }
    const wheelRegion = (fx, fy, fz) => fy > .5 ? 0 : Math.abs(fx - R.front) < .09 ? (fz < .5 ? 7 : 8) : Math.abs(fx - R.rear) < .09 ? (fz < .5 ? 9 : 10) : 0;
    const tag = (list, fn) => (list || []).forEach(o => {
      const pos = o.geometry.attributes.position, a = new Float32Array(pos.count);
      for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld); a[i] = fn((v.x - box.min.x) / L, (v.y - box.min.y) / H, (v.z - box.min.z) / W); }
      o.geometry.setAttribute('aRegion', new THREE.BufferAttribute(a, 1));
      this._patchRegion(o.material);
    });
    // carroçaria: as portas e o capô são "ilhas" de malha separadas; junta os vértices ligados
    // e classifica cada ilha inteira (fica com contornos limpos, sem dentes)
    (mats[this.opts.paintName || 'Paint'] || []).forEach(o => {
      const g = o.geometry, pos = g.attributes.position, idx = g.index, n = pos.count;
      if (/^HoodPatch/.test(o.name)) {   // remendo do capô (models/tools/hood-patch.mjs): é capô inteiro
        g.setAttribute('aRegion', new THREE.BufferAttribute(new Float32Array(n).fill(1), 1)); g.setAttribute('aTrunk', new THREE.BufferAttribute(new Float32Array(n), 1));
        this._patchRegion(o.material); return;
      }
      const par = new Int32Array(n); for (let i = 0; i < n; i++) par[i] = i;
      const find = i => { while (par[i] !== i) { par[i] = par[par[i]]; i = par[i]; } return i; };
      const join = (x, y) => { x = find(x); y = find(y); if (x !== y) par[x] = y; };
      const seen = new Map();
      for (let i = 0; i < n; i++) { const k = pos.getX(i).toFixed(4) + ',' + pos.getY(i).toFixed(4) + ',' + pos.getZ(i).toFixed(4); const j = seen.get(k); if (j === undefined) seen.set(k, i); else join(i, j); }
      if (idx) for (let i = 0; i < idx.count; i += 3) { join(idx.getX(i), idx.getX(i + 1)); join(idx.getX(i), idx.getX(i + 2)); }
      const F = new Float32Array(n * 3), comp = new Map();
      for (let i = 0; i < n; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
        const fx = (v.x - box.min.x) / L, fy = (v.y - box.min.y) / H, fz = (v.z - box.min.z) / W; F[i * 3] = fx; F[i * 3 + 1] = fy; F[i * 3 + 2] = fz;
        const r = find(i); let c = comp.get(r); if (!c) comp.set(r, c = { n: 0, x: 0, y: 0, z: 0, x0: 9, x1: -9 }); c.n++; c.x += fx; c.y += fy; c.z += fz; c.x0 = Math.min(c.x0, fx); c.x1 = Math.max(c.x1, fx);
      }
      const kind = new Map();
      // o capô é a maior ilha na zona da frente; as outras ilhas pequenas lá dentro são reforços por baixo dele
      let hood = null, hoodN = 0;
      for (const [r, c] of comp) { const cx = c.x / c.n, cy = c.y / c.n, cz = c.z / c.n; if (c.n < n * .4 && cx > R.frunkX && cy > R.hoodY && cz > .2 && cz < .8 && c.n > hoodN) { hood = r; hoodN = c.n; } }
      for (const [r, c] of comp) {
        const cx = c.x / c.n, cy = c.y / c.n, cz = c.z / c.n;
        if (c.n > n * .4) kind.set(r, 'body');
        else if (R.frunkBox && cx > R.frunkBox[0] && cx < R.frunkBox[1] && cy > R.frunkBox[2] && cy < R.frunkBox[3] && cz > R.frunkBox[4] && cz < R.frunkBox[5]) kind.set(r, 'frunk');   // frunkBox: modelos com o capô partido em pedaços soltos
        // dobradiças e fechos das portas (peças pequenas nos pilares): no modelo espreitam pelas frestas e parecem riscos pretos
        else if (c.n < 300 && cy < .62 && (Math.abs(cx - R.door[1]) < .025 || Math.abs(cx - R.door[2]) < .025)) kind.set(r, 'latch');
        // reforços por baixo do capô: espreitam pela chapa e parecem riscos/"XX"
        else if (r !== hood && c.n < 2000 && cx > R.frunkX && cy > .5 && cz > .2 && cz < .8) kind.set(r, 'latch');
        else if (r === hood || (c.n > 200 && cx > R.frunkX && cy > R.hoodY && cz > .2 && cz < .8)) kind.set(r, 'frunk');
        else if (c.n > R.doorMin && (cz < .2 || cz > .8) && cy > .3 && cy < .6 && cx > R.door[0] && cx < R.door[2]) {
          const side = cz < .5 ? 'L' : 'R';
          // uma porta inteira (fica com a cor toda) ou as duas portas coladas na mesma ilha (divide pelo pilar)
          kind.set(r, c.x0 < R.door[1] - .03 && c.x1 > R.door[1] + .03 ? 'door' + side : (cx > R.door[1] ? 'front' : 'rear') + side);
        }
        else if (R.doorTop && cy > R.doorTop[2] && (cz < .3 || cz > .7) && c.x0 > R.doorTop[0] && c.x1 < R.doorTop[1]) kind.set(r, 'rear' + (cz < .5 ? 'L' : 'R'));   // portas falcão: a faixa do tejadilho abre com a porta de trás
        else kind.set(r, '');
      }
      let sx = null;   // doorSplit 'mesh': as duas portas vêm coladas na mesma ilha, mas cada uma é uma peça própria na malha; divide pela peça e não por uma linha reta no pilar
      if (R.doorSplit === 'mesh' && idx) {
        const q = new Int32Array(n); for (let i = 0; i < n; i++) q[i] = i;
        const f2 = i => { while (q[i] !== i) { q[i] = q[q[i]]; i = q[i]; } return i; };
        for (let i = 0; i < idx.count; i += 3) { const a = f2(idx.getX(i)), b = f2(idx.getX(i + 1)), c = f2(idx.getX(i + 2)); if (a !== b) q[a] = b; const b2 = f2(b), c2 = f2(c); if (b2 !== c2) q[b2] = c2; }
        const acc = new Map(); for (let i = 0; i < n; i++) { const r = f2(i); const a = acc.get(r) || acc.set(r, [0, 0]).get(r); a[0] += F[i * 3]; a[1]++; }
        sx = new Float32Array(n); for (let i = 0; i < n; i++) { const a = acc.get(f2(i)); sx[i] = a[0] / a[1]; }
      }
      const out = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const fx = sx ? sx[i] : F[i * 3], k = kind.get(find(i));
        const vb = R.frunkVtxBox;   // pedaços do capô colados à carroçaria (modelos com a chapa partida): decide vértice a vértice
        if (vb && (k === 'body' || k === '') && F[i * 3] > vb[0] && F[i * 3] < vb[1] && F[i * 3 + 1] > vb[2] && F[i * 3 + 1] < vb[3] && F[i * 3 + 2] > vb[4] && F[i * 3 + 2] < vb[5]) { out[i] = 1; continue; }
        out[i] = k === 'frunk' ? 1 : k === 'frontL' ? 3 : k === 'rearL' ? 4 : k === 'frontR' ? 5 : k === 'rearR' ? 6 : k === 'doorL' ? (fx > R.door[1] ? 3 : 4) : k === 'doorR' ? (fx > R.door[1] ? 5 : 6) : 0;
      }
      g.setAttribute('aRegion', new THREE.BufferAttribute(out, 1));
      const tr = new Float32Array(n); for (let i = 0; i < n; i++) { const kk = kind.get(find(i)); tr[i] = kk === 'body' || kk === '' ? 1 : 0; }
      g.setAttribute('aTrunk', new THREE.BufferAttribute(tr, 1));
      if (idx) { const keep = []; for (let i = 0; i < idx.count; i += 3) { if (kind.get(find(idx.getX(i))) !== 'latch') keep.push(idx.getX(i), idx.getX(i + 1), idx.getX(i + 2)); } g.setIndex(keep); }
      this._patchRegion(o.material);
    });
    tag(mats['Tyre'], wheelRegion);
    Object.keys(mats).filter(n => /rim/i.test(n)).forEach(n => tag(mats[n], wheelRegion));
  }
  _patchRegion(m) {
    if (!m || m.userData.regionPatched) return; m.userData.regionPatched = true;
    const on = this._regionOn, pulse = this._regionPulse, box = this.G.box;
    const bmin = { value: box.min.clone() }, bsize = { value: box.getSize(new THREE.Vector3()) };
    m.onBeforeCompile = sh => {
      sh.uniforms.uRegionOn = on; sh.uniforms.uRegionPulse = pulse; sh.uniforms.uBoxMin = bmin; sh.uniforms.uBoxSize = bsize;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aRegion;\nattribute float aTrunk;\nuniform vec3 uBoxMin;\nuniform vec3 uBoxSize;\nflat varying float vRegion;\nvarying float vTrunk;\nvarying vec3 vF;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRegion = aRegion; vTrunk = aTrunk; vF = ((modelMatrix * vec4(transformed, 1.0)).xyz - uBoxMin) / uBoxSize;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uRegionOn[11];\nuniform float uRegionPulse;\nflat varying float vRegion;\nvarying float vTrunk;\nvarying vec3 vF;\n' + TRUNK_GLSL)
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n{ int rg = int(vRegion + .5); if ((rg > 0 && rg < 11 && uRegionOn[rg] > .5) || (uRegionOn[2] > .5 && vTrunk > .5 && gftTrunk(vF) > 0.0)) { gftHL = 1.0; totalEmissiveRadiance += vec3(1.0, .36, .0) * uRegionPulse * .5; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, .42, .02), uRegionPulse * .6); } }')
        // no fim, por cima dos reflexos: senão o brilho da pintura apaga o laranja e o contorno fica confuso
        .replace('#include <dithering_fragment>', '#include <dithering_fragment>\ngl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(1.0, .5, .08), gftHL * uRegionPulse * .55);')
        .replace('void main() {', 'void main() {\nfloat gftHL = 0.0;');
    };
    m.customProgramCacheKey = () => 'gft-region';
    m.needsUpdate = true;
  }

  // Interior: no modelo os bancos (Ln7Mtl) e os painéis das portas por dentro são peças à parte
  setInterior(name) { if (this.state.interior === name) return; this.state.interior = name; this._applyInterior(); }
  _applyInterior() {
    const G = this.G; if (!G.mats || !G.box) return;
    if (G.mats['Seats']) {   // modelos preparados com os bancos à parte: basta mudar a cor
      const white = this.state.interior !== 'black';
      G.mats['Seats'].forEach(o => { if (!o.userData.seatMat) o.material = o.userData.seatMat = o.material.clone(); o.material.color.set(white ? 0xd8d5ce : 0x1b1b1d); o.material.roughness = white ? .55 : .5; o.material.userData.heatBase = o.material.color.getHex(); o.material.userData.heatLit = true; });
      return;
    }
    const black = this.state.interior === 'black', box = G.box;
    const L = box.max.x - box.min.x, H = box.max.y - box.min.y, v = new THREE.Vector3();
    const set = (name, dark) => (G.mats[name] || []).forEach(o => {
      const g = o.geometry, pos = g.attributes.position;
      if (!o.userData.cabin) {            // marca, uma vez, que vértices ficam dentro do habitáculo
        const c = new Float32Array(pos.count);
        for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld); const fx = (v.x - box.min.x) / L, fy = (v.y - box.min.y) / H; c[i] = fx > .14 && fx < .84 && fy > .2 ? 1 : 0; }
        o.userData.cabin = c; o.material = o.material.clone();
      }
      const base = o.material.color, d = new THREE.Color(dark), col = new Float32Array(pos.count * 3), cab = o.userData.cabin;
      const k = [Math.min(1, d.r / Math.max(base.r, .001)), Math.min(1, d.g / Math.max(base.g, .001)), Math.min(1, d.b / Math.max(base.b, .001))];
      for (let i = 0; i < pos.count; i++) { const on = black && cab[i]; col[i * 3] = on ? k[0] : 1; col[i * 3 + 1] = on ? k[1] : 1; col[i * 3 + 2] = on ? k[2] : 1; }
      g.setAttribute('color', new THREE.BufferAttribute(col, 3)); o.material.vertexColors = true; o.material.needsUpdate = true;
    });
    set('Ln7Mtl', 0x1c1c1e);                 // bancos (a mesma peça tem partes dos faróis: essas não mudam)
    set('Geodoorl2intsub651Mtl', 0x26272a);  // painéis interiores das portas
    G.reflNeed = 3;
  }

  setPaint(p) { if (this.state.paint === p) return; this.state.paint = p; this._applyPaint(); }
  _applyPaint() {
    if (!this.paintMat) return; const p = this.state.paint;
    this.paintMat.color.set(p.hex); this.paintMat.metalness = p.m; this.paintMat.roughness = p.r;
    // pintura brilhante: verniz espesso e reflexos nítidos das faixas de luz do estúdio
    this.paintMat.envMapIntensity = p.light ? 1 : 1.25; this.paintMat.clearcoat = 1; this.paintMat.clearcoatRoughness = .04; this.paintMat.needsUpdate = true;
    this.G.reflNeed = 3;
  }
  setTheme(dark) { if (this.state.dark === dark && this._themed) return; this._themed = !!this.G.ground && !!this.G.box; this.state.dark = dark; this._applyTheme(); }
  _applyTheme() {
    this._floorTextDraw();
    const G = this.G, d = this.state.dark; if (!G.ground) return;
    this._applyPaint();
    G.ground.material.opacity = d ? .5 : .22; G.blob.material.opacity = d ? 1 : .7;
    this.hemi.intensity = d ? .35 : .7; this.sun.intensity = d ? 1.2 : 1.7;
    this.renderer.toneMappingExposure = d ? .9 : 1.0;
    G.refl.material.uniforms.uStrength.value = d ? .6 : .38;
    (G.contacts || []).forEach(c => c.material.opacity = d ? .85 : .55);
    this.renderer.shadowMap.needsUpdate = true; G.reflNeed = 3;
  }
  // Sentinela (à K.I.T.T.): luz vermelha por baixo do carro, no eixo da frente, a varrer entre as rodas da frente
  _sentryFloor(box) {
    const G = this.G, fl = G.wheels && G.wheels.fl, fr = G.wheels && G.wheels.fr; if (!fl || !fr) return;
    const ax = (fl.pos.x + fr.pos.x) / 2, inner = Math.abs(fl.pos.z - fr.pos.z) - .34;   // entre as faces de dentro dos pneus
    const cx = Math.min(ax + .55, box.max.x - .5), cz = (fl.pos.z + fr.pos.z) / 2;
    const geo = new THREE.PlaneGeometry(2.0, inner);
    // A luz é um ponto por baixo do carro (a ~30 cm do chão); o chão recebe-a como uma lâmpada real:
    // muito forte por baixo e a cair suavemente para fora (lei do inverso do quadrado + ângulo).
    const mat = new THREE.ShaderMaterial({
      uniforms: { uLight: { value: new THREE.Vector2(cx, cz) }, uDir: { value: 1 }, uOn: { value: 0 }, uDark: { value: 1 }, uH: { value: .3 } },
      transparent: true, depthWrite: false, toneMapped: false,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      // (os includes logdepthbuf só contam se se voltar a ligar o logarithmicDepthBuffer)
      vertexShader: '#include <common>\n#include <logdepthbuf_pars_vertex>\nvarying vec2 vUv; varying vec2 vW; void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xz; gl_Position = projectionMatrix * viewMatrix * w;\n#include <logdepthbuf_vertex>\n}',
      fragmentShader: `#include <logdepthbuf_pars_fragment>
        uniform vec2 uLight; uniform float uDir; uniform float uOn; uniform float uDark; uniform float uH; varying vec2 vUv; varying vec2 vW;
        float lit(vec2 c) {
          vec2 d = (vW - c) * vec2(1.6, 1.0);          // oval: mais larga na direção das rodas
          float h2 = uH * uH; return pow(h2 / (dot(d, d) + h2), 1.5);
        }
        void main(){
          #include <logdepthbuf_fragment>
          float a = lit(uLight);
          for (int i = 1; i <= 6; i++) a = max(a, lit(uLight - vec2(0., uDir * float(i) * .07)) * pow(.62, float(i)));   // rasto
          float edge = smoothstep(0., .12, vUv.y) * smoothstep(1., .88, vUv.y) * smoothstep(0., .15, vUv.x) * smoothstep(1., .85, vUv.x);
          a = clamp(a * 1.6, 0., 1.) * edge * uOn;
          vec3 c = vec3(1., .07, .02);
          gl_FragColor = uDark > .5 ? vec4(c * a * 1.2, 0.) : vec4(c * a * .75, a * .7);
        }`,
    });
    const m = G.sentry = new THREE.Mesh(geo, mat); m.rotation.x = -Math.PI / 2; m.position.set(cx, .006, cz); m.renderOrder = 5; this.scene.add(m);
    G.sentryZ = [cz - inner / 2 + .28, cz + inner / 2 - .28];
    G.sentryAxleX = ax;
    // o verde do carregamento apaga-se à volta do eixo da frente quando o sentinela está ligado
    const um = G.under.material, mask = this._underMask = { value: 0 }, mx = { value: cx };
    um.onBeforeCompile = sh => {
      sh.uniforms.uMask = mask; sh.uniforms.uMaskX = mx;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vWX;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWX = (modelMatrix * vec4(transformed, 1.0)).x;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uMask; uniform float uMaskX; varying float vWX;')
        .replace('#include <premultiplied_alpha_fragment>', '#include <premultiplied_alpha_fragment>\ngl_FragColor *= mix(1.0, smoothstep(.75, 1.15, abs(vWX - uMaskX)), uMask);');
    };
    um.customProgramCacheKey = () => 'gft-under-mask'; um.needsUpdate = true;
  }

  setCarState(s) { Object.assign(this.state, s); }

  // ---------- Wall Connector num pedestal (desenhado de raiz: models/tools/wallconnector.py) ----------
  // Fica ao lado da traseira esquerda, virado para a câmara. Com o cabo ligado, a pega entra a direito na porta de carga
  // (o triângulo escuro do farolim no lado do carro) e o cabo cai ao chão; sem cabo, a pega fica no encaixe e o cabo enrolado.
  // s = { show, connected, led: 'standby' | 'charge' | 'blue' | 'error' }
  setWallConnector(s) {
    const o = this.state.wc || {}; this.state.wc = s;
    if (s.show && !this.G.wcReq) this._loadWC();
    if (o.show !== s.show || o.connected !== s.connected) this._wcApply();
  }
  _loadWC() {
    const G = this.G; G.wcReq = true;
    const loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder);
    const ok = g => { G.wcRoot = g.scene; this._wcPlace(); }, bad = e => console.error('Garage for Tesla: wall connector', e);
    const b64 = typeof window !== 'undefined' && window.GFT_WC_GLB_B64;   // mockup publicado: o .glb vai embutido (o alojamento não serve .glb)
    if (b64) loader.parse(Uint8Array.from(atob(b64), c => c.charCodeAt(0)).buffer, '', ok, bad);
    else if (this.opts.wcUrl) loader.load(this.opts.wcUrl, ok, undefined, bad);
  }
  // porta de carga para a pega: faces do farolim viradas para o lado esquerdo, na metade de cima e à frente da esquina
  _wcPortSpot() {
    const G = this.G, box = G.box, L = box.max.x - box.min.x, H = box.max.y - box.min.y, W = box.max.z - box.min.z;
    const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), n = new THREE.Vector3(), c = new THREE.Vector3();
    const acc = new THREE.Vector3(), nacc = new THREE.Vector3(); let area = 0;
    // opts.wcPortMat: modelos em que a parte lateral do farolim é outra peça (Model Y 2025+: a lente "GlassLamp"); aí conta a peça toda
    const pm = this.opts.wcPortMat || 'TailLight', fxMin = this.opts.wcPortMat ? 0 : .075;
    (G.mats[pm] || []).forEach(o => {
      const p = o.geometry.attributes.position, idx = o.geometry.index, cnt = idx ? idx.count : p.count, at = i => idx ? idx.getX(i) : i;
      for (let i = 0; i + 2 < cnt; i += 3) {
        A.fromBufferAttribute(p, at(i)).applyMatrix4(o.matrixWorld); B.fromBufferAttribute(p, at(i + 1)).applyMatrix4(o.matrixWorld); C.fromBufferAttribute(p, at(i + 2)).applyMatrix4(o.matrixWorld);
        n.subVectors(B, A).cross(C.clone().sub(A)); const ar = n.length() / 2; if (!ar) continue; n.normalize();
        c.copy(A).add(B).add(C).divideScalar(3);
        const fx = (c.x - box.min.x) / L, fy = (c.y - box.min.y) / H, fz = (c.z - box.min.z) / W;
        if (fz < .5 && fx < .2 && fx > fxMin && fy > .5 && n.z < -.85) { acc.addScaledVector(c, ar); nacc.addScaledVector(n, ar); area += ar; }
      }
    });
    if (!area) return { p: G.anchors.port.p.clone(), n: G.anchors.port.n.clone().setY(0).normalize() };
    const nn = nacc.setY(0).normalize(), p = acc.divideScalar(area);
    // acerto por modelo (opts.wcPort = [para a frente, para cima] em metros, visto pelo Diogo): anda ao longo da superfície
    // (na horizontal, perpendicular à normal, para o lado da frente do carro) e na vertical
    const off = this.opts.wcPort;
    if (off) {
      const fwd = new THREE.Vector3(-nn.z, 0, nn.x); if (fwd.x < 0) fwd.negate();
      p.addScaledVector(fwd, off[0]); p.y += off[1];
    }
    return { p: p.addScaledVector(nn, .002), n: nn };
  }
  _wcPlace() {
    const G = this.G, R = G.wcRoot; if (!R || !G.box || G.wc) return;
    const box = G.box, nd = k => R.getObjectByName(k);
    const wc = nd('wallConnector'), handle = nd('handle'), coil = nd('coil'), led = nd('led'), body = nd('handleBody'), face = nd('wcFace');
    if (!wc || !handle || !coil || !led || !body || !face) { console.error('Garage for Tesla: wall connector model incomplete'); return; }
    R.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    // ao lado da traseira esquerda (a 42 cm do carro), virado para a frente e 28° para o carro: a câmara do cartão vê-lhe a frente
    R.position.set(box.min.x + .12, 0, box.min.z - .42); R.rotation.y = Math.atan2(.88, .47);
    this.scene.add(R); R.updateMatrixWorld(true);
    const lbox = o => { const g = o.geometry; if (!g.boundingBox) g.computeBoundingBox(); return g.boundingBox.clone().applyMatrix4(o.matrix); };
    // barra de luz: 7 segmentos (como na Casa 3D); o 0 é o de cima
    const lb = lbox(led), lx = (lb.min.x + lb.max.x) / 2, len = lb.max.y - lb.min.y, leds = [];
    for (let i = 0; i < 7; i++) {
      const s = new THREE.Mesh(new THREE.BoxGeometry(.0045, len / 7 * .82, .002), new THREE.MeshBasicMaterial({ color: 0x2a2f33, toneMapped: false }));
      s.position.set(lx, lb.max.y - (i + .5) * len / 7, lb.max.z + .0004); wc.add(s); leds.push(s);
    }
    led.visible = false;
    const fb = lbox(face), hb = lbox(body);
    G.wc = { R, wc, handle, coil, leds, hit: new THREE.Box3().setFromObject(R).expandByScalar(.06), cin: new THREE.Vector3(0, fb.min.y + .004, .05), cout: new THREE.Vector3(0, hb.min.y, 0),
      home: { parent: handle.parent, p: handle.position.clone(), q: handle.quaternion.clone(), s: handle.scale.clone() }, port: G.portSpot ||= this._wcPortSpot(), mat: coil.material };
    this._wcApply();
  }
  _tappable() { return !!(this.opts.onCharger && this.opts.chargerTap && this.opts.chargerTap()); }
  // o ponto do ecrã calha no Wall Connector? (caixa à volta dele, com folga para o dedo); exact: confirma que o carro não está à frente
  _hitCharger(cx, cy, exact) {
    const G = this.G, W = G.wc; if (!W || !W.R.visible) return false;
    const r = this.canvas.getBoundingClientRect(), ray = this._ray ||= new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2((cx - r.left) / r.width * 2 - 1, 1 - (cy - r.top) / r.height * 2), this.camera);
    const p = ray.ray.intersectBox(W.hit, new THREE.Vector3()); if (!p) return false;
    if (!exact) return true;
    const car = ray.intersectObject(G.car, true)[0];
    return !car || car.distance > p.distanceTo(ray.ray.origin);
  }
  _wcApply() {
    const G = this.G, W = G.wc, s = this.state.wc || {}; if (!W) return;
    W.R.visible = !!s.show;
    const con = !!(s.show && s.connected), h = W.handle;
    if (W.tube) { this.scene.remove(W.tube); W.tube.geometry.dispose(); W.tube = null; }
    if (con) {
      // pega a direito na porta (6° para baixo), com a cabeça da ficha (5 cm) dentro da porta
      const d = W.port.n.clone().add(new THREE.Vector3(0, -.06, 0)).normalize();
      this.scene.attach(h); h.scale.copy(W.home.s);
      h.position.copy(W.port.p).addScaledVector(d, -.05); h.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().negate());
      h.updateMatrixWorld(true); W.R.updateMatrixWorld(true);
      const cin = W.wc.localToWorld(W.cin.clone()), cout = h.localToWorld(W.cout.clone()), FY = .0115;
      const toC = cout.clone().sub(cin).setY(0).normalize(), side = new THREE.Vector3(-toC.z, 0, toC.x), nH = W.port.n;
      const mid = cin.clone().add(cout).multiplyScalar(.5), V = (x, y, z) => new THREE.Vector3(x, y, z);
      const pts = [cin, cin.clone().add(V(0, -.22, 0)), V(cin.x, .18, cin.z).addScaledVector(toC, .05), V(cin.x, FY, cin.z).addScaledVector(toC, .22),
        V(mid.x, FY, mid.z).addScaledVector(side, .12), V(cout.x, FY, cout.z).addScaledVector(nH, .30).addScaledVector(side, -.05),
        V(cout.x, .25, cout.z).addScaledVector(nH, .17), cout.clone().addScaledVector(d, .12).add(V(0, -.10, 0)), cout.clone().addScaledVector(d, .06), cout];
      const tube = W.tube = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, false, 'centripetal'), 220, .0105, 8, false), W.mat);
      tube.castShadow = true; tube.receiveShadow = true; this.scene.add(tube);
    } else if (h.parent !== W.home.parent) {
      W.home.parent.add(h); h.position.copy(W.home.p); h.quaternion.copy(W.home.q); h.scale.copy(W.home.s);
    }
    W.coil.visible = !con;
    this.renderer.shadowMap.needsUpdate = true; G.reflNeed = 3;
  }
  // ---------- Supercharger V4 (desenhado de raiz: models/tools/supercharger.py) ----------
  // Só nas cargas rápidas, no mesmo sítio do Wall Connector (Diogo, 27/11/2026). O cabo (3 m) sai no topo do lado do posto
  // virado para o carro e vai à porta de carga; a pega entra a direito, como no Wall Connector. s = { show }
  setSupercharger(s) {
    const o = this.state.sc || {}; this.state.sc = s;
    if (s.show && !this.G.scReq) this._loadSC();
    if (o.show !== s.show) this._scApply();
  }
  _loadSC() {
    const G = this.G; G.scReq = true;
    const loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder);
    const ok = g => { G.scRoot = g.scene; this._scPlace(); }, bad = e => console.error('Garage for Tesla: supercharger', e);
    const b64 = typeof window !== 'undefined' && window.GFT_SC_GLB_B64;
    if (b64) loader.parse(Uint8Array.from(atob(b64), c => c.charCodeAt(0)).buffer, '', ok, bad);
    else if (this.opts.scUrl) loader.load(this.opts.scUrl, ok, undefined, bad);
  }
  _scPlace() {
    const G = this.G, R = G.scRoot; if (!R || !G.box || G.sc) return;
    const box = G.box, nd = k => R.getObjectByName(k);
    const handle = nd('scHandle'), body = nd('scHandleBody'), cable = nd('scCable'), exit = nd('scExit');
    if (!handle || !body || !cable || !exit) { console.error('Garage for Tesla: supercharger model incomplete'); return; }
    R.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    // [a partir da traseira, para fora do carro, ângulo da frente] (m, m, graus): o ângulo do Wall Connector, meio virado
    // para o carro, mas a 80 cm (é mais largo) (Diogo, 27/11/2026: "é o ângulo em relação ao carro, não a distância")
    const sp = this.opts.scSpot || [.05, .8, 62];
    R.position.set(box.min.x + sp[0], 0, box.min.z - sp[1]); R.rotation.y = sp[2] * Math.PI / 180; R.scale.x = 1;
    this.scene.add(R); R.updateMatrixWorld(true);
    const port = G.portSpot ||= this._wcPortSpot();
    // o cabo sai do lado do posto mais perto da porta: se for o outro, o posto fica espelhado
    const ex = exit.getWorldPosition(new THREE.Vector3()), mx = R.worldToLocal(ex.clone()); mx.x = -mx.x; R.localToWorld(mx);
    if (mx.distanceTo(port.p) < ex.distanceTo(port.p)) {
      R.scale.x = -1;
      const logo = nd('scLogo'); if (logo) logo.scale.x = -logo.scale.x;   // o lettering "TESLA" (centrado) não fica ao contrário
      R.updateMatrixWorld(true);
    }
    const g = body.geometry; if (!g.boundingBox) g.computeBoundingBox(); const hb = g.boundingBox.clone().applyMatrix4(body.matrix);
    const eb = new THREE.Box3().setFromObject(exit);
    G.sc = { R, handle, cable, exit, top: new THREE.Vector3((eb.min.x + eb.max.x) / 2, eb.min.y + .02, (eb.min.z + eb.max.z) / 2), cout: new THREE.Vector3(0, hb.min.y, 0),
      home: { parent: handle.parent, p: handle.position.clone(), q: handle.quaternion.clone(), s: handle.scale.clone() }, port, mat: cable.material };
    this._scApply();
  }
  _scApply() {
    const G = this.G, Sc = G.sc, s = this.state.sc || {}; if (!Sc) return;
    Sc.R.visible = !!s.show;
    const h = Sc.handle;
    if (Sc.tube) { this.scene.remove(Sc.tube); Sc.tube.geometry.dispose(); Sc.tube = null; }
    if (s.show) {
      const d = Sc.port.n.clone().add(new THREE.Vector3(0, -.06, 0)).normalize();
      const sw = h.getWorldScale(new THREE.Vector3());
      this.scene.attach(h); h.scale.set(Math.abs(sw.x), Math.abs(sw.y), Math.abs(sw.z));
      h.position.copy(Sc.port.p).addScaledVector(d, -.05); h.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().negate());
      h.updateMatrixWorld(true);
      const top = Sc.top, cout = h.localToWorld(Sc.cout.clone()), V = (x, y, z) => new THREE.Vector3(x, y, z);
      const out = top.clone().sub(Sc.R.position).setY(0).normalize(), mid = top.clone().add(cout).multiplyScalar(.5);
      const low = Math.min(top.y, cout.y) - .5;
      const pts = [top, top.clone().addScaledVector(out, .07).add(V(0, -.08, 0)), top.clone().addScaledVector(out, .12).add(V(0, -.45, 0)),
        V(mid.x, low, mid.z).addScaledVector(out, .1), cout.clone().addScaledVector(d, .18).add(V(0, -.16, 0)), cout.clone().addScaledVector(d, .07), cout];
      const tube = Sc.tube = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, false, 'centripetal'), 200, .018, 10, false), Sc.mat);
      tube.castShadow = true; tube.receiveShadow = true; this.scene.add(tube);
    } else if (h.parent !== Sc.home.parent) {
      Sc.home.parent.add(h); h.position.copy(Sc.home.p); h.quaternion.copy(Sc.home.q); h.scale.copy(Sc.home.s);
    }
    Sc.cable.visible = !s.show;
    this.renderer.shadowMap.needsUpdate = true; G.reflNeed = 3;
  }

  // luzes do Wall Connector (manual da Tesla, igual à Casa 3D): verde em cima fixo = à espera; verde a correr = a carregar;
  // azul fixo = ligado ao carro sem carregar; vermelho a piscar = falha
  _wcLeds(t) {
    const W = this.G.wc, s = this.state.wc; if (!W || !s || !s.show) return false;
    const m = s.led || 'standby', off = [.16, .18, .2], G = [.24, .9, .5], B = [.23, .55, 1], R = [1, .23, .19], blink = Math.floor(t * 2) % 2 === 0;
    W.leds.forEach((l, i) => {
      let c = off, k = 1;
      if (m === 'standby') { if (i === 0) c = G; }
      else if (m === 'blue') { if (i === 3) c = B; }
      else if (m === 'error') { if (i === 0 && blink) c = R; }
      else { c = G; k = .3 + .7 * Math.max(0, Math.cos(2 * Math.PI * (i / 7 - (t % 1.4) / 1.4))); }
      l.material.color.setRGB(c[0] * k, c[1] * k, c[2] * k);
    });
    return m === 'charge' || m === 'error';
  }

  // Energia adicionada escrita no chão, ao lado do carro (pedido do Diogo, 24/11/2026): letra fina (Inter Light), branco suave no tema escuro.
  // Fica do lado do carro virado para a câmara e lê-se sempre da esquerda para a direita (troca de lado com um fade quando se roda o carro).
  _floorTextInit(box) {
    const G = this.G, L = box.max.x - box.min.x, W = box.max.z - box.min.z;
    const cv = document.createElement('canvas'); cv.width = 2048; cv.height = 512;
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    const w = 3.0, h = w * cv.height / cv.width;
    const m = G.ftext = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0, depthWrite: false, toneMapped: false }));
    m.rotation.order = 'YXZ'; m.rotation.x = -Math.PI / 2; m.renderOrder = 6; m.visible = false;
    G.ftCv = cv; G.ftTex = tex; G.ftX = (box.min.x + box.max.x) / 2; G.ftZ0 = W / 2 + .2; G.ftH = h; G.ftPlace = ''; G.ftFade = 0; G.ftText = '';   // a 20 cm da carroçaria, centrado no comprimento (pedido do Diogo, 24/11/2026)
    this.scene.add(m);
    // segunda linha, mais pequena e mais longe do carro: a potência (kW), quando a etiqueta da porta de carga está escondida.
    const pc = document.createElement('canvas'); pc.width = 2048; pc.height = 384;
    const pt = new THREE.CanvasTexture(pc); pt.colorSpace = THREE.SRGBColorSpace; pt.anisotropy = tex.anisotropy;
    const pm = G.fpow = new THREE.Mesh(new THREE.PlaneGeometry(w, w * pc.height / pc.width), new THREE.MeshBasicMaterial({ map: pt, transparent: true, opacity: 0, depthWrite: false, toneMapped: false }));
    pm.rotation.order = 'YXZ'; pm.rotation.x = -Math.PI / 2; pm.renderOrder = 6; pm.visible = false;
    G.fpCv = pc; G.fpTex = pt; G.fpFade = 0; G.fpText = '';
    this.scene.add(pm);
    if (!G.ftFont) {
      G.ftFont = 'pending';
      try {
        const bin = Uint8Array.from(atob(INTER_LIGHT), c => c.charCodeAt(0));
        const ff = new FontFace('GFT Inter', bin.buffer, { weight: '300' });
        ff.load().then(f => { document.fonts.add(f); G.ftFont = 'ok'; this._floorTextDraw(true); }, () => { G.ftFont = 'fail'; this._floorTextDraw(true); });
      } catch (e) { G.ftFont = 'fail'; }
    }
  }
  setFloorText(txt, power) { this.state.floorText = txt || ''; this.state.floorPower = power || ''; this._floorTextDraw(); }
  setFloorVivid(v) { this.state.vivid = !!v; this._floorTextDraw(); }   // fundo de cor forte (vermelhos, azuis) no tema claro
  _floorTextDraw(force) {
    const G = this.G; if (!G.ftCv) return;
    const txt = this.state.floorText || '', white = this.state.dark || !!this.state.vivid;
    this._floorPowerDraw(force || white !== G.ftWhite, white);
    if (!force && txt === G.ftText && white === G.ftWhite) return;
    G.ftText = txt; G.ftWhite = white;
    const cv = G.ftCv, x = cv.getContext('2d');
    x.clearRect(0, 0, cv.width, cv.height);
    if (txt) {
      x.font = `300 300px ${G.ftFont === 'ok' ? '"GFT Inter", ' : ''}-apple-system, "Segoe UI", Roboto, sans-serif`;
      x.textAlign = 'center'; x.textBaseline = 'middle';
      // branco no tema escuro e no tema claro com fundo de cor forte (vermelhos, azuis); preto no resto do tema claro (pedido do Diogo, 24/11/2026)
      x.fillStyle = white ? '#ffffff' : '#000000';
      x.fillText(txt, cv.width / 2, cv.height / 2 + 10, cv.width - 40);
    }
    G.ftTex.needsUpdate = true;
  }
  // raio + potência, tudo a verde e com a letra mais grossa: a cor e o raio da bateria a carregar, para não se confundir com a energia (escolha do Diogo, 15/12/2026)
  _floorPowerDraw(force, white) {
    const G = this.G, txt = this.state.floorPower || G.fpText;   // ao acabar a carga, o último valor fica até o fade terminar
    if (!force && txt === G.fpText) return;
    G.fpText = txt;
    const cv = G.fpCv, x = cv.getContext('2d'), px = 186;
    x.clearRect(0, 0, cv.width, cv.height);
    if (txt) {
      x.font = `300 ${px}px ${G.ftFont === 'ok' ? '"GFT Inter", ' : ''}-apple-system, "Segoe UI", Roboto, sans-serif`;
      x.textAlign = 'left'; x.textBaseline = 'middle'; x.lineJoin = 'round'; x.lineWidth = px * .035;
      x.fillStyle = x.strokeStyle = white ? '#30d158' : '#12843a';
      const b = px * 1.05, gap = px * .06, x0 = (cv.width - x.measureText(txt).width - b - gap) / 2, cy = cv.height / 2 + px / 30;
      x.save(); x.translate(x0 - b * .12, (cv.height - b) / 2); x.scale(b / 24, b / 24); x.fill(new Path2D('M11 15H6L13 1V9H18L11 23V15Z')); x.restore();
      x.strokeText(txt, x0 + b + gap, cy); x.fillText(txt, x0 + b + gap, cy);
    }
    G.fpTex.needsUpdate = true;
  }
  _floorTextFrame() {
    const G = this.G, m = G.ftext; if (!m) return;
    const now = performance.now(), dt = Math.min(.1, (now - (G.ftT || now)) / 1000); G.ftT = now;
    const want = this.state.floorText || this.state.floorPower ? 1 : 0;
    // de que lado está a câmara: esquerda/direita (lados compridos) ou frente/trás (só perto do eixo do carro); com folga para não saltar
    const cx = this.camera.position.x - this.controls.target.x, cz = this.camera.position.z - this.controls.target.z;
    const sideNow = G.ftPlace === 'l' || G.ftPlace === 'r';
    const k = sideNow || !G.ftPlace ? .45 : .75;   // muda para frente/trás abaixo de ~24°; volta para o lado acima de ~37°
    const place = Math.abs(cz) > Math.abs(cx) * k ? (cz < 0 ? 'l' : 'r') : (cx > 0 ? 'f' : 'b');
    if (place !== G.ftPlace) {   // troca de sítio: apaga, muda, volta a aparecer
      if (G.ftFade > .02 && G.ftPlace) G.ftFade = Math.max(0, G.ftFade - dt / .15);
      else G.ftPlace = place;
    } else G.ftFade = want ? Math.min(1, G.ftFade + dt / .35) : Math.max(0, G.ftFade - dt / .35);
    // d = direção (no chão) do carro para o texto; o texto lê-se da esquerda para a direita vendo do lado de d
    const D = { l: [0, -1], r: [0, 1], f: [1, 0], b: [-1, 0] }[G.ftPlace || 'l'], sc = this.narrow ? 1.2 : 1, B = G.box, hh = G.ftH * .5 * sc;
    m.scale.set(sc, sc, 1); m.rotation.y = Math.atan2(D[0], D[1]);
    if (D[1]) m.position.set(G.ftX, .007, D[1] * (G.ftZ0 + hh));
    else m.position.set(D[0] > 0 ? B.max.x + .2 + hh : B.min.x - .2 - hh, .007, (B.min.z + B.max.z) / 2);
    m.material.opacity = G.ftFade * (this.state.dark ? .62 : this.state.vivid ? .72 : .5);
    m.visible = m.material.opacity > .003;
    const pm = G.fpow, pw = this.state.floorPower ? 1 : 0;
    G.fpFade = pw ? Math.min(1, G.fpFade + dt / .35) : Math.max(0, G.fpFade - dt / .35);
    if (!pw && !G.fpFade) G.fpText = '';
    const off = (this.state.floorText ? .48 : 0) * sc;   // sem o sensor dos kWh, a potência fica no lugar deles
    pm.scale.copy(m.scale); pm.rotation.y = m.rotation.y; pm.position.set(m.position.x + D[0] * off, .007, m.position.z + D[1] * off);
    pm.material.opacity = G.ftFade * G.fpFade * (this.state.dark ? .8 : .9);
    pm.visible = pm.material.opacity > .003;
    if (G.fpFade !== pw) G.animating = true;
    if (G.ftFade !== want || place !== G.ftPlace) G.animating = true;
  }

  fx(name) { this.G.fx[name] = performance.now(); }

  setInsets(bottom, top, narrow, right) {
    this.bottomInset = bottom || 0; this.topInset = top || 0; this.narrow = !!narrow; this.rightInset = right || 0;
    // o dedo roda e inclina o carro também no telemóvel (o cartão cabe no ecrã, já não é preciso o scroll vertical por cima do carro — pedido do Diogo, 21/11/2026)
    this.canvas.style.touchAction = 'none';
    const c = this.controls; if (c) { c.minPolarAngle = 0.55; c.maxPolarAngle = 1.48; }
    this.resize();
  }
  resize() {
    if (!this.renderer) return;
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight; if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    const cam = this.camera; cam.aspect = w / h;
    // desvia o centro da imagem para a zona livre (sem cabeçalho/rodapé)
    cam.setViewOffset(w, h, Math.round((this.rightInset || 0) * 0.5), Math.round((this.bottomInset - this.topInset) * 0.48), w, h);   // centra o carro na zona livre (fora do menu)
    cam.updateProjectionMatrix();
    const freeW = w - (this.rightInset || 0), freeH = h - this.bottomInset - this.topInset;
    const tanH = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
    const byW = 4.6 / (2 * (this.narrow ? .9 : .7) * tanH * cam.aspect * (freeW / w));
    const byH = 2.0 / (2 * (this.narrow ? .62 : .56) * tanH * (freeH / h));
    this.HOME.dist = THREE.MathUtils.clamp(Math.max(byW, byH), 5, 22);
    this.controls.minDistance = this.HOME.dist * .7; this.controls.maxDistance = this.HOME.dist * 1.5;
    this._sizeRefl();
    if (!this.G.homing && !this.G.userAt) this.goHome(true);
  }
  _sizeRefl() {
    const G = this.G; if (!G.refl) return;
    const pr = this.renderer.getPixelRatio(), q = G.reflQ;
    const rw = Math.max(256, Math.round(this.canvas.clientWidth * pr * q)), rh = Math.max(256, Math.round(this.canvas.clientHeight * pr * q));
    G.refl.getRenderTarget().setSize(rw, rh); G.refl.material.uniforms.uTexel.value.set(1 / rw, 1 / rh); G.reflNeed = 3;
  }
  goHome(instant) {
    const H = this.HOME;
    if (instant) { this.camera.position.copy(H.target).addScaledVector(H.dir, H.dist); this.controls.target.copy(H.target); this.controls.update(); }
    else this.G.homing = true;
  }
  start() { if (this.renderer && !this.running) { this.running = true; this.renderer.setAnimationLoop(now => this._frame(now)); } }
  stop() { if (this.renderer && this.running) { this.running = false; this.renderer.setAnimationLoop(null); } }

  // posição no ecrã de uma âncora (para as etiquetas HTML)
  project(name) {
    const G = this.G, a = name.startsWith('wheel_') ? (G.wheels && G.wheels[name.slice(6)] && { p: G.wheels[name.slice(6)].pos }) : G.anchors[name];
    if (!a) return null;
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    const v = this._tmp.copy(a.p).project(this.camera);
    let facing = true;
    if (a.n) { this.camera.getWorldDirection(this._camDir); facing = a.n.clone().normalize().dot(this._camDir) < 0.15; }
    return { x: (v.x * .5 + .5) * w, y: (-v.y * .5 + .5) * h, visible: facing && v.z < 1 };
  }

  _frame(now) {
    const G = this.G, cam = this.camera, c = this.controls, H = this.HOME;
    if (G.intro) {
      const p = Math.min(1, (now - G.intro) / 1600), e = 1 - Math.pow(1 - p, 3);
      if (p < 1 && !G.userAt && !this.reduced) {
        const dir = H.dir.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), (1 - e) * 0.55);
        cam.position.copy(H.target).addScaledVector(dir, H.dist * (1 + (1 - e) * 0.35));
      } else if (p >= 1) {
        G.intro = 0;
        if (!G.userAt) cam.position.copy(H.target).addScaledVector(H.dir, H.dist);   // com um arranque lento a animação acaba a meio: a câmara tem de ficar no sítio
      }
    }
    if (G.userAt && !G.dragging && now - G.userAt > 8000) G.homing = true;
    if (G.homing) {
      const want = H.target.clone().addScaledVector(H.dir, H.dist);
      cam.position.lerp(want, 0.06); c.target.lerp(H.target, 0.08);
      if (cam.position.distanceTo(want) < 0.01) { G.homing = false; G.userAt = 0; }
    }
    c.update();
    if (G.ready) { this._fx(now, (now - G.t0) / 1000); this._reflQuality(now); }
    this.renderer.render(this.scene, cam);
    this.opts.onFrame && this.opts.onFrame();
  }
  _reflQuality(now) {
    const G = this.G; this.camera.updateMatrixWorld();
    if (!this._lastCam.equals(this.camera.matrixWorld)) { G.lastMove = now; this._lastCam.copy(this.camera.matrixWorld); }
    G.moving = now - G.lastMove < 250;
    const q = G.moving ? G.reflBase * .5 : G.reflBase;
    if (q !== G.reflQ) { G.reflQ = q; this._sizeRefl(); }
  }
  _setLights(name, v) { ((this.G.lightMats && this.G.lightMats[name]) || []).forEach(m => m.emissiveIntensity = v); }
  _fx(now, t) {
    const G = this.G, fx = G.fx, S = this.state; let head = 0, tail = 0;
    if (fx.flash) { const e = (now - fx.flash) / 1000; if (e > 2.7) fx.flash = 0; else head = tail = Math.max(0, Math.sin(e * Math.PI / .9)) ** .6; }
    if (fx.lock) { const e = (now - fx.lock) / 1000; if (e > .9) fx.lock = 0; else { const v = Math.max(0, Math.sin(e / .45 * Math.PI)); head = Math.max(head, v); tail = Math.max(tail, v); } }
    this._setLights('HeadLight', head * 4); this._setLights('TailLight', tail * 5); this._setLights('RearLightBar', tail * 5);
    this.camera.getWorldDirection(this._camDir);
    const vis = n => THREE.MathUtils.clamp(-n.dot(this._camDir) * 2.2 + .2, 0, 1);
    G.glows.head.forEach((s, i) => s.material.opacity = head * .9 * vis(G.glows.headN[i]));
    G.glows.headHalo.forEach((s, i) => s.material.opacity = head * .2 * vis(G.glows.headN[i]));
    G.glows.tail.forEach((s, i) => s.material.opacity = tail * .75 * vis(G.glows.tailN[i]));
    G.beam.intensity = head * 3;
    // a carregar: verde a pulsar (sobe e desce a cada 1,6 s); cabo ligado sem carregar: azul fixo e fraco
    const pulse = .5 - .5 * Math.cos(t * Math.PI * 2 / 1.6);
    const port = S.charging ? .5 + .5 * pulse : S.plugged ? .45 : 0;
    const col = S.charging ? 0x2bd673 : 0x3b82f6;
    // aquecimento ligado: o banco (cada um) e o volante piscam a vermelho, inteiros, ao ritmo das peças abertas (1,2 s); o nível não conta. Ventilação: azul
    let heatOn = false;
    if (G.heat) {
      const hp = (.5 - .5 * Math.cos(t * Math.PI * 2 / 1.2)) * (S.dark ? .8 : .9), red = this._heatRed ||= new THREE.Color(1, .01, .01);
      const blue = this._coolBlue ||= new THREE.Color(.02, .35, 1);   // ventilação: o banco pisca a azul, da mesma forma
      const paint = (m, on, c = red) => { const mt = m.material; if (typeof mt.userData.heatBase !== 'number') mt.userData.heatBase = mt.color.getHex();   // número: sobrevive às cópias do material
        if (!on && !mt.userData.heatLit) return; mt.userData.heatLit = on;
        mt.color.setHex(mt.userData.heatBase); if (on) mt.color.lerp(c, hp); mt.emissive.copy(c); mt.emissiveIntensity = on ? hp * 2.2 : 0; };
      for (const [k, list] of Object.entries(G.heat.seats)) {
        const h = !!(S.seatHeat && S.seatHeat[k]), c = !h && !!(S.seatCool && S.seatCool[k]);   // aquecer manda; ventilar só se não estiver a aquecer
        heatOn ||= (h || c) && list.length > 0; list.forEach(m => paint(m, h || c, c ? blue : red));
      }
      G.heat.steer.forEach(m => paint(m, !!S.steerHeat)); heatOn ||= !!S.steerHeat && G.heat.steer.length > 0;
    }
    G.under.material.color.set(col);
    G.under.material.opacity = port * (S.dark ? .9 : .6);
    if (G.under.userData.dark !== S.dark) { G.under.userData.dark = S.dark; G.under.material.blending = S.dark ? THREE.CustomBlending : THREE.NormalBlending; G.under.material.premultipliedAlpha = S.dark; G.under.material.needsUpdate = true; }
    const want = S.climate ? 1.4 + .35 * Math.sin(t * 1.6) : 0;
    const d = (want - G.cabin.intensity) * .05; G.cabin.intensity += d;
    // peças abertas e rodas com pressão baixa: a piscar a laranja
    const on = this._regionOn, op = S.open || {}, tw = S.tpmsWarn || {};
    const flags = [0, op.frunk, 0 /* bagageira: só o ponto */, op.df, op.dr, op.pf, op.pr, tw.fl, tw.fr, tw.rl, tw.rr];
    let warnOn = false; for (let i = 0; i < flags.length; i++) { on.value[i] = flags[i] ? 1 : 0; warnOn ||= !!flags[i]; }
    this._regionPulse.value = warnOn ? (.5 - .5 * Math.cos(t * Math.PI * 2 / 1.2)) * (S.dark ? .8 : .9) : 0;
    G.animating = head > 0 || tail > 0 || port > 0 || Math.abs(d) > .002 || want > 0 || !!fx.honk || warnOn || heatOn || !!S.sentry;
    if (G.portDot) {
      const po = !!(S.open && S.open.port);
      G.portDot.material.opacity = po ? .35 + .65 * (.5 - .5 * Math.cos(t * Math.PI * 2 / 1.2)) : 0;
      // desenhado por cima do farolim, mas só quando esse lado do carro está virado para a câmara
      this.camera.getWorldDirection(this._camDir); G.portDot.visible = G.anchors.port.n.clone().normalize().dot(this._camDir) < .15;
      const to = !!(S.open && S.open.trunk);
      G.trunkDot.material.opacity = to ? G.portDot.material.opacity || (.35 + .65 * (.5 - .5 * Math.cos(t * Math.PI * 2 / 1.2))) : 0;
      G.trunkDot.visible = G.anchors.trunk.n.clone().normalize().dot(this._camDir) < .15;
      if (to) G.animating = true;
      if (po) G.animating = true;
    }
    if (G.sentry) {
      const on = S.sentry ? 1 : 0, u = G.sentry.material.uniforms;
      u.uOn.value += (on - u.uOn.value) * .08; u.uDark.value = S.dark ? 1 : 0;
      // vai e vem a velocidade constante (onda triangular), 1,4 s em cada sentido
      const ph = (t / 1.4) % 2, pos = ph < 1 ? ph : 2 - ph, z = G.sentryZ[0] + (G.sentryZ[1] - G.sentryZ[0]) * pos;
      u.uLight.value.y = z; u.uDir.value = ph < 1 ? 1 : -1;
      this._underMask.value = u.uOn.value;
    }
    if (this._wcLeds(t)) G.animating = true;
    this._floorTextFrame();
    if (fx.honk) {
      const e = (now - fx.honk) / 1000;
      if (e > 1.8) { fx.honk = 0; G.ring.material.opacity = 0; }
      else { const p = (e % .9) / .9; G.ring.scale.setScalar(.4 + p * 2.4); G.ring.material.opacity = (1 - p) * .8; }
    }
  }
  dispose() { this.stop(); try { this.controls.dispose(); this.renderer.dispose(); } catch (e) { } }
}
