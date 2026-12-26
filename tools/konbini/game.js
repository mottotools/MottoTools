(() => {
'use strict';
const THREE = window.THREE;
const { GLTFLoader, mergeGeometries } = window.ThreeAddons;


const msg = document.getElementById('msg');

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xdfe7e4);
const hemi = new THREE.HemisphereLight(0xffffff, 0x998877, 2.2);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffffff, 0.8);
sun.position.set(3, 8, 5);
scene.add(sun);

// 店員の目線（レジの後ろ）
const camera = new THREE.PerspectiveCamera(75, innerWidth / innerHeight, 0.05, 100);
camera.position.set(4.6, 1.68, 1.25);
camera.rotation.order = 'YXZ';
camera.rotation.set(-0.15, Math.PI / 2, 0);

const doors = [];
const helperModel = [];  // バイト（左のレジの後ろに立つ）
const HIRE_COST = 100000;
const worker = new THREE.Group();
const WORKER_HOME = [4.5, 2.29];
const job = { group: worker, path: [], pause: 0 };  // バイトの品出し
const MAX_STAFF = 3;
let mustServe = false, workerStocked = 0, ordered = 0;
let money = 0, hired = 0;  // hired = 雇っている人数
const inv = {};  // 倉庫の在庫
let orders = [];  // 配達待ち
try {
  const save = JSON.parse(localStorage.getItem('konbini-save'));
  if (save) {
    money = save.money;
    hired = Math.min(MAX_STAFF, Number(save.hired) || 0);
    Object.assign(inv, save.inv);
    orders = save.orders || [];
  }
} catch {}
let ready = false;

function addStore(gltf) {
  const store = gltf.scene;

  // 店の中心を原点に合わせる
  store.position.set(-6, 0, 5);

  store.traverse(obj => {
    // 自分が店員なので、店員モデルは隠す
    if (obj.name.startsWith('clerk')) { obj.visible = false; }

    if (obj.name === 'door_glass') doors.push(obj);

    // ガラスは半透明にする
    if (obj.isMesh && (obj.name + obj.parent.name).includes('glass')) {
      obj.material = obj.material.clone();
      obj.material.transparent = true;
      obj.material.opacity = 0.25;
      obj.material.depthWrite = false;
    }
  });

  scene.add(store);

  // バイトは手足が動く人形にする
  dressStaff(worker);
  worker.position.set(WORKER_HOME[0], 0, WORKER_HOME[1]);
  worker.rotation.y = Math.PI;
  scene.add(worker);

  // 奥の壁を、出入口つきの壁に作り直す
  store.traverse(o => { if (o.name === 'wall_wall' || o.name.startsWith('backroom')) o.visible = false; });
  buildBackroom();

  workers.push(makeWorker(worker, [4.5, 2.29], Math.PI, [[4.5, -1.95], [1.9, -1.95], [1.9, 3.4]]));
  [-5.9, -6.7].forEach(z => {
    const g = dressStaff(new THREE.Group());
    g.position.set(3.4, 0, z);
    scene.add(g);
    workers.push(makeWorker(g, [3.4, z], 0, [[5.35, z], [5.35, -4.6], [4.6, -3.7], [1.9, -3.7], [1.9, 3.4]]));
  });
  workers[1].group.rotation.y = workers[2].group.rotation.y = 0;
  showStaff();
  msg.textContent = '開店！ もうすぐお客さんが来るよ。';
  ready = true;
  render();
}

// 店と店員の3Dモデル（このHTMLに埋め込み）
const bytes = Uint8Array.from(atob(MODEL), c => c.charCodeAt(0));
new GLTFLoader().parse(bytes.buffer, '', addStore, () => {
  msg.textContent = 'お店を読み込めなかったよ。ページを再読み込みしてね。';
});

// ドラッグで見回す
let last = null;
const canvas = renderer.domElement;
canvas.addEventListener('pointerdown', e => {
  last = [e.clientX, e.clientY];
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', e => {
  if (!last) return;
  camera.rotation.y += (e.clientX - last[0]) * 0.004;
  camera.rotation.x = THREE.MathUtils.clamp(
    camera.rotation.x + (e.clientY - last[1]) * 0.004, -1.2, 1.2);
  last = [e.clientX, e.clientY];
});
canvas.addEventListener('pointerup', () => last = null);
canvas.addEventListener('pointercancel', () => last = null);

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});
// ---- ここからレジの仕事 ----
let audio = null;
addEventListener('pointerdown', () => {  // ブラウザは操作の後でないと音を出せない
  audio ??= new AudioContext();
  audio.resume();
});
function tone(freq, length = 0.08, delay = 0, type = 'square') {
  if (!audio) return;
  const osc = audio.createOscillator(), gain = audio.createGain();
  const t = audio.currentTime + delay;
  osc.type = type;
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(0.12, t);
  gain.gain.exponentialRampToValueAtTime(0.001, t + length);
  osc.connect(gain).connect(audio.destination);
  osc.start(t);
  osc.stop(t + length);
}
const sounds = {
  beep: () => tone(1760, 0.1),
  cash: () => { tone(1320, 0.12, 0, 'triangle'); tone(2090, 0.35, 0.1, 'triangle'); },
  wrong: () => tone(160, 0.3, 0, 'sawtooth'),
  place: () => tone(520, 0.07, 0, 'sine')
};
const PRODUCTS = [  // 架空の税込価格 [名前, 値段, 色, 売り場]
  ['おにぎり',138,0xf4f4ee,'chilled'],['サンドイッチ',298,0xf1dc9c,'chilled'],
  ['お弁当',548,0x8a4b2d,'chilled'],['プリン',168,0xf2c14e,'chilled'],
  ['お茶',151,0x5d9b46,'drink'],['コーヒー',127,0x4a2f20,'drink'],
  ['アイス',183,0xf2a7c3,'ice'],
  ['パン',159,0xc98a4b,'shelf'],['カップ麺',214,0xd9493a,'shelf'],['ポテチ',162,0xf08c2e,'shelf'],
  ['チョコ',118,0x7a3b52,'shelf'],['ティッシュ',98,0x6fb7d9,'shelf']
];
const COINS = [10000,5000,1000,500,100,50,10,5,1];
const ui = document.getElementById('game');
const yen = n => n.toLocaleString('ja-JP') + '円';
const rand = n => Math.floor(Math.random() * n);

function block(parent, w, h, d, color, x, y, z) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d),
    new THREE.MeshStandardMaterial({ color }));
  m.position.set(x, y, z);
  parent.add(m);
  return m;
}

// 人を1人作る（+X が正面）。手足は付け根を中心に振れる
function makePerson(shirt, pants, hair) {
  const g = new THREE.Group();
  g.limbs = [];
  const limb = (y, z, swing, parts) => {
    const pivot = new THREE.Group();
    pivot.position.set(0, y, z);
    parts.forEach(([w, h, d, color, py]) => block(pivot, w, h, d, color, 0, py, 0));
    g.add(pivot);
    g.limbs.push({ pivot, swing });
  };
  for (const [z, swing] of [[-0.1, 1], [0.1, -1]]) limb(0.82, z, swing, [[0.15, 0.82, 0.14, pants, -0.41]]);
  for (const [z, swing] of [[-0.26, -1], [0.26, 1]]) {
    limb(1.38, z, swing, [[0.12, 0.3, 0.1, shirt, -0.13], [0.1, 0.26, 0.09, 0xf0c4a0, -0.41]]);
  }
  block(g, 0.24, 0.62, 0.42, shirt, 0, 1.11, 0);
  block(g, 0.27, 0.29, 0.28, 0xf0c4a0, 0, 1.58, 0);
  block(g, 0.29, 0.09, 0.3, hair, -0.01, 1.76, 0);
  for (const z of [-0.065, 0.065]) block(g, 0.01, 0.035, 0.035, 0x222222, 0.14, 1.61, z);
  return g;
}
function makeCustomer() {
  const color = new THREE.Color().setHSL(Math.random(), 0.5, 0.45);
  return makePerson(color, 0x3a3f55, [0x2b1d16, 0x6b4a2b, 0x888888][rand(3)]);
}
function dressStaff(g) {  // 緑の制服と名札
  const p = makePerson(0x1e8c78, 0x282a37, 0x32231c);
  block(p, 0.012, 0.06, 0.42, 0xf7f5ee, 0.122, 1.17, 0);
  block(p, 0.012, 0.03, 0.42, 0xeb8c28, 0.123, 1.125, 0);
  block(p, 0.014, 0.05, 0.09, 0xf7f5ee, 0.124, 1.3, 0.1);
  g.add(...p.children);
  g.limbs = p.limbs;
  return g;
}

