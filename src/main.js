import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { SimplexNoise } from 'three/addons/math/SimplexNoise.js';
import { Water } from 'three/addons/objects/Water.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { Tree, TreePreset } from '@dgreenheck/ez-tree';

const $ = id => document.getElementById(id);
const touch = matchMedia('(pointer:coarse)').matches;
const low = touch || /[?&]q=low\b/.test(location.search);
let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const rr = (a, b) => a + rnd() * (b - a);
const noise = new SimplexNoise({ random: rnd });
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// ---------------- places ----------------
const LAKE = { x: -62, z: -20, r: 34 }, WATER_Y = -1.2;
const HILL = { x: 74, z: -62 };
const RUINS = { x: 52, z: 48 };
const TOWER = { x: 0, z: -92 };
const START = { x: 0, z: 62 };
const PATHS = [[START, { x: 0, z: 0 }, TOWER], [{ x: 0, z: 0 }, RUINS], [{ x: 0, z: 0 }, { x: -30, z: -4 }], [{ x: 0, z: 0 }, HILL]];
function pathDist(x, z) {
  let best = 1e9;
  for (const p of PATHS) for (let i = 1; i < p.length; i++) {
    const a = p[i - 1], b = p[i], dx = b.x - a.x, dz = b.z - a.z;
    const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz)));
    const wob = noise.noise(x * 0.06, z * 0.06) * 2.2;
    best = Math.min(best, Math.hypot(x - a.x - dx * t, z - a.z - dz * t) + wob);
  }
  return best;
}
function rawHeight(x, z) {
  let h = noise.noise(x * 0.012, z * 0.012) * 3.2 + noise.noise(x * 0.04, z * 0.04) * 0.9 + noise.noise(x * 0.11, z * 0.11) * 0.22;
  const r = Math.hypot(x, z);
  h += smooth(105, 190, r) * (34 + noise.noise(x * 0.018, z * 0.018) * 22 + Math.abs(noise.noise(x * 0.05, z * 0.05)) * 10);
  h += 11 * Math.exp(-((x - HILL.x) ** 2 + (z - HILL.z) ** 2) / 520);
  return h;
}
function height(x, z) {
  let h = rawHeight(x, z);
  for (const [p, r, y] of [[RUINS, 17, 1.2], [TOWER, 15, 2], [HILL, 7, 12.5], [START, 9, 0.8]]) h += (y - h) * (1 - smooth(r * 0.6, r * 1.5, Math.hypot(x - p.x, z - p.z)));
  const dl = Math.hypot(x - LAKE.x, z - LAKE.z);
  h += (-4.5 - h) * (1 - smooth(LAKE.r * 0.55, LAKE.r * 1.15, dl));
  return h;
}

// ---------------- renderer ----------------
const renderer = new THREE.WebGLRenderer({ canvas: $('c'), antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, low ? 1 : 1.5));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.9;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(55, 1, 0.2, 1200);
scene.fog = new THREE.FogExp2(0xc9b7a2, 0.0062);
const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: low ? 0 : 4 }));
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.28, 0.5, 1.1);
if (!low) composer.addPass(bloom);
composer.addPass(new OutputPass());
function resize() { renderer.setSize(innerWidth, innerHeight, false); composer.setPixelRatio(renderer.getPixelRatio()); composer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.fov = innerWidth < innerHeight ? 70 : 55; camera.updateProjectionMatrix(); }
addEventListener('resize', resize); resize();