const goods = new THREE.Group();
scene.add(goods);

const PLAYER_SPOT = [2.9, 1.25];  // 自分のレジの前
const HELPER_SPOT = [2.9, 2.2];   // 一番左のレジ（バイト）の前
const QUEUE = [[2.9, 0.3], [2.9, -0.65], [2.9, -1.6], [2.1, -1.85]];  // 順番待ち
let helper = null, helperTime = 0, helperServed = 0;
const customers = [], queue = [];
let current = null;  // 会計中のお客さん
let cart = [], scanned = 0, total = 0, paid = 0;
let change = [], served = 0, miss = 0, wait = 1.5, state = 'empty', paused = false;
let calcOpen = false, num = '0', acc = null, op = null, fresh = true, note = '';

// 右側のレジの当たり判定（見えない箱）
const register = block(scene, 0.55, 0.65, 0.48, 0xffffff, 3.62, 1.3, 0.49);
register.visible = false;

// ---- 商品の陳列 ----
// spot = 立つ場所までの道順（手前の通路 z=3.4 から）と向き
const stock = new THREE.Group();
scene.add(stock);
// ---- 商品の形とラベル ----
// 1商品 = 1つの形 + 1枚の絵（上がラベル、下の帯が色見本）なので軽い
function makeModel([name, , base]) {
  const hex = n => '#' + n.toString(16).padStart(6, '0');
  const colors = [base, 0xf7f5ee, 0x18201c, 0xc83c32, 0x5f9a3c, 0xf0c93e, 0xb9c0c4, 0x9a5a2a];
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const g = canvas.getContext('2d');
  g.fillStyle = hex(base);
  g.fillRect(0, 0, 256, 192);
  colors.forEach((c, i) => { g.fillStyle = hex(c); g.fillRect(i * 32, 192, 32, 64); });
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  for (const x of [64, 192]) {  // 丸い容器でも読めるように2か所に書く
    g.fillStyle = '#fff';
    g.fillRect(x - 46, 52, 92, 88);
    g.fillStyle = hex(base);
    g.fillRect(x - 46, 52, 92, 12);
    g.fillStyle = '#18201c';
    g.font = 'bold 26px sans-serif';
    g.fillText(name, x, 100, 86);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;

  const parts = [];
  const add = geo => parts.push(geo.index ? geo.toNonIndexed() : geo);
  // 単色の部品（c は色見本の番号）
  const solid = (geo, c, x = 0, y = 0, z = 0) => {
    const uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (c * 32 + 16) / 256, 0.12);
    add(geo.translate(x, y, z));
  };
  // ラベルを貼る部品（half = 絵の左半分だけ使う）
  const label = (geo, x = 0, y = 0, z = 0, half = false) => {
    const uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, uv.getX(i) * (half ? 0.5 : 1), 0.25 + uv.getY(i) * 0.75);
    }
    add(geo.translate(x, y, z));
  };
  const front = (w, h, x, y) => label(new THREE.PlaneGeometry(w, h).rotateY(Math.PI / 2), x, y, 0, true);
  const box = (d, h, w, c, x, y, z = 0) => solid(new THREE.BoxGeometry(d, h, w), c, x, y, z);
  const tube = (rt, rb, h, c, y) => solid(new THREE.CylinderGeometry(rt, rb, h, 16), c, 0, y, 0);
  const wrap = (rt, rb, h, y) => label(new THREE.CylinderGeometry(rt, rb, h, 16, 1, true), 0, y, 0);
  const ball = (r, c, x, y, z, sy = 1) =>
    solid(new THREE.SphereGeometry(r, 10, 8).scale(1, sy, 1), c, x, y, z);
  const wedge = (points, depth, c) => {
    const shape = new THREE.Shape(points.map(([a, b]) => new THREE.Vector2(a, b)));
    solid(new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false })
      .rotateY(Math.PI / 2).translate(-depth / 2, 0, 0), c);
  };

  if (name === 'おにぎり') {
    wedge([[-0.075, 0], [0.075, 0], [0.012, 0.128], [-0.012, 0.128]], 0.055, 1);
    box(0.06, 0.055, 0.07, 2, 0, 0.028);
    front(0.052, 0.035, 0.029, 0.075);
  } else if (name === 'サンドイッチ') {
    wedge([[-0.08, 0], [0.08, 0], [-0.08, 0.135]], 0.075, 0);
    [[4, 0.028], [3, 0.043], [5, 0.058]].forEach(([c, y]) => box(0.004, 0.012, 0.09, c, 0.039, y, 0.022));
    front(0.07, 0.04, 0.043, 0.085);
  } else if (name === 'お弁当') {
    box(0.16, 0.035, 0.19, 2, 0, 0.018);
    box(0.13, 0.014, 0.085, 1, 0, 0.042, 0.043);
    ball(0.012, 3, 0, 0.052, 0.043);
    ball(0.024, 7, -0.03, 0.048, -0.05, 0.7);
    ball(0.024, 7, 0.02, 0.048, -0.06, 0.7);
    box(0.04, 0.02, 0.04, 5, 0.035, 0.045, -0.018);
    ball(0.018, 4, -0.035, 0.045, -0.008, 0.6);
    front(0.12, 0.033, 0.081, 0.018);
  } else if (name === 'プリン') {
    tube(0.043, 0.056, 0.075, 5, 0.038);
    tube(0.041, 0.043, 0.012, 7, 0.081);
    tube(0.047, 0.047, 0.005, 6, 0.09);
    wrap(0.049, 0.055, 0.04, 0.036);
  } else if (name === 'お茶') {
    tube(0.037, 0.037, 0.17, 4, 0.085);
    wrap(0.0385, 0.0385, 0.085, 0.085);
    tube(0.015, 0.037, 0.04, 4, 0.19);
    tube(0.015, 0.015, 0.014, 4, 0.217);
    tube(0.018, 0.018, 0.018, 1, 0.233);
  } else if (name === 'コーヒー') {
    tube(0.034, 0.034, 0.125, 6, 0.063);
    wrap(0.0352, 0.0352, 0.105, 0.063);
    tube(0.028, 0.034, 0.012, 6, 0.131);
  } else if (name === 'アイス') {
    tube(0.06, 0.048, 0.062, 1, 0.031);
    wrap(0.058, 0.051, 0.046, 0.031);
    tube(0.064, 0.064, 0.012, 0, 0.068);
  } else if (name === 'パン') {
    ball(0.07, 7, 0, 0.042, 0, 0.6);
    box(0.012, 0.025, 0.03, 1, 0, 0.04, 0.082);
    front(0.085, 0.042, 0.073, 0.042);
  } else if (name === 'カップ麺') {
    tube(0.064, 0.048, 0.115, 1, 0.058);
    wrap(0.0635, 0.052, 0.09, 0.058);
    tube(0.067, 0.067, 0.008, 6, 0.119);
  } else if (name === 'ポテチ') {
    const bag = new THREE.BoxGeometry(0.07, 0.18, 0.14, 1, 8, 1);
    const v = bag.attributes.position;  // 上下をつぶして袋の形にする
    for (let i = 0; i < v.count; i++) v.setX(i, v.getX(i) * (1 - 0.88 * Math.abs(v.getY(i) / 0.09) ** 3));
    bag.computeVertexNormals();
    solid(bag, 0, 0, 0.09, 0);
    box(0.01, 0.012, 0.14, 6, 0, 0.183);
    front(0.11, 0.075, 0.037, 0.09);
  } else if (name === 'チョコ') {
    box(0.028, 0.085, 0.15, 0, 0, 0.043);
    box(0.03, 0.012, 0.152, 5, 0, 0.074);
    front(0.11, 0.052, 0.016, 0.036);
  } else {  // ティッシュ
    box(0.12, 0.07, 0.165, 0, 0, 0.035);
    box(0.045, 0.002, 0.08, 2, 0, 0.071);
    solid(new THREE.ConeGeometry(0.028, 0.05, 5).scale(0.5, 1, 1.3), 1, 0, 0.096, 0);
    front(0.13, 0.055, 0.061, 0.035);
  }

  return {
    geometry: mergeGeometries(parts),
    material: new THREE.MeshStandardMaterial({ map: texture, side: THREE.DoubleSide, roughness: 0.45 })
  };
}

const models = new Map(PRODUCTS.map(p => [p, makeModel(p)]));
const byKind = kind => PRODUCTS.filter(p => p[3] === kind);

function productMesh(product) {
  const { geometry, material } = models.get(product);
  return new THREE.Mesh(geometry, material);
}

function put(product, x, y, z, turn, spot) {
  const m = productMesh(product);
  m.position.set(x, y, z);
  m.rotation.y = turn;  // ラベルを通路側に向ける
  m.userData = { product, spot };
  stock.add(m);
}

// 中央の棚（3列 × 両面 × 4段）
const shelfItems = byKind('shelf');
[-3, -1.05, 0.9].forEach((gx, g) => {
  for (const side of [-1, 1]) {
    [0.175, 0.505, 0.815, 1.105].forEach((y, level) => {
      for (let i = 0; i < 18; i++) {
        const z = 2.4 - i * 0.2;
        const product = shelfItems[(g * 2 + level + (side > 0 ? 1 : 0) + Math.floor(i / 6)) % shelfItems.length];
        const lane = gx + side * 0.975;
        put(product, gx + side * 0.24, y, z, side > 0 ? 0 : Math.PI,
          { route: [[lane, 3.4], [lane, z]], face: side > 0 ? Math.PI : 0 });
      }
    });
  }
});

// 左の冷蔵ケース
const chilled = byKind('chilled');
[0.475, 0.845, 1.205, 1.545].forEach((y, level) => {
  for (let i = 0; i < 30; i++) {
    const z = 3.0 - i * 0.22;
    put(chilled[(level + Math.floor(i / 8)) % chilled.length], -5.4, y, z, 0,
      { route: [[-4.2, 3.4], [-4.2, z]], face: Math.PI });
  }
});

// 奥の飲み物冷蔵庫
const drinks = byKind('drink');
[0.318, 0.698, 1.078, 1.458].forEach((y, level) => {
  for (let i = 0; i < 48; i++) {
    const x = -5 + i * 0.175;
    put(drinks[(level + Math.floor(i / 8)) % drinks.length], x, y, -4.48, -Math.PI / 2,
      { route: [[1.9, 3.4], [1.9, -3.7], [Math.min(x, 1.9), -3.7]], face: Math.PI / 2 });
  }
});

// アイスケース
const ice = byKind('ice')[0];
[[-2.2, -2.025], [-0.4, -0.075]].forEach(([cx, lane]) => {
  for (let i = 0; i < 6; i++) for (let j = 0; j < 3; j++) {
    put(ice, cx - 0.5 + i * 0.2, 0.47, -2.5 - j * 0.2, -Math.PI / 2,
      { route: [[lane, 3.4], [lane, -1.9], [cx, -1.9]], face: Math.PI / 2 });
  }
});

// ---- お客さんの行動 ----
function walk(c, points, done) {
  c.path = points.map(([x, z]) => new THREE.Vector3(x, 0, z));
  c.arrived = done;
}

function lineUp(c, index) {
  const [x, z] = QUEUE[Math.min(index, QUEUE.length - 1)];
  walk(c, [[2.1, z], [x, z]], () => c.group.rotation.y = 0);
}

function shop(c, i) {
  if (i === c.items.length) {  // 買い物が終わったら順番待ち
    queue.push(c);
    const [x, z] = QUEUE[Math.min(queue.length - 1, QUEUE.length - 1)];
    walk(c, [[2.9, 3.4], [2.1, 3.4], [2.1, z], [x, z]], () => c.group.rotation.y = 0);
    return;
  }
  const { route, face } = c.items[i].userData.spot;
  walk(c, route, () => {
    c.group.rotation.y = face;
    c.pause = 1.5 + Math.random() * 2;  // 棚の前で迷う
    c.afterPause = () => {
      c.items[i].visible = false;
      const back = route.slice(0, -1).reverse();
      if (back.length) walk(c, back, () => shop(c, i + 1));
      else shop(c, i + 1);
    };
  });
}

function spawn() {
  const free = stock.children.filter(m => !m.userData.taken);
  if (!free.length) return;  // 棚が全部空なら来ない
  const count = Math.min(1 + rand(4), free.length);
  const items = [];
  while (items.length < count) {  // 商品の種類を選んでから、棚の1個を選ぶ
    const left = free.filter(m => !m.userData.taken);
    const kinds = [...new Set(left.map(m => m.userData.product))];
    const kind = kinds[rand(kinds.length)];
    const same = left.filter(m => m.userData.product === kind);
    const item = same[rand(same.length)];
    item.userData.taken = true;
    items.push(item);
  }
  const c = { group: makeCustomer(), items, path: [], pause: 0 };
  c.group.position.set(2.9, 0, 6.2);
  scene.add(c.group);
  customers.push(c);
  walk(c, [[2.9, 3.4]], () => shop(c, 0));
}

function startService(c) {
  current = c;
  cart = c.items.map(m => m.userData.product);
  scanned = 0; total = 0; paid = 0; change = []; note = ''; state = 'scan';
  num = '0'; acc = null; op = null; fresh = true;
  cart.forEach((p, n) => {
    const item = productMesh(p);
    item.position.set(3.55, 1.005, 1.13 + n * 0.17);
    item.userData.product = p;
    goods.add(item);
  });
  msg.textContent = 'いらっしゃいませ！ 商品をクリックしてスキャン！';
  render();
}