// ---------------- loading ----------------
// Slow or patchy connections drop requests: fetch each file completely, retrying a few times before giving up.
const plainFetch = window.fetch.bind(window);
window.fetch = async (input, init) => {
  for (let n = 0; ; n++) {
    try {
      const r = await plainFetch(input, init);
      if (r.status >= 500) throw new Error('server error ' + r.status);
      const body = await r.blob();
      return new Response(body, { status: r.status || 200, statusText: r.statusText, headers: r.headers });
    } catch (e) {
      if (n >= 4) throw e;
      await new Promise(done => setTimeout(done, 1000 * 2 ** n));
    }
  }
};
const manager = new THREE.LoadingManager();
manager.onError = u => console.warn('could not load', u);
manager.onProgress = (u, a, b) => { $('load').textContent = `Loading the valley (about 10 MB)… ${Math.round(a / b * 100)}%`; };
const texL = new THREE.TextureLoader(manager);
const tex = (f, srgb = true, rep = 1) => { const t = texL.load('assets/' + f); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.repeat.set(rep, rep); if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
const draco = new DRACOLoader(manager).setDecoderPath('assets/draco/').setDecoderConfig({ type: 'js' });
const gltfL = new GLTFLoader(manager).setDRACOLoader(draco);
const gltf = f => gltfL.loadAsync('assets/' + f);
const T = {
  grass: tex('grass.jpg'), dirt: tex('dirt_color.jpg'), dirtN: tex('dirt_normal.jpg', false), brick: tex('brick_diffuse.jpg'), brickB: tex('brick_bump.jpg', false),
  barkA: tex('bark001_c.jpg'), barkAn: tex('bark001_n.jpg', false), barkB: tex('bark007_c.jpg'), barkBn: tex('bark007_n.jpg', false),
  oak: tex('oak.png'), ash: tex('ash.png'), pine: tex('pine.png'), waves: tex('waternormals.jpg', false),
};
const wind = { value: 0 };
function sway(mat, amp, fromY = 0) {
  mat.onBeforeCompile = sh => {
    sh.uniforms.uWind = wind;
    sh.vertexShader = 'uniform float uWind;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
        vec3 ip = instanceMatrix[3].xyz;
      #else
        vec3 ip = vec3(0.0);
      #endif
      float w = max(position.y - ${fromY.toFixed(2)}, 0.0) * ${amp.toFixed(4)};
      transformed.x += sin(uWind * 1.6 + ip.x * 0.21 + ip.z * 0.17 + position.y) * w;
      transformed.z += cos(uWind * 1.1 + ip.z * 0.19 + position.x) * w * 0.6;`);
  };
  return mat;
}

const colliders = []; // {x,z,r}
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
// instances split into 64 m tiles so that what is off screen is not drawn
function scatter(geo, mat, list, { cast = false, receive = true, color } = {}) {
  const tiles = new Map();
  for (const it of list) { const k = Math.floor(it.x / 64) + ',' + Math.floor(it.z / 64); (tiles.get(k) || tiles.set(k, []).get(k)).push(it); }
  for (const items of tiles.values()) {
    const im = new THREE.InstancedMesh(geo, mat, items.length);
    items.forEach((it, i) => {
      _q.setFromAxisAngle(UP, it.a); _m.compose(_p.set(it.x, it.y, it.z), _q, _s.set(it.s, it.s * (it.sy || 1), it.s)); im.setMatrixAt(i, _m);
      if (color) im.setColorAt(i, color(it));
    });
    im.castShadow = cast; im.receiveShadow = receive; im.computeBoundingSphere(); scene.add(im);
  }
}

// ---------------- terrain ----------------
function buildTerrain() {
  const size = 440, seg = low ? 200 : 320;
  const g = new THREE.PlaneGeometry(size, size, seg, seg); g.rotateX(-Math.PI / 2);
  const pos = g.attributes.position, splat = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) pos.setY(i, height(pos.getX(i), pos.getZ(i)));
  g.computeVertexNormals();
  const n = g.attributes.normal;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    splat[i * 2] = Math.max(1 - smooth(0.8, 2.8, pathDist(x, z)), 1 - smooth(WATER_Y + 0.2, WATER_Y + 1.4, y), (1 - smooth(9, 15, Math.hypot(x - RUINS.x, z - RUINS.z))) * 0.7);
    splat[i * 2 + 1] = Math.max(smooth(0.2, 0.42, 1 - n.getY(i) + noise.noise(x * 0.07, z * 0.07) * 0.09), smooth(30, 48, y));
  }
  g.setAttribute('splat', new THREE.BufferAttribute(splat, 2));
  const m = new THREE.MeshStandardMaterial({ roughness: 0.95, map: T.grass, normalMap: T.dirtN, normalScale: new THREE.Vector2(0.7, 0.7) });
  m.onBeforeCompile = sh => {
    sh.uniforms.tDirt = { value: T.dirt };
    sh.vertexShader = 'attribute vec2 splat; varying vec2 vSplat; varying vec3 vW;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvSplat = splat; vW = position;');
    sh.fragmentShader = `uniform sampler2D tDirt; varying vec2 vSplat; varying vec3 vW;\n` + sh.fragmentShader
      .replace('#include <map_fragment>', `
        vec3 gA = texture2D(map, vW.xz * 0.16).rgb, gB = texture2D(map, vW.xz * 0.023).rgb;
        vec3 grass = gA * (0.55 + gB.g * 2.2) * vec3(0.95, 1.0, 0.72);
        vec3 dirt = texture2D(tDirt, vW.xz * 0.22).rgb * 1.15;
        vec3 rock = vec3(dot(texture2D(tDirt, vW.xz * 0.07 + vW.y * 0.05).rgb, vec3(0.33))) * vec3(0.95, 0.9, 0.82) * (0.4 + texture2D(tDirt, vec2(vW.x + vW.z, vW.y * 3.0) * 0.012).g * 2.0);
        grass *= mix(1.0, 0.45 + texture2D(map, vW.xz * 0.007).g * 2.6, smoothstep(6.0, 16.0, vW.y));
        float edge = (texture2D(tDirt, vW.xz * 0.09).r - 0.3) * 0.8;
        vec3 base = mix(grass, dirt, clamp(vSplat.x + edge * step(0.02, vSplat.x), 0.0, 1.0));
        diffuseColor.rgb *= mix(base, rock, clamp(vSplat.y + edge * step(0.02, vSplat.y), 0.0, 1.0));`)
      .replace('#include <normal_fragment_maps>', `
        vec3 mapN = texture2D(normalMap, vW.xz * 0.22).xyz * 2.0 - 1.0; mapN.xy *= normalScale * (0.5 + vSplat.x + vSplat.y);
        normal = normalize(tbn * mapN);`);
  };
  const mesh = new THREE.Mesh(g, m); mesh.receiveShadow = true; scene.add(mesh);
}

// ---------------- forest, grass, rocks ----------------
function makeTree(preset, bark, barkN, leaf, tint) {
  const t = new Tree();
  t.options.copy(TreePreset[preset]);
  const o = t.options;
  o.bark.textured = true; o.bark.maps = { color: bark, normal: barkN, roughness: null, ao: null };
  o.leaves.map = leaf; o.leaves.tint = tint;
  // fewer, larger pieces: a forest has to stay fast in a browser
  for (const k in o.branch.sections) o.branch.sections[k] = Math.max(3, Math.round(o.branch.sections[k] * 0.55));
  for (const k in o.branch.segments) o.branch.segments[k] = Math.max(3, Math.round(o.branch.segments[k] * 0.6));
  o.leaves.count = Math.max(1, Math.round(o.leaves.count * (low ? 0.4 : 0.6))); o.leaves.size *= low ? 1.5 : 1.25;
  t.generate();
  const b = t.branchesMesh, l = t.leavesMesh;
  const box = new THREE.Box3().setFromBufferAttribute(l.geometry.attributes.position).union(new THREE.Box3().setFromBufferAttribute(b.geometry.attributes.position));
  return { bg: b.geometry, lg: l.geometry, bm: b.material, lm: sway(new THREE.MeshStandardMaterial({ map: leaf, color: tint, side: THREE.DoubleSide, alphaTest: 0.5, roughness: 0.85 }), 0.004, 3), h: box.max.y };
}

function buildNature(models) {
  const clear = (x, z, m) => pathDist(x, z) > m && Math.hypot(x - RUINS.x, z - RUINS.z) > 14 && Math.hypot(x - TOWER.x, z - TOWER.z) > 13 &&
    Math.hypot(x - HILL.x, z - HILL.z) > 9 && Math.hypot(x - START.x, z - START.z) > 7 && height(x, z) > WATER_Y + 0.6;
  const kinds = [
    { t: makeTree('Oak Medium', T.barkA, T.barkAn, T.oak, 0xc9d68a), tall: 11, n: 90, trunk: 0.7 },
    { t: makeTree('Ash Medium', T.barkB, T.barkBn, T.ash, 0xd8c56a), tall: 12, n: 60, trunk: 0.6 },
    { t: makeTree('Pine Medium', T.barkB, T.barkBn, T.pine, 0x9fb58a), tall: 14, n: 180, trunk: 0.7 },
    { t: makeTree('Bush 1', T.barkA, T.barkAn, T.oak, 0xaec27a), tall: 1.7, n: 220, trunk: 0 },
  ];
  const taken = [];
  for (const k of kinds) {
    const list = [], n = Math.round(k.n * (low ? 0.55 : 1));
    for (let tries = 0; list.length < n && tries < 9000; tries++) {
      const far = k.tall > 13 && rnd() < 0.55, r = far ? rr(100, 165) : Math.sqrt(rnd()) * 118, a = rnd() * 6.283;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (!clear(x, z, k.trunk ? 5 : 2.6) || taken.some(o => Math.hypot(o.x - x, o.z - z) < (k.trunk ? 5.5 : 2))) continue;
      const s = k.tall / k.t.h * rr(0.75, 1.3), it = { x, z, y: height(x, z) - 0.15, s, a: rnd() * 6.283 };
      list.push(it); taken.push(it);
      if (k.trunk && r < 112) colliders.push({ x, z, r: k.trunk });
    }
    scatter(k.t.bg, k.t.bm, list, { cast: true });
    scatter(k.t.lg, k.t.lm, list, { cast: !low || k.trunk > 0, receive: true });
  }

  const meshOf = g => { let m; g.scene.updateMatrixWorld(true); g.scene.traverse(o => { if (o.isMesh && !m) m = o; }); const geo = m.geometry.clone().applyMatrix4(m.matrixWorld); geo.computeBoundingBox(); return { geo, mat: m.material, box: geo.boundingBox }; };
  const grass = meshOf(models.grass);
  const gh = grass.box.max.y - grass.box.min.y;
  const gm = sway(new THREE.MeshStandardMaterial({ map: grass.mat.map, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 1 }), 0.12 / gh, grass.box.min.y);
  const blades = [];
  for (let i = 0; i < (low ? 14000 : 46000); i++) {
    const r = Math.sqrt(rnd()) * 105, a = rnd() * 6.283, x = Math.cos(a) * r, z = Math.sin(a) * r, y = height(x, z);
    if (y < WATER_Y + 0.5 || pathDist(x, z) < 2.0 || noise.noise(x * 0.05 + 9, z * 0.05) < -0.25) continue;
    const s = rr(0.5, 1.15) / gh; blades.push({ x, z, y: y - grass.box.min.y * s - 0.05, s, a: rnd() * 6.283 });
  }
  const tint = new THREE.Color();
  scatter(grass.geo, gm, blades, { color: it => tint.setHSL(0.21 + noise.noise(it.x * 0.03, it.z * 0.03) * 0.05, 0.6, 0.34 + noise.noise(it.x * 0.11, it.z * 0.11) * 0.07) });
  for (const [name, count] of [['fw', 260], ['fy', 260]]) {
    const f = meshOf(models[name]); const h = f.box.max.y - f.box.min.y; const parts = [];
    models[name].scene.traverse(o => { if (o.isMesh) parts.push([o.geometry.clone().applyMatrix4(o.matrixWorld), o.material]); });
    const list = [];
    for (let c = 0; c < count / 9; c++) { const cx = rr(-80, 80), cz = rr(-80, 80); for (let i = 0; i < 9; i++) { const x = cx + rr(-2.5, 2.5), z = cz + rr(-2.5, 2.5), y = height(x, z); if (y > WATER_Y + 0.5 && pathDist(x, z) > 2.4) { const s = rr(0.35, 0.6) / h; list.push({ x, z, y: y - f.box.min.y * s, s, a: rnd() * 6.283 }); } } }
    for (const [geo, mat] of parts) scatter(geo, mat, list);
  }
  for (const name of ['rock1', 'rock2', 'rock3']) {
    const r = meshOf(models[name]); const w = Math.max(r.box.max.x - r.box.min.x, r.box.max.z - r.box.min.z); const list = [];
    for (let i = 0; i < 70; i++) {
      const rad = Math.sqrt(rnd()) * 125, a = rnd() * 6.283; let x = Math.cos(a) * rad, z = Math.sin(a) * rad;
      if (i < 22) { const b = rnd() * 6.283, d = LAKE.r * rr(0.8, 1.05); x = LAKE.x + Math.cos(b) * d; z = LAKE.z + Math.sin(b) * d; }
      if (pathDist(x, z) < 3.5 || Math.hypot(x - RUINS.x, z - RUINS.z) < 11 || Math.hypot(x - TOWER.x, z - TOWER.z) < 9) continue;
      const size = rnd() < 0.12 ? rr(3, 6.5) : rr(0.5, 2), s = size / w;
      list.push({ x, z, y: height(x, z) - r.box.min.y * s - size * 0.12, s, a: rnd() * 6.283, sy: rr(0.7, 1.2) });
      if (size > 1.2) colliders.push({ x, z, r: size * 0.4 });
    }
    scatter(r.geo, r.mat, list, { cast: true });
  }
}

// ---------------- water ----------------
let water;
function buildWater(sunDir) {
  water = new Water(new THREE.CircleGeometry(LAKE.r * 1.3, 64), { textureWidth: low ? 256 : 768, textureHeight: low ? 256 : 768, waterNormals: T.waves, sunDirection: sunDir.clone(), sunColor: 0xffd9a0, waterColor: 0x10302c, distortionScale: 1.6, fog: true });
  water.material.uniforms.size.value = 3.5;
  water.rotation.x = -Math.PI / 2; water.position.set(LAKE.x, WATER_Y, LAKE.z); scene.add(water);
}

// ---------------- ruins and beacon ----------------
let fire, fireLight, flames = [];
function glowTex() { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, '#fff'); gr.addColorStop(0.35, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); }
const GLOW = glowTex();
const sprite = (color, scale, opacity = 1) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW, color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false })); s.scale.setScalar(scale); return s; };
function stoneMat(rx, ry, color = 0xb9b2a4) { const m = T.brick.clone(), b = T.brickB.clone(); m.repeat.set(rx, ry); b.repeat.set(rx, ry); m.needsUpdate = b.needsUpdate = true; const mat = new THREE.MeshStandardMaterial({ map: m, bumpMap: b, bumpScale: 3, color, roughness: 0.95 });
  mat.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1))), diffuseColor.rgb, 0.22) * 1.25;'); };
  return mat; }
function piece(geo, mat, x, y, z, ry = 0, rz = 0, rx = 0) {
  const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.castShadow = m.receiveShadow = true; scene.add(m); return m;
}
// weathered stone: push the surface in and out a little
function worn(geo, amt) { const p = geo.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), n = noise.noise3d(x * 1.7, y * 1.7, z * 1.7) * amt; p.setXYZ(i, x + n, y + n * 0.6, z + n); } geo.computeVertexNormals(); return geo; }
function buildRuins() {
  // old stones are weathered and mossy: a plain brick wall would look new
  const stone = stoneMat(1, 1.6, 0x8b8d80), block = stoneMat(0.7, 0.6, 0x83877a);
  const by = height(RUINS.x, RUINS.z);
  for (let i = 0; i < 10; i++) {
    const a = i / 10 * 6.283, x = RUINS.x + Math.cos(a) * 9, z = RUINS.z + Math.sin(a) * 9, h = [6, 3.2, 6, 6, 2.1, 6, 4.4, 6, 6, 1.4][i];
    piece(worn(new THREE.BoxGeometry(1.7, 0.6, 1.7, 6, 3, 6), 0.08), block, x, height(x, z) + 0.2, z, -a);
    piece(worn(new THREE.CylinderGeometry(0.55, 0.68, h, 20, Math.ceil(h * 4)), 0.09), stone, x, height(x, z) + h / 2 + 0.4, z);
    if (h === 6) piece(worn(new THREE.BoxGeometry(1.5, 0.55, 1.5, 6, 3, 6), 0.09), block, x, height(x, z) + 6.6, z, -a);
    colliders.push({ x, z, r: 0.9 });
  }
  for (const [i, j] of [[2, 3], [7, 8]]) { const a = (i + j) / 2 / 10 * 6.283; piece(worn(new THREE.BoxGeometry(1.3, 0.75, 6.2, 5, 3, 24), 0.1), block, RUINS.x + Math.cos(a) * 8.6, by + 7.2, RUINS.z + Math.sin(a) * 8.6, -a); }
  for (let i = 0; i < 16; i++) { const a = rr(0, 6.283), d = rr(3, 13), x = RUINS.x + Math.cos(a) * d, z = RUINS.z + Math.sin(a) * d; piece(worn(new THREE.BoxGeometry(rr(0.6, 1.6), rr(0.4, 0.8), rr(0.6, 1.2), 5, 3, 5), 0.12), block, x, height(x, z) + 0.15, z, rr(0, 3), rr(-0.3, 0.3), rr(-0.3, 0.3)); }
  piece(worn(new THREE.CylinderGeometry(2.1, 2.5, 0.7, 32, 3), 0.06), block, RUINS.x, by + 0.2, RUINS.z);
  // beacon tower
  const y = height(TOWER.x, TOWER.z), wall = stoneMat(5, 3.5, 0x9b968a);
  piece(worn(new THREE.CylinderGeometry(3.1, 4.2, 15, 40, 40), 0.1), wall, TOWER.x, y + 7.2, TOWER.z);
  piece(worn(new THREE.CylinderGeometry(3.9, 3.3, 1.1, 40, 3), 0.08), block, TOWER.x, y + 15.2, TOWER.z);
  for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283; piece(worn(new THREE.BoxGeometry(0.8, 1.2, 1.1, 3, 4, 4), 0.07), block, TOWER.x + Math.cos(a) * 3.55, y + 16.3, TOWER.z + Math.sin(a) * 3.55, -a); }
  const dark = new THREE.MeshStandardMaterial({ color: 0x2a1c12, roughness: 0.8 });
  piece(new THREE.BoxGeometry(2.2, 3.4, 0.4), dark, TOWER.x, y + 1.6, TOWER.z + 4.05);
  colliders.push({ x: TOWER.x, z: TOWER.z, r: 4.6 });
  fire = new THREE.Group(); fire.position.set(TOWER.x, y + 16.2, TOWER.z); fire.visible = false; scene.add(fire);
  for (let i = 0; i < 36; i++) { const s = sprite(i % 3 ? 0xff7a1a : 0xffd27a, 2); fire.add(s); flames.push({ s, t: rnd() }); }
  fireLight = new THREE.PointLight(0xff8a30, 0, 90, 1.6); fireLight.position.set(TOWER.x, y + 19, TOWER.z); scene.add(fireLight);
}

// ---------------- embers to collect ----------------
const EMBERS = [{ x: RUINS.x, z: RUINS.z, y: 1.9, where: 'the old stone circle' }, { x: -30.5, z: -4, y: 1.2, where: 'the lake shore' }, { x: HILL.x, z: HILL.z, y: 1.3, where: 'the top of the hill' }];
function buildEmbers() {
  for (const e of EMBERS) {
    const g = new THREE.Group(); g.position.set(e.x, height(e.x, e.z) + e.y, e.z);
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.32), new THREE.MeshStandardMaterial({ color: 0xff8a2a, emissive: 0xff5a00, emissiveIntensity: 3, roughness: 0.2 }));
    gem.scale.y = 1.5; g.add(gem, sprite(0xff8a2a, 2.6, 0.7));
    const light = new THREE.PointLight(0xff7a20, 12, 14, 1.8); g.add(light);
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.3, 30, 12, 1, true), new THREE.MeshBasicMaterial({ color: 0xff9a40, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    beam.position.y = 15; g.add(beam);
    scene.add(g); e.g = g; e.gem = gem; e.taken = false;
  }
}

// ---------------- hero ----------------
const hero = { x: START.x, z: START.z, h: Math.PI, speed: 0 };
let heroObj, mixer, acts = {}, cur;
function buildHero(m) {
  heroObj = new THREE.Group();
  m.scene.traverse(o => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; o.frustumCulled = false; } });
  heroObj.add(m.scene); scene.add(heroObj);
  mixer = new THREE.AnimationMixer(m.scene);
  for (const c of m.animations) acts[c.name] = mixer.clipAction(c);
  for (const n of ['Idle', 'Walk', 'Run']) { acts[n].play(); acts[n].weight = n === 'Idle' ? 1 : 0; }
}

// ---------------- light and sky ----------------
let sun, sunDir;
async function buildSky() {
  const hdr = await new HDRLoader(manager).loadAsync('assets/sky.hdr');
  // find the sun in the photograph so that shadows agree with the sky
  const { data, width, height: h } = hdr.image; let best = -1, bx = 0, by = 0;
  const half = data instanceof Uint16Array;
  for (let y = 0; y < h; y++) for (let x = 0; x < width; x++) { const i = (y * width + x) * 4; const v = half ? THREE.DataUtils.fromHalfFloat(data[i + 1]) : data[i + 1]; if (v > best) { best = v; bx = x; by = y; } }
  const phi = (bx / width - 0.5) * Math.PI * 2, theta = (by / h) * Math.PI;
  sunDir = new THREE.Vector3(Math.sin(theta) * Math.cos(phi), Math.cos(theta), Math.sin(theta) * Math.sin(phi));
  sunDir.y = Math.max(sunDir.y, 0.36); sunDir.normalize();
  hdr.mapping = THREE.EquirectangularReflectionMapping;
  scene.environment = hdr; scene.background = hdr; scene.environmentIntensity = 0.75; scene.backgroundIntensity = 0.85;
  sun = new THREE.DirectionalLight(0xffd2a0, 3.4);
  sun.castShadow = true; sun.shadow.mapSize.setScalar(low ? 1024 : 3072);
  Object.assign(sun.shadow.camera, { left: -38, right: 38, top: 38, bottom: -38, near: 1, far: 220 });
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.05;
  scene.add(sun, sun.target);
}

// ---------------- sound (made in code) ----------------
let AC, master;
function audio() {
  if (AC) return; AC = new AudioContext(); master = AC.createGain(); master.gain.value = 0.5; master.connect(AC.destination);
  const buf = AC.createBuffer(1, AC.sampleRate * 4, AC.sampleRate), d = buf.getChannelData(0); let last = 0;
  for (let i = 0; i < d.length; i++) { last = (last + (Math.random() * 2 - 1) * 0.04) / 1.01; d[i] = last * 2.5; }
  const src = AC.createBufferSource(); src.buffer = buf; src.loop = true; const f = AC.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 500; const g = AC.createGain(); g.gain.value = 0.35; src.connect(f).connect(g).connect(master); src.start();
}
function tone(freq, t0, dur, type = 'sine', vol = 0.2, to) { if (!AC) return; const o = AC.createOscillator(), g = AC.createGain(), t = AC.currentTime + t0; o.type = type; o.frequency.setValueAtTime(freq, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur); o.connect(g).connect(master); o.start(t); o.stop(t + dur); }

// ---------------- input ----------------
const keys = {}, stick = { x: 0, y: 0, id: null, ox: 0, oy: 0 }, look = { id: null, x: 0, y: 0 };
let yaw = 0, pitch = 0.22, state = 'load', dist = 6;
addEventListener('keydown', e => { keys[e.code] = true; if (e.code === 'KeyE') interact(); if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault(); });
addEventListener('keyup', e => { keys[e.code] = false; });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
const canvas = $('c');
canvas.addEventListener('pointerdown', e => {
  canvas.setPointerCapture(e.pointerId);
  if (e.pointerType === 'touch' && e.clientX < innerWidth * 0.45 && stick.id === null) Object.assign(stick, { id: e.pointerId, ox: e.clientX, oy: e.clientY, x: 0, y: 0 });
  else Object.assign(look, { id: e.pointerId, x: e.clientX, y: e.clientY });
});
canvas.addEventListener('pointermove', e => {
  if (e.pointerId === stick.id) { stick.x = Math.max(-1, Math.min(1, (e.clientX - stick.ox) / 60)); stick.y = Math.max(-1, Math.min(1, (e.clientY - stick.oy) / 60)); }
  else if (e.pointerId === look.id) { yaw -= (e.clientX - look.x) * 0.0055; pitch = Math.max(-0.12, Math.min(0.9, pitch + (e.clientY - look.y) * 0.004)); look.x = e.clientX; look.y = e.clientY; }
});
for (const ev of ['pointerup', 'pointercancel']) canvas.addEventListener(ev, e => { if (e.pointerId === stick.id) { stick.id = null; stick.x = stick.y = 0; } if (e.pointerId === look.id) look.id = null; });
addEventListener('wheel', e => { dist = Math.max(3.5, Math.min(11, dist + Math.sign(e.deltaY) * 0.6)); }, { passive: true });
$('act').addEventListener('pointerdown', e => { e.preventDefault(); interact(); });

// ---------------- quest ----------------
let got = 0, lit = false, sayT = 0, time = 0, near = null;
function say(text, secs = 5) { $('say').textContent = text; $('say').classList.add('on'); sayT = secs; }
function target() {
  if (lit) return null;
  if (got === 3) return { x: TOWER.x, z: TOWER.z + 5, label: 'Light the beacon tower' };
  let best = null, bd = 1e9;
  for (const e of EMBERS) if (!e.taken) { const d = Math.hypot(e.x - hero.x, e.z - hero.z); if (d < bd) { bd = d; best = e; } }
  return { x: best.x, z: best.z, label: `Find the ember at ${best.where}` };
}
function interact() {
  if (state !== 'play' || !near) return;
  if (near === 'tower') {
    lit = true; fire.visible = true; near = null;
    [262, 330, 392, 523, 659].forEach((f, i) => tone(f, i * 0.16, 1.8, 'triangle', 0.16));
    say('The beacon burns again. The valley is awake.', 7);
    setTimeout(() => { $('end').hidden = false; $('endT').textContent = `You relit the beacon in ${Math.floor(time / 60)}:${String(Math.floor(time % 60)).padStart(2, '0')}.`; }, 5000);
  } else {
    near.taken = true; near.g.visible = false; got++; near = null;
    tone(660, 0, 0.5, 'sine', 0.2, 1320); tone(990, 0.12, 0.7, 'sine', 0.14);
    say(got < 3 ? `Ember ${got} of 3. ${3 - got} more.` : 'All three embers. Take them to the tower at the north end of the valley.', 6);
  }
}
function begin() {
  audio(); $('title').hidden = true; $('hud').hidden = false; state = 'play';
  say('The beacon of the vale has gone dark. Three embers can wake it. Follow the light.', 8);
}
$('start').addEventListener('click', begin);
$('again').addEventListener('click', () => location.reload());
$('more').addEventListener('click', () => { $('end').hidden = true; });

// ---------------- loop ----------------
const camPos = new THREE.Vector3(), camAim = new THREE.Vector3();
let last = performance.now(), stepT = 0, speedShown = 0;
function update(dt) {
  wind.value += dt; if (water) water.material.uniforms.time.value += dt * 0.5;
  let fx = 0, fz = 0;
  if (state === 'play') {
    time += dt;
    fx = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0) + stick.x;
    fz = (keys.KeyS || keys.ArrowDown ? 1 : 0) - (keys.KeyW || keys.ArrowUp ? 1 : 0) + stick.y;
  }
  const mag = Math.min(1, Math.hypot(fx, fz));
  const run = keys.ShiftLeft || keys.ShiftRight || Math.hypot(stick.x, stick.y) > 0.92;
  const want = mag > 0.12 ? (run ? 6.2 : 2.1 * Math.max(0.6, mag)) : 0;
  hero.speed += (want - hero.speed) * Math.min(1, dt * 8);
  if (mag > 0.12) {
    const dir = Math.atan2(fx, fz) + yaw;
    let d = dir - hero.h; d = Math.atan2(Math.sin(d), Math.cos(d)); hero.h += d * Math.min(1, dt * 10);
  }
  let nx = hero.x + Math.sin(hero.h) * hero.speed * dt, nz = hero.z + Math.cos(hero.h) * hero.speed * dt;
  for (const c of colliders) { const dx = nx - c.x, dz = nz - c.z, d = Math.hypot(dx, dz), min = c.r + 0.35; if (d < min && d > 1e-4) { nx = c.x + dx / d * min; nz = c.z + dz / d * min; } }
  const r = Math.hypot(nx, nz); if (r > 116) { nx *= 116 / r; nz *= 116 / r; }
  if (height(nx, nz) > WATER_Y - 0.25) { hero.x = nx; hero.z = nz; }
  const hy = height(hero.x, hero.z);
  heroObj.position.set(hero.x, hy, hero.z); heroObj.rotation.y = hero.h + Math.PI; // the model faces -z
  const s = hero.speed, w = smooth(0.1, 1.4, s), r2 = smooth(2.4, 5.2, s);
  acts.Idle.weight = 1 - w; acts.Walk.weight = w * (1 - r2); acts.Run.weight = w * r2;
  acts.Walk.timeScale = Math.max(0.7, s / 1.7); acts.Run.timeScale = Math.max(0.8, s / 5.4);
  mixer.update(dt);
  if (s > 0.8) { stepT += dt * (s > 3.5 ? 2.9 : 1.9); if (stepT > 1) { stepT = 0; tone(90 + Math.random() * 30, 0, 0.09, 'triangle', 0.09, 45); } }

  near = null;
  if (state === 'play' && !lit) {
    for (const e of EMBERS) if (!e.taken && Math.hypot(e.x - hero.x, e.z - hero.z) < 3.2) near = e;
    if (got === 3 && Math.hypot(TOWER.x - hero.x, TOWER.z - hero.z) < 7.5) near = 'tower';
  }
  $('act').hidden = !near; if (near) $('act').textContent = (touch ? '' : 'E · ') + (near === 'tower' ? 'Light the beacon' : 'Take the ember');
  for (const e of EMBERS) if (!e.taken) { e.gem.rotation.y += dt * 1.4; e.gem.position.y = Math.sin(wind.value * 2) * 0.12; }
  if (lit) {
    for (const f of flames) { f.t += dt * (0.9 + f.t * 0.2); if (f.t > 1) f.t -= 1; const k = f.t, a = f.s.id * 2.4; f.s.position.set(Math.sin(a + wind.value * 2) * 1.7 * (1 - k), k * 6, Math.cos(a) * 1.7 * (1 - k)); f.s.scale.setScalar(3.2 * (1 - k) + 0.4); f.s.material.opacity = 1 - k; }
    fireLight.intensity = 500 + Math.sin(wind.value * 17) * 80;
  }
  if (sayT > 0 && (sayT -= dt) <= 0) $('say').classList.remove('on');

  if (state === 'title') yaw = Math.sin(wind.value * 0.06) * 0.5;
  // camera: behind the hero, never below the ground
  const aim = _p.set(hero.x, hy + 1.45, hero.z);
  camAim.lerp(aim, Math.min(1, dt * 12));
  const cp = Math.cos(pitch), wantPos = _s.set(camAim.x + Math.sin(yaw) * cp * dist, camAim.y + Math.sin(pitch) * dist, camAim.z + Math.cos(yaw) * cp * dist);
  // pull the camera in front of any rock, pillar or wall between it and the hero
  blocked: for (let k = 0.3; k <= 1.001; k += 0.07) {
    const px = camAim.x + (wantPos.x - camAim.x) * k, pz = camAim.z + (wantPos.z - camAim.z) * k;
    for (const c of colliders) if (c.r > 0.75 && Math.hypot(px - c.x, pz - c.z) < c.r * 1.3 + 0.2) { wantPos.lerpVectors(camAim, wantPos, Math.max(0.25, k - 0.1)); break blocked; }
  }
  wantPos.y = Math.max(wantPos.y, height(wantPos.x, wantPos.z) + 0.6, WATER_Y + 0.5);
  camPos.lerp(wantPos, Math.min(1, dt * 10));
  camera.position.copy(camPos); camera.lookAt(camAim.x, camAim.y + 0.1, camAim.z);
  sun.target.position.set(hero.x, hy, hero.z); sun.position.copy(sun.target.position).addScaledVector(sunDir, 110);

  const t = state === 'play' ? target() : null;
  $('goal').textContent = t ? t.label : lit ? 'The valley is yours to walk' : '';
  $('count').textContent = `Embers ${got} / 3`;
  if (t) {
    const d = Math.hypot(t.x - hero.x, t.z - hero.z);
    let rel = Math.atan2(t.x - hero.x, t.z - hero.z) - (yaw + Math.PI); rel = Math.atan2(Math.sin(rel), Math.cos(rel));
    $('arrow').style.transform = `rotate(${-rel}rad)`; $('dist').textContent = Math.round(d) + ' m';
  }
  $('way').hidden = !t;
}
function frame(now) {
  requestAnimationFrame(frame);
  if (window.__vale && window.__vale.hold) return;
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  update(dt); composer.render();
}

(async () => {
  await buildSky();
  const [h, grass, rock1, rock2, rock3, fw, fy] = await Promise.all(['hero.glb', 'grass.glb', 'rock1.glb', 'rock2.glb', 'rock3.glb', 'flower_white.glb', 'flower_yellow.glb'].map(gltf));
  for (let i = 0; i < 100 && !Object.values(T).every(t => t.image && t.image.width); i++) await new Promise(r => setTimeout(r, 100));
  $('load').textContent = 'Growing the forest…'; await new Promise(r => setTimeout(r, 30));
  buildTerrain(); buildNature({ grass, rock1, rock2, rock3, fw, fy }); buildRuins(); buildEmbers(); buildWater(sunDir); buildHero(h);
  camAim.set(hero.x, height(hero.x, hero.z) + 1.45, hero.z); camPos.set(hero.x, camAim.y + 1.4, hero.z + 6);
  state = 'title'; $('load').hidden = true; $('start').hidden = false;
  requestAnimationFrame(frame);
  window.__vale = {
    hold: false, hero, EMBERS, get state() { return state; }, get got() { return got; }, get lit() { return lit; },
    go(x, z, y, p = 0.2, d = 6) { hero.x = x; hero.z = z; yaw = y; hero.h = y + Math.PI; pitch = p; dist = d; camAim.set(x, height(x, z) + 1.45, z); },
    step(n = 1, dt = 0.05) { for (let i = 0; i < n; i++) update(dt); composer.render(); },
    interact, info: () => ({ ...renderer.info.render, geos: renderer.info.memory.geometries }),
  };
})().catch(e => { console.error(e); $('load').textContent = 'The download was interrupted. Tap here to try again.'; $('load').style.cursor = 'pointer'; $('load').onclick = () => location.reload(); });