function leave(c, z) {
  walk(c, [[2.1, z], [2.1, 3.4], [3.8, 4.6], [3.8, 6.3]], () => {
    scene.remove(c.group);
    c.group.traverse(o => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
    c.items.forEach(m => m.userData.sold = true);  // 品出しするまで空のまま
    customers.splice(customers.indexOf(c), 1);
  });
}

// 列の先頭を、空いているレジへ
function nextInLine() {
  const c = queue.shift();
  queue.forEach((q, i) => lineUp(q, i));
  return c;
}

const helperGoods = new THREE.Group();
scene.add(helperGoods);

const workers = [];
function makeWorker(group, home, turn, way) {
  return { group, home, turn, way, path: [], pause: 0, busy: false };
}
function showStaff() {
  workers.forEach((w, i) => w.group.visible = i < hired);
}

// 在庫がある空き棚を1か所（最大6個）選ぶ
function findJob() {
  return emptyAreas()
    .map(area => area.filter(m => !m.userData.assigned && inv[m.userData.product[0]] > 0))
    .find(area => area.length)?.slice(0, 6);
}

function workerRestock(w, items) {
  w.busy = true;
  items.forEach(m => m.userData.assigned = true);
  const { route, face } = items[0].userData.spot;
  const way = [...w.way, ...route];
  walk(w, way, () => {
    w.group.rotation.y = face;
    w.pause = 2;  // 並べる時間
    w.afterPause = () => {
      items.forEach(m => {
        m.userData.assigned = false;
        if (restock(m)) workerStocked++;
      });
      save();
      if (stocking) showArea();
      walk(w, [...way.slice(0, -1).reverse(), w.home], () => {
        w.group.rotation.y = w.turn;
        w.busy = false;
        if (w === workers[0]) mustServe = true;  // 次はお客さんを優先
      });
    };
  });
}

function assign(dt) {
  if (!current && queue[0] && !queue[0].path.length) {
    const c = current = nextInLine();
    walk(c, [PLAYER_SPOT], () => { c.group.rotation.y = 0; startService(c); });
  }
  workers.slice(0, hired).forEach(w => move(w, dt));
  const waiting = queue[0] && !queue[0].path.length;
  // 2人目と3人目は品出し専門
  workers.slice(1, hired).forEach(w => {
    const items = !w.busy && findJob();
    if (items) workerRestock(w, items);
  });
  // 1人目はレジ担当。手が空いたら品出し
  const first = workers[0];
  if (hired && !helper && !first.busy) {
    const items = findJob();
    if (items && (!waiting || (hired === 1 && items.length >= 6 && !mustServe))) workerRestock(first, items);
  }
  if (hired && !helper && !first.busy && waiting) {
    mustServe = false;
    const c = helper = nextInLine();
    helperTime = 0;
    walk(c, [[2.1, 0.3], [2.1, 2.2], HELPER_SPOT], () => {
      c.group.rotation.y = 0;
      helperTime = 2 + c.items.length * 1.5;  // バイトの会計にかかる秒数
      c.items.forEach((m, n) => {
        const item = productMesh(m.userData.product);
        item.position.set(3.45, 1.005, 1.75 + n * 0.18);
        helperGoods.add(item);
      });
    });
  }
  if (helper && helperTime > 0) {
    helperTime -= dt;
    if (helperTime <= 0) {
      record(helper.items.map(m => m.userData.product));
      helperServed++;
      helperGoods.clear();
      leave(helper, 2.2);
      helper = null;
    }
  }
}

function record(products) {  // 売上と所持金
  const price = products.reduce((a, p) => a + p[1], 0);
  sales += price;
  money += price;
  served++;
  products.forEach(p => soldCount.set(p[0], (soldCount.get(p[0]) || 0) + 1));
  save();
}

function save() {
  try { localStorage.setItem('konbini-save', JSON.stringify({ money, hired, inv, orders })); } catch {}
}

function scan(item) {
  const c = item.userData.product;
  goods.remove(item);
  sounds.beep();
  total += c[1];
  scanned++;
  cart[scanned - 1] = c;  // クリックした順にレシートへ
  msg.textContent = `ピッ！ ${c[0]} ${yen(c[1])}`;
  if (!goods.children.length) {
    state = 'scanned';
    msg.textContent = '右のレジをクリックしてお会計！';
  }
  render();
}

function openRegister() {
  if (!nearRegister()) { msg.textContent = 'レジの位置に戻ってね。'; return; }
  calcOpen = true;
  if (state === 'scanned') {
    const options = [total, ...[100, 500, 1000, 5000, 10000].map(u => Math.ceil(total / u) * u)];
    paid = options[rand(options.length)];
    state = 'pay';
    msg.textContent = `お客さん「${yen(paid)}でお願いします」`;
  }
  render();
}

function press(k) {
  const calc = () => {
    const b = Number(num);
    if (op === '+') return acc + b;
    if (op === '−') return acc - b;
    if (op === '×') return acc * b;
    return b;
  };
  if (k === 'C') { num = '0'; acc = null; op = null; fresh = true; }
  else if (k === '+' || k === '−' || k === '×') {
    if (!fresh || op === null) acc = calc();
    op = k; num = String(acc); fresh = true;
  } else if (k === '=') {
    num = String(calc()); acc = null; op = null; fresh = true;
  } else {
    num = fresh || num === '0' ? String(Number(k)) : (num + k).slice(0, 9);
    fresh = false;
  }
  render();
}

function giveChange() {
  const given = change.reduce((a, b) => a + b, 0);
  const answer = paid - total;
  if (given !== answer) {
    miss++;
    sounds.wrong();
    note = given < answer ? 'お釣りが足りないよ。' : 'お釣りが多いよ。';
    render();
    return;
  }
  sounds.cash();
  record(cart);
  state = 'empty'; calcOpen = false;
  msg.textContent = 'ありがとうございました！';
  render();
  leave(current, 1.25);
  current = null;
}

function button(parent, text, onClick, main) {
  const b = document.createElement('button');
  b.textContent = text;
  b.onclick = onClick;
  if (main) b.className = 'main';
  parent.appendChild(b);
}

function box(className, html = '') {
  const d = document.createElement('div');
  d.className = className;
  d.innerHTML = html;
  ui.appendChild(d);
  return d;
}

function render() {
  const list = cart.slice(0, scanned)
    .map(c => `<li><span>${c[0]}</span><span>${yen(c[1])}</span></li>`).join('');
  ui.innerHTML = `<p id="score">接客 ${served}人、ミス ${miss}回</p><ul>${list}</ul>` +
    `<p class="big">合計 ${yen(total)}</p>`;
  if (!calcOpen) {
    button(ui, 'レジを開く', openRegister);
    return;
  }
  box('screen', Number(num).toLocaleString('ja-JP'));
  const keys = box('keys');
  ['7','8','9','C','4','5','6','×','1','2','3','−','0','00','=','+']
    .forEach(k => button(keys, k, () => press(k)));
  if (state === 'pay') {
    const given = change.reduce((a, b) => a + b, 0);
    box('', `<p>お預かり ${yen(paid)}</p><p class="big">渡すお釣り ${yen(given)}</p>` +
      (note ? `<p>${note}</p>` : ''));
    const coins = box('');
    COINS.forEach(c => button(coins, yen(c), () => { change.push(c); note = ''; render(); }));
    const actions = box('');
    button(actions, '1つ戻す', () => { change.pop(); note = ''; render(); });
    button(actions, 'お釣りを渡す', giveChange, true);
  }
  button(ui, 'レジを閉じる', () => { calcOpen = false; render(); });
}

// クリック（ドラッグと区別する）
const ray = new THREE.Raycaster();
let down = null;
renderer.domElement.addEventListener('pointerdown', e => down = [e.clientX, e.clientY]);
renderer.domElement.addEventListener('pointerup', e => {
  if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 8) return;
  ray.setFromCamera(new THREE.Vector2(
    e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2), camera);
  if (stocking) {
    const ghost = ray.intersectObjects(ghosts.children)[0];
    if (ghost) {
      const g = ghost.object;
      if (!restock(g.userData.item)) {
        $('stockMsg').textContent = 'この商品の在庫がないよ。パソコンで発注してね。';
        return;
      }
      restocked++;
      save();
      ghosts.remove(g);
      if (!ghosts.children.length) showArea();
    }
    return;
  }
  if (camera.position.distanceTo(callButton.position) < 2) {
    if (ray.intersectObject(callButton)[0]) { pressCall(); return; }
    const ball = ray.intersectObjects(standBalls.filter(b => b.visible))[0];
    if (ball) { takeBall(ball.object); return; }
  }
  if (heist && heist.phase !== 'after') {
    const hit = heist.robbers.find(r => !r.gone && ray.intersectObject(r.group, true).length);
    if (hit) { throwBall(hit); return; }
  }
  const pc = ray.intersectObject(pcBox)[0];
  if (pc && pc.distance < 2.2) { openPC(); return; }
  const item = ray.intersectObjects(goods.children)[0];
  if (item && state === 'scan' && nearRegister()) scan(item.object);
  else if (ray.intersectObject(register).length) openRegister();
});

// ---- 品出し ----
const $ = id => document.getElementById(id);
const ghosts = new THREE.Group();
scene.add(ghosts);
const ghostMat = new THREE.MeshBasicMaterial({ color: 0x2fe0b0, transparent: true, opacity: 0.55, depthTest: false });
const home = { position: camera.position.clone(), rotation: camera.rotation.clone() };
const before = { position: new THREE.Vector3(), rotation: new THREE.Euler() };
let sales = 0, day = 1, restocked = 0, stocking = false, areaIndex = 0;
const soldCount = new Map();

// 同じ通路・同じ向きの空きを1つの「売り場」にする
function emptyAreas() {
  const areas = new Map();
  stock.children.filter(m => m.userData.sold).forEach(m => {
    const { route, face } = m.userData.spot;
    const [x, z] = route[route.length - 1];
    const along = Math.abs(Math.cos(face)) > 0.5;  // 東西向きの棚かどうか
    const key = along ? `x${x}_${face}_${Math.round(z / 2)}` : `z${z}_${Math.round(m.position.x / 2)}`;
    if (!areas.has(key)) areas.set(key, []);
    areas.get(key).push(m);
  });
  return [...areas.values()];
}

function showArea() {
  ghosts.clear();
  const areas = emptyAreas();
  if (!areas.length) {
    camera.position.copy(before.position);
    camera.rotation.copy(before.rotation);
    $('stockMsg').textContent = '空いている棚はないよ！';
    return;
  }
  const items = areas[areaIndex % areas.length];
  items.forEach(m => {
    const g = new THREE.Mesh(m.geometry, ghostMat);
    g.position.copy(m.position);
    g.rotation.copy(m.rotation);
    g.renderOrder = 1;
    g.userData.item = m;
    ghosts.add(g);
  });
  // 1個目の空きの正面に立つ
  const first = items[0], { route, face } = first.userData.spot;
  const z = route[route.length - 1][1];
  const side = Math.abs(Math.cos(face)) > 0.5;
  camera.position.set(side ? route[route.length - 1][0] : first.position.x, 1.6,
    side ? first.position.z : z);
  const dist = side ? Math.abs(first.position.x - camera.position.x) : Math.abs(first.position.z - z);
  camera.rotation.set(Math.atan2(first.position.y - 1.6, dist), face - Math.PI / 2, 0);
  $('stockMsg').textContent = `${first.userData.product[0]}などが空き${items.length}個。光っている所をクリック！（在庫 ${inv[first.userData.product[0]]}個）`;
}

function restock(item) {
  const name = item.userData.product[0];
  if (!item.userData.sold || !(inv[name] > 0)) return false;
  inv[name]--;
  item.visible = true;
  item.userData.sold = item.userData.taken = false;
  sounds.place();
  return true;
}

function setStocking(value) {
  stocking = value;
  $('stockBar').hidden = !value;
  $('panel').hidden = value;
  $('toolbar').hidden = value;
  $('pad').hidden = value;
  keys.clear();
  if (value) {
    before.position.copy(camera.position);
    before.rotation.copy(camera.rotation);
    areaIndex = 0;
    showArea();
  } else {
    ghosts.clear();
    camera.position.copy(before.position);
    camera.rotation.copy(before.rotation);
  }
}
$('stockBtn').onclick = () => setStocking(true);
$('backBtn').onclick = () => setStocking(false);
$('nextBtn').onclick = () => { areaIndex++; showArea(); };
$('fillBtn').onclick = () => {
  [...ghosts.children].forEach(g => { if (restock(g.userData.item)) restocked++; });
  save();
  showArea();
};

// ---- 歩く ----
// 通れない場所 [x最小, x最大, z最小, z最大]
const WALLS = [
  [-6, -5.13, -3.55, 3.1], [-3.47, -2.53, -1.44, 2.84], [-1.52, -0.58, -1.44, 2.84], [0.43, 1.37, -1.44, 2.84],
  [-3, -1.4, -3.15, -2.3], [-1.2, 0.4, -3.15, -2.3], [-5.1, 3.3, -5, -4.19],
  [3.33, 4.17, -1.65, 3.05], [4.1, 5.0, 2.9, 3.05], [5.35, 6, -1.6, 3], [5.15, 6, 3.2, 4.7],
  [-4.8, -0.3, 4.4, 4.9], [1.75, 2.2, 4.13, 4.45],
  [3.6, 5.0, -8, -7.35], [5.5, 6, -8, -6.9]  // 机と段ボール
];
const keys = new Set();
const inArea = (x, z) =>
  (Math.abs(x) < 5.75 && z > -4.8 && z < 4.75) ||       // 店内
  (x > 5.05 && x < 5.7 && z > -5.4 && z <= -4.8) ||     // 出入口
  (x > 3.2 && x < 5.8 && z > -7.8 && z <= -5.35);       // バックヤード
const free = (x, z) => inArea(x, z) &&
  !workers.slice(0, hired).some(w => {  // バイトをすり抜けない
    const d = Math.hypot(x - w.group.position.x, z - w.group.position.z);
    return d < 0.4 && d < Math.hypot(camera.position.x - w.group.position.x, camera.position.z - w.group.position.z);
  }) &&
  !WALLS.some(([a, b, c, d]) => x > a - 0.2 && x < b + 0.2 && z > c - 0.2 && z < d + 0.2);

function walkPlayer(dt) {
  const ahead = (keys.has('KeyW') || keys.has('ArrowUp')) - (keys.has('KeyS') || keys.has('ArrowDown'));
  const side = (keys.has('KeyD') || keys.has('ArrowRight')) - (keys.has('KeyA') || keys.has('ArrowLeft'));
  if (!ahead && !side) return;
  const yaw = camera.rotation.y, step = 2 * dt / Math.hypot(ahead, side);
  const x = camera.position.x + (-Math.sin(yaw) * ahead + Math.cos(yaw) * side) * step;
  const z = camera.position.z + (-Math.cos(yaw) * ahead - Math.sin(yaw) * side) * step;
  // x と z を別々に調べると、壁に沿ってすべれる
  if (free(x, camera.position.z)) camera.position.x = x;
  if (free(camera.position.x, z)) camera.position.z = z;
}

const nearRegister = () => Math.hypot(camera.position.x - 4.6, camera.position.z - 1.25) < 1.5;
addEventListener('keydown', e => keys.add(e.code));
addEventListener('keyup', e => keys.delete(e.code));
addEventListener('blur', () => keys.clear());
document.querySelectorAll('#pad button').forEach(b => {
  b.onpointerdown = e => { b.setPointerCapture(e.pointerId); keys.add(b.dataset.key); };
  b.onpointerup = b.onpointercancel = () => keys.delete(b.dataset.key);
});
$('returnBtn').onclick = () => {
  camera.position.copy(home.position);
  camera.rotation.copy(home.rotation);
};
// ---- バックヤードとパソコン ----
const HOME_STOCK = 10;
PRODUCTS.forEach(p => inv[p[0]] ??= HOME_STOCK);  // 最初は各10個
const pcBox = block(scene, 0.8, 0.6, 0.35, 0xffffff, 4.3, 1.08, -7.75);
pcBox.visible = false;

function buildBackroom() {
  const wall = 0xf2f0e8;
  block(scene, 0.15, 3, 10, wall, -6.075, 1.5, 0);
  block(scene, 0.15, 3, 10, wall, 6.075, 1.5, 0);
  block(scene, 11.05, 3, 0.15, wall, -0.625, 1.5, -5.075);
  block(scene, 0.3, 3, 0.15, wall, 6, 1.5, -5.075);
  block(scene, 0.95, 0.85, 0.15, wall, 5.375, 2.575, -5.075);
  block(scene, 3.15, 0.02, 2.85, 0x9a958a, 4.575, -0.01, -6.575);  // 床
  block(scene, 0.15, 3, 2.85, wall, 2.925, 1.5, -6.575);
  block(scene, 0.15, 3, 2.85, wall, 6.075, 1.5, -6.575);
  block(scene, 3.3, 3, 0.15, wall, 4.5, 1.5, -8.075);
  block(scene, 3.3, 0.05, 2.9, 0xdddbd3, 4.5, 3.02, -6.55);      // 天井
  block(scene, 1.4, 0.05, 0.6, 0x9a6b42, 4.3, 0.75, -7.68);      // 机
  for (const x of [3.65, 4.95]) block(scene, 0.06, 0.74, 0.55, 0x555a60, x, 0.37, -7.68);
  block(scene, 0.72, 0.46, 0.04, 0x222428, 4.3, 1.12, -7.8);     // モニター
  block(scene, 0.66, 0.4, 0.01, 0x4aa8e8, 4.3, 1.12, -7.77);     // 画面
  block(scene, 0.08, 0.12, 0.06, 0x222428, 4.3, 0.84, -7.8);
  block(scene, 0.45, 0.02, 0.18, 0x333740, 4.3, 0.79, -7.55);    // キーボード
  [[5.75, 0.22, -7.7], [5.75, 0.66, -7.7], [5.75, 0.22, -7.15]].forEach(([x, y, z]) =>
    block(scene, 0.45, 0.42, 0.5, 0xb88a55, x, y, z));            // 段ボール
}

const price10 = p => Math.round(p[1] * 0.7) * 10;  // 仕入れは売値の7割、10個単位
const coming = name => orders.filter(o => o.name === name).reduce((a, o) => a + o.n, 0);
const emptyCount = name => stock.children.filter(m => m.userData.sold && m.userData.product[0] === name).length;
let pcNote = '';

function order(p) {
  if (money < price10(p)) return false;
  money -= price10(p);
  ordered += price10(p);
  orders.push({ name: p[0], n: 10, t: 30 });  // 30秒で届く
  save();
  return true;
}

function renderPC() {
  const sheet = $('pcSheet'), top = sheet.scrollTop;
  sheet.innerHTML = `<p class="big">お店のパソコン</p><p id="pcMoney">所持金 ${yen(money)}</p>` +
    (pcNote ? `<p>${pcNote}</p>` : '') + `<p><b>バイト ${hired}/${MAX_STAFF}人</b>（1人目はレジと品出し、2・3人目は品出し）</p>`;
  if (hired < MAX_STAFF) {
    button(sheet, `バイトを雇う（${yen(HIRE_COST)}）`, () => {
      if (money < HIRE_COST) pcNote = `お金が足りないよ。あと ${yen(HIRE_COST - money)}`;
      else {
        money -= HIRE_COST;
        hired++;
        pcNote = 'バイトを雇ったよ！';
        showStaff();
        save();
      }
      renderPC();
    }, true);
  }
  sheet.insertAdjacentHTML('beforeend', '<p><b>発注</b>（10個ずつ、30秒で届く）</p>');
  PRODUCTS.forEach(p => {
    const row = document.createElement('div');
    row.className = 'order';
    row.innerHTML = `<span>${p[0]}<br>倉庫${inv[p[0]]}　棚の空き${emptyCount(p[0])}` +
      (coming(p[0]) ? `　配達中${coming(p[0])}` : '') + '</span>';
    button(row, `+10個 ${yen(price10(p))}`, () => {
      pcNote = order(p) ? `${p[0]}を発注したよ。` : 'お金が足りないよ。';
      renderPC();
    });
    sheet.appendChild(row);
  });
  button(sheet, '足りない分をまとめて発注', () => {
    let count = 0, short = false;
    PRODUCTS.forEach(p => {
      while (!short && emptyCount(p[0]) > inv[p[0]] + coming(p[0])) {
        if (order(p)) count += 10; else short = true;
      }
    });
    pcNote = short ? `${count}個発注。お金が足りなくなったよ。` : count ? `${count}個発注したよ。` : '足りない商品はないよ。';
    renderPC();
  });
  button(sheet, 'セーブデータを消す', () => {
    if (!confirm('所持金・バイト・在庫の保存を消して、最初からにする？')) return;
    try { localStorage.removeItem('konbini-save'); } catch {}
    location.reload();
  });
  button(sheet, 'パソコンを閉じる', () => $('pc').hidden = true, true);
  sheet.scrollTop = top;
}

function openPC() {
  keys.clear();
  pcNote = '';
  $('pc').hidden = false;
  renderPC();
}

function deliver(dt) {
  let arrivedAny = false;
  orders.forEach(o => {
    o.t -= dt;
    if (o.t <= 0) { inv[o.name] += o.n; arrivedAny = true; }
  });
  if (!arrivedAny) return;
  orders = orders.filter(o => o.t > 0);
  save();
  msg.textContent = '発注した商品が倉庫に届いたよ！';
  if (!$('pc').hidden) renderPC();
}

$('officeBtn').onclick = () => {
  camera.position.set(4.3, 1.6, -6.3);
  camera.rotation.set(-0.3, 0, 0);
  msg.textContent = 'パソコンをクリックしてね。';
};

// ---- イベント（強盗団・ラッシュ） ----
const TEST_ROBBER = false;  // true にすると5秒後に必ず強盗が来る（確認用）
let eventWait = TEST_ROBBER ? 5 : 45, heist = null, rush = 0, alertTime = 0, stolen = 0;

function showAlert(text) {
  $('alertText').textContent = text;
  $('alert').hidden = false;
}

function addPerson(group, x, z) {
  group.position.set(x, 0, z);
  scene.add(group);
  return { group, path: [], pause: 0, speed: 2.4, hit: false, caught: false, gone: false };
}

function removeObject(o) {
  scene.remove(o);
  o.traverse(m => { if (m.isMesh) { m.geometry.dispose(); m.material.dispose(); } });
}

function startHeist() {
  const robbers = [0, 1, 2].map(i => {
    const g = makePerson(i ? 0x2c2f36 : 0x550d0d, 0x17181c, 0x111111);
    block(g, 0.012, 0.11, 0.29, 0x111111, 0.137, 1.54, 0);   // マスク
    block(g, 0.28, 0.32, 0.3, 0x8a7a55, -0.27, 1.12, 0);     // 大きな袋
    if (i === 0) g.scale.setScalar(1.12);                    // ボスは大きい
    return addPerson(g, 2.9 + i * 0.25, 6.2 + i * 0.6);
  });
  heist = { robbers, cops: [], balls: [], car: null, phase: 'enter', left: 14,
    reported: false, clock: 0, siren: 0, reward: 0, end: 0 };
  msg.textContent = 'レジの赤いボタンで通報！ オレンジのボールも取れるよ！';
  const spots = [[2.2, 0.75], [1.9, 2.6], [1.9, -0.4]];
  robbers.forEach((r, i) => walk(r, [[2.9, 3.4], [2.1, 3.4], spots[i]], () => {
    r.group.rotation.y = 0;
    if (i === 0) heist.phase = 'threat';
  }));
  // お客さんとバイトは手を上げて動けなくなる
  [...customers, ...workers.slice(0, hired)].forEach(c =>
    c.group.limbs.forEach(({ pivot }, i) => pivot.rotation.z = i < 2 ? 0 : 2.8));
  $('flash').hidden = $('cutin').hidden = false;
  setTimeout(() => $('cutin').hidden = true, 1900);
  [0, 0.25, 0.5, 0.75, 1].forEach((t, i) => tone(i % 2 ? 660 : 990, 0.22, t));
}

function flee() {
  heist.phase = 'escape';
  heist.robbers.forEach(r => {
    if (r.hit && heist.reported) { r.path = []; return; }  // 目がくらんで動けない
    r.speed = heist.bolted ? 2.2 : 3.2;
    walk(r, [[2.1, r.group.position.z], [2.1, 3.4], [3.8, 4.6], [3.8, 6.3], [8, 6.4]], () => r.gone = true);
  });
}

// レジの上の通報ボタン
block(scene, 0.04, 0.12, 0.04, 0x555a60, 3.82, 1.06, 1.02);   // 支柱
block(scene, 0.13, 0.03, 0.13, 0xf0c93e, 3.82, 1.135, 1.02);  // 黄色い台
const callButton = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.048, 0.04, 20),
  new THREE.MeshStandardMaterial({ color: 0xd81818, emissive: 0x550000 }));
callButton.position.set(3.82, 1.17, 1.02);
scene.add(callButton);

// レジの上のカラーボール3個
block(scene, 0.04, 0.09, 0.04, 0x555a60, 3.82, 1.045, 1.74);
block(scene, 0.13, 0.025, 0.36, 0x333740, 3.82, 1.1, 1.74);
const ballGeo = new THREE.SphereGeometry(0.052, 16, 12);
const ballMat = new THREE.MeshStandardMaterial({ color: 0xff7a00, emissive: 0x331500 });
const standBalls = [1.63, 1.74, 1.85].map(z => {
  const b = new THREE.Mesh(ballGeo, ballMat);
  b.position.set(3.82, 1.165, z);
  scene.add(b);
  return b;
});
let held = 0;  // 手に持っているカラーボール

function takeBall(ball) {
  ball.visible = false;
  held++;
  sounds.place();
  msg.textContent = `カラーボールを取った！（${held}個）強盗をクリックで投げる`;
}

function pressCall() {
  callButton.position.y = 1.155;  // へこむ
  setTimeout(() => callButton.position.y = 1.17, 200);
  // ボールを見て逃げた場合は、店を出る前なら通報できる
  const chasing = heist?.phase === 'escape' && heist.bolted && !heist.reported;
  if (heist?.phase !== 'threat' && !chasing) {
    tone(440, 0.1);
    msg.textContent = heist ? '今は通報できないよ。' : '今は通報しなくて大丈夫。';
    return;
  }
  heist.reported = true;
  sounds.cash();
  msg.textContent = '通報した！';
  if (chasing) heist.robbers.forEach(r => { if (r.hit && !r.gone) r.path = []; });
  else flee();
}

// カラーボールを投げる（3個まで）
function throwBall(target) {
  if (!held) { msg.textContent = 'レジのカラーボールをクリックして取ってね！'; return; }
  if (target.hit || target.gone || target.caught) return;
  held--;
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 10),
    new THREE.MeshStandardMaterial({ color: 0xff7a00 }));
  scene.add(mesh);
  heist.balls.push({ mesh, target, from: camera.position.clone(), t: 0 });
  tone(300, 0.15, 0, 'triangle');
}

function makeCar() {
  const car = new THREE.Group();
  block(car, 2.1, 0.45, 0.9, 0x15161a, 0, 0.42, 0);
  block(car, 2.1, 0.22, 0.92, 0xf7f7f2, 0, 0.72, 0);
  block(car, 1.1, 0.38, 0.86, 0xf7f7f2, -0.1, 1.02, 0);
  block(car, 1.12, 0.2, 0.88, 0x6f9fc0, -0.1, 1.04, 0);
  for (const x of [-0.7, 0.7]) for (const z of [-0.45, 0.45]) block(car, 0.38, 0.38, 0.14, 0x050505, x, 0.2, z);
  car.lamp = block(car, 0.3, 0.14, 0.6, 0xff2020, -0.1, 1.29, 0);
  car.light = new THREE.PointLight(0xff2020, 12, 9);
  car.light.position.set(-0.1, 1.6, -0.6);
  car.add(car.light);
  car.position.set(-12, 0, 6.6);
  scene.add(car);
  return car;
}

function updatePolice(dt) {
  const h = heist;
  h.clock += dt;
  h.siren -= dt;
  if (h.siren <= 0) {  // サイレン
    tone(960, 0.45, 0, 'sine');
    tone(770, 0.45, 0.5, 'sine');
    h.siren = 1;
  }
  h.car ??= makeCar();
  h.car.position.x = Math.min(1.6, -12 + h.clock * 9);
  const blue = Math.floor(h.clock * 4) % 2;
  h.car.light.color.set(blue ? 0x2050ff : 0xff2020);
  h.car.lamp.material.color.set(blue ? 0x2050ff : 0xff2020);

  if (h.clock > 1.6 && !h.cops.length) {
    h.cops = [0, 1].map(i => {
      const g = makePerson(0x1d3a7a, 0x14224a, 0x0d1530);
      block(g, 0.34, 0.08, 0.34, 0x14224a, 0.02, 1.83, 0);   // 帽子
      block(g, 0.015, 0.07, 0.07, 0xf0c93e, 0.19, 1.83, 0);
      const c = addPerson(g, 2.9, 6.2 + i * 0.6);
      c.speed = 3.6;
      walk(c, [[2.9, 3.4], [2.1, 3.4 - i * 0.5]], () => {});
      return c;
    });
  }
  h.cops.forEach(c => {
    if (c.target?.caught) c.target = null;
    if (!c.target && !c.path.length) {
      const next = h.robbers.find(r => r.hit && !r.caught && !r.gone && !h.cops.some(o => o.target === r));
      if (next) {
        c.target = next;
        const { x, z } = next.group.position;
        walk(c, [[2.1, c.group.position.z], [2.1, z], [x + 0.1, z + 0.35]], () => {
          next.caught = true;
          next.group.rotation.z = Math.PI / 2;  // 取り押さえる
          next.group.position.y = 0.2;
          h.reward += 3000;
          sounds.cash();
        });
      }
    }
    move(c, dt);
  });
}

function finishHeist() {
  const h = heist, caught = h.robbers.filter(r => r.caught).length;
  if (caught === 3) h.reward += 10000;
  money += h.reward;
  save();
  h.phase = 'after';
  h.end = 6;
  $('flash').hidden = true;
  showAlert(h.reported
    ? `逮捕 ${caught}人・逃走 ${3 - caught}人　謝礼 ${yen(h.reward)}${caught === 3 ? '（全員逮捕！）' : ''}`
    : '強盗団に逃げられた…');
}

function clearHeist() {
  [...heist.robbers, ...heist.cops].forEach(p => removeObject(p.group));
  heist.balls.forEach(b => removeObject(b.mesh));
  if (heist.car) removeObject(heist.car);
  heist = null;
  held = 0;
  standBalls.forEach(b => b.visible = true);  // ボールは元に戻る
  hemi.color.set(0xffffff);
  $('flash').hidden = $('cutin').hidden = $('alert').hidden = true;
}

function updateHeist(dt) {
  const h = heist;
  if (h.phase === 'after') {
    h.end -= dt;
    if (h.car) h.car.position.x += dt * 4;
    if (h.end <= 0) clearHeist();
    return;
  }
  hemi.color.set(Math.floor(performance.now() / 300) % 2 ? 0xff7070 : 0xffffff);
  h.robbers.forEach(r => { if (!r.gone && !r.caught) move(r, dt); });
  h.robbers.forEach(r => r.group.visible = !r.gone);

  h.balls = h.balls.filter(b => {
    b.t += dt / 0.35;
    const aim = b.target.group.position.clone();
    aim.y = 1.2;
    b.mesh.position.lerpVectors(b.from, aim, Math.min(b.t, 1));
    b.mesh.position.y += Math.sin(Math.min(b.t, 1) * Math.PI) * 0.35;
    if (b.t < 1) return true;
    removeObject(b.mesh);
    if (!b.target.gone) {
      b.target.hit = true;
      block(b.target.group, 0.27, 0.34, 0.45, 0xff7a00, 0, 1.15, 0);
      block(b.target.group, 0.29, 0.14, 0.3, 0xff7a00, 0, 1.64, 0);
      if (h.phase === 'escape' && h.reported) b.target.path = [];
      sounds.wrong();
    }
    return false;
  });

  // ボールを持っているのを見ると、2分の1で逃げる（判定は1回だけ）
  if (h.phase === 'threat' && held && !h.rolled) {
    h.rolled = true;
    if (Math.random() < 0.5) {
      h.bolted = true;
      msg.textContent = '強盗がボールに気づいて逃げた！ 急いで当てて通報！';
      flee();
    }
  }
  if (h.phase === 'threat') {
    h.left -= dt;
    showAlert(`ボス「金を袋に詰めろ！」 あと${Math.ceil(h.left)}秒　持っているボール${held}個`);
    if (h.left <= 0) {
      const loss = Math.min(20000, Math.floor(money * 0.3));
      money -= loss;
      stolen += loss;
      save();
      sounds.wrong();
      renderer.domElement.classList.add('shake');
      setTimeout(() => renderer.domElement.classList.remove('shake'), 1600);
      showAlert(`${yen(loss)}取られた！`);
      flee();
    }
  } else if (h.phase === 'escape') {
    if (h.bolted && !h.reported) showAlert(`強盗が逃げる！ ボールを当てて赤いボタン！ 持っているボール${held}個`);
    if (h.reported) {
      updatePolice(dt);
      showAlert(`パトカー出動！ 強盗に当てろ！ 持っているボール${held}個`);
    }
    const done = h.robbers.every(r => r.gone || r.caught);
    if (done && (!h.reported || h.clock > 4)) finishHeist();
  }
}

function updateEvents(dt) {
  if (alertTime > 0) {
    alertTime -= dt;
    if (alertTime <= 0) $('alert').hidden = true;
  }
  if (rush > 0) {
    rush -= dt;
    wait = Math.min(wait, 1);  // ラッシュ中は次々来る
  }
  if (heist) { updateHeist(dt); return; }
  eventWait -= dt;
  if (eventWait > 0) return;
  eventWait = TEST_ROBBER ? 10 : 60 + Math.random() * 60;
  if (TEST_ROBBER || Math.random() < 0.6) {
    startHeist();
  } else {
    rush = 30;
    alertTime = 5;
    showAlert('ラッシュ到来！ お客さんがどんどん来る！');
  }
}

function resetEvents() {
  if (heist) clearHeist();
  rush = alertTime = stolen = held = 0;
  standBalls.forEach(b => b.visible = true);
  eventWait = TEST_ROBBER ? 5 : 45;
  $('alert').hidden = true;
}

// ---- 自動翌日進行 ----
// 閉店後、日報を確認できる時間をおいて自動的に翌日へ進む。
// 一時停止中（userPaused）やページ終了後（gameEnded）は進めない。
const NEXT_DAY_DELAY_MS = 4000;
let reportOpen = false;        // 日報表示中（閉店〜翌日開始待ち）
let nextDayTimer = null;
let nextDayDueAt = 0;
let remainingNextDayMs = 0;
let dayTransitioning = false;  // 翌日移行の二重実行防止
let userPaused = false;        // 一時停止オーバーレイ表示中
let gameEnded = false;         // ページ終了・アンロード済み

function clearNextDayTimer() {
  if (nextDayTimer !== null) {
    clearTimeout(nextDayTimer);
    nextDayTimer = null;
  }
}

function scheduleNextDay(delay) {
  clearNextDayTimer();
  if (gameEnded || !reportOpen || dayTransitioning || userPaused) return;
  const waitMs = Math.max(0, delay);
  nextDayDueAt = Date.now() + waitMs;
  remainingNextDayMs = waitMs;
  nextDayTimer = setTimeout(runAutoNextDay, waitMs);
}

function runAutoNextDay() {
  nextDayTimer = null;
  if (gameEnded || !reportOpen || dayTransitioning || userPaused) return;
  nextDay();
}

function stopAutoNextDay() {
  gameEnded = true;
  clearNextDayTimer();
}
window.__stopKonbiniAutoNextDay = stopAutoNextDay;
addEventListener('pagehide', stopAutoNextDay);
addEventListener('beforeunload', stopAutoNextDay);

// ---- 閉店と売上 ----
function closeShop() {
  // 日報表示中の連打や移行中の再実行では、日報・タイマーを作り直さない
  if (reportOpen || dayTransitioning || gameEnded) return;
  reportOpen = true;
  clearNextDayTimer();
  paused = true;
  $('flash').hidden = $('cutin').hidden = true;
  $('alert').hidden = true;
  const best = [...soldCount].sort((a, b) => b[1] - a[1])[0];
  const items = [...soldCount.values()].reduce((a, b) => a + b, 0);
  const row = (name, value) => `<p><span>${name}</span><span>${value}</span></p>`;
  $('sheet').innerHTML = `<p class="big">${day}日目の結果</p>` +
    row('売上', yen(sales)) + row('接客した人数', served + '人') + row('売れた商品', items + '個') +
    row('一番売れた商品', best ? `${best[0]}（${best[1]}個）` : 'なし') +
    row('バイトが接客', helperServed + '人') + row('バイトの品出し', workerStocked + '個') + row('発注した金額', yen(ordered)) + row('強盗の被害', yen(stolen)) + row('所持金', yen(money)) +
    row('お釣りのミス', miss + '回') + row('品出し', restocked + '個') +
    '<p id="autoNextNote">日報を確認できるよう少し待ってから、自動で次の日が始まります。</p>';
  $('report').hidden = false;
  remainingNextDayMs = NEXT_DAY_DELAY_MS;
  scheduleNextDay(NEXT_DAY_DELAY_MS);
}

function nextDay() {
  // 日報表示中で一時停止しておらず、未移行のときだけ1回実行する（二重進行防止）
  if (gameEnded || !reportOpen || dayTransitioning || userPaused) return;
  dayTransitioning = true;
  clearNextDayTimer();
  try {
    customers.forEach(c => {
      scene.remove(c.group);
      c.items.forEach(m => { if (!m.userData.sold) { m.visible = true; m.userData.taken = false; } });
    });
    customers.length = queue.length = 0;
    goods.clear();
    helperGoods.clear();
    helper = null; helperServed = 0;
    workers.forEach(w => {
      w.path = []; w.pause = 0; w.busy = false;
      w.group.position.set(w.home[0], 0, w.home[1]);
      w.group.rotation.y = w.turn;
    });
    resetEvents();
    stock.children.forEach(m => m.userData.assigned = false);
    mustServe = false; workerStocked = ordered = 0;
    orders.forEach(o => inv[o.name] += o.n);  // 配達待ちは翌朝に届く
    orders = [];
    save();
    current = null; state = 'empty'; calcOpen = false;
    cart = []; scanned = total = paid = 0; change = [];
    day++; sales = served = miss = restocked = 0;
    soldCount.clear();
    wait = 1.5; reportOpen = false; paused = false;
    remainingNextDayMs = 0;
    $('report').hidden = true;
    msg.textContent = `${day}日目、開店！ 空いた棚は品出ししてね。`;
    render();
  } finally {
    dayTransitioning = false;
  }
}
$('closeBtn').onclick = closeShop;

const clock = new THREE.Clock();
const statusText = document.getElementById('status');

function animate(c, dt) {
  const walking = c.pause <= 0 && c.path.length > 0;
  c.phase = walking ? (c.phase || 0) + dt * 8 : 0;
  c.group.limbs.forEach(({ pivot, swing }) => pivot.rotation.z = Math.sin(c.phase) * 0.6 * swing);
}

function move(c, dt) {
  animate(c, dt);
  if (c.pause > 0) {
    c.pause -= dt;
    if (c.pause <= 0) c.afterPause();
  } else if (c.path.length) {
    const pos = c.group.position;
    const d = c.path[0].clone().sub(pos);
    const step = (c.speed || 1.8) * dt;
    if (d.length() > 0.001) c.group.rotation.y = Math.atan2(-d.z, d.x);
    if (d.length() <= step) {
      pos.copy(c.path.shift());
      if (!c.path.length) c.arrived();
    } else {
      pos.add(d.setLength(step));
    }
  }
}

function update() {
  const dt = Math.min(clock.getDelta(), 0.1);
  if (paused || !ready) return;
  if (!stocking) walkPlayer(dt);
  wait -= dt;
  const held = heist && heist.phase !== 'after';
  if (!held && wait <= 0 && customers.length < (hired ? 6 : 5)) {
    spawn();
    wait = 3 + Math.random() * 4;  // 3〜7秒ごとに来店
  }
  if (!held) [...customers].forEach(c => move(c, dt));
  if (!held) assign(dt);
  updateEvents(dt);
  deliver(dt);
  const pcMoney = $('pcMoney');
  if (pcMoney) pcMoney.textContent = `所持金 ${yen(money)}`;
  const score = $('score');
  if (score) score.textContent = `接客 ${served}人、ミス ${miss}回`;
  statusText.textContent = `所持金 ${yen(money)}　店内 ${customers.length}人、順番待ち ${queue.length}人`;
  // 自動ドア
  const people = [...customers, ...(heist ? [...heist.robbers, ...heist.cops] : [])];
  const open = people.some(c => c.group.position.z > 3.8 && c.group.position.z < 6);
  doors.forEach(o => o.visible = !open);
}

// ---- 一時停止 ----
const overlay = document.getElementById('overlay');
function setPause(value) {
  value = !!value;
  if (value) {
    // 日報の自動進行タイマーを止め、再開時は残り時間から再開する
    if (reportOpen && nextDayTimer !== null) {
      remainingNextDayMs = Math.max(0, nextDayDueAt - Date.now());
    }
    clearNextDayTimer();
  }
  userPaused = value;
  paused = userPaused || reportOpen;
  overlay.hidden = !userPaused;
  if (!userPaused && reportOpen && !dayTransitioning && !gameEnded && nextDayTimer === null) {
    scheduleNextDay(Math.max(0, remainingNextDayMs));
  }
}
document.getElementById('pauseBtn').onclick = () => setPause(true);
document.getElementById('resumeBtn').onclick = () => setPause(false);
addEventListener('keydown', e => {
  if ($('report').hidden && (e.key === 'p' || e.key === 'P' || e.key === 'Escape')) setPause(!paused);
});

renderer.setAnimationLoop(() => { update(); renderer.render(scene, camera); });

// --- 第3段階：結果受け渡し用（描画・操作に影響しない） ---
window.getKonbiniGameResult = function() {
  return {
    day: day,
    sales: sales,
    served: served,
    miss: miss,
    restocked: restocked,
    helperServed: helperServed,
    stolen: stolen,
    money: money,
    hired: hired
  };
};
})();
