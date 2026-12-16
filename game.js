/* Offroad Adventure — 3D-Offroad-Spiel (Three.js)
 * Strandbuggy & Motorrad · Wüste, Wald, Open World · Sprünge, Missionen, Minimap
 */
import * as THREE from 'https://unpkg.com/three@0.160.0/build/three.module.js';

// ============================== Konfig ==============================

const WORLDS = {
  desert: { name: 'Wüste', sky: 0x9ed2f0, amp: 6.5, wl: 0.030, wl2: 0.017, rough: 0.9,
    trees: 45, treeStyle: 'cactus', rocks: 70, lake: false, fogFar: 320,
    g1: [0.85, 0.70, 0.42], g2: [0.93, 0.82, 0.55], gh: [0.76, 0.60, 0.36] },
  forest: { name: 'Wald', sky: 0xa8c8e8, amp: 3.8, wl: 0.050, wl2: 0.028, rough: 1.2,
    trees: 300, treeStyle: 'pine', rocks: 40, lake: false, fogFar: 220,
    g1: [0.24, 0.42, 0.19], g2: [0.34, 0.54, 0.26], gh: [0.52, 0.50, 0.42] },
  open:   { name: 'Open World', sky: 0x8ec9ef, amp: 5.0, wl: 0.036, wl2: 0.021, rough: 1.0,
    trees: 130, treeStyle: 'mixed', rocks: 80, lake: true, fogFar: 360,
    g1: [0.30, 0.52, 0.24], g2: [0.42, 0.63, 0.30], gh: [0.55, 0.54, 0.47] },
};
const LAKE = { x: 60, z: -70, r: 42 };

const VEHICLES = {
  buggy: { name: 'Strandbuggy', emoji: '🏖️', maxSpeed: 40, accel: 16, turn: 1.7, camDist: 9.5, camH: 4.2 },
  bike:  { name: 'Motorrad', emoji: '🏍️', maxSpeed: 46, accel: 21, turn: 2.1, camDist: 8, camH: 3.4, wheelie: true },
};

const MISSIONS = [
  { id: 'cp',    icon: '🏁', title: 'Checkpoint-Jagd', desc: '10 Checkpoints in 90 s', time: 90, goal: 10, reward: 500 },
  { id: 'stars', icon: '⭐', title: 'Sternenjagd',      desc: '5 Sterne in 75 s',       time: 75, goal: 5,  reward: 400 },
  { id: 'jump',  icon: '🚀', title: 'Weitsprung',       desc: 'Sprung weiter als 15 m', time: 0,  goal: 15, reward: 300 },
];

const WORLD_SIZE = 480, HALF = 235;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// ============================== State ==============================

let scene, camera, renderer, clock;
let curKey = 'desert', curWorld = WORLDS.desert, curBumps = [];
let obstacles = [];            // {x, z, r}
let veh = null, curVehicle = 'buggy';
let mode = 'menu', paused = false;
let px = 0, pz = 0, py = 0, heading = 0, steer = 0, speed = 0;
let air = false, vy = 0, lastClimb = 0, lastGroundY = 0, wheelie = 0;
let jumpX = 0, jumpZ = 0, crashCooldown = 0;
let points = parseInt(localStorage.getItem('offroad_points') || '0');
const audio = new EngineAudio();
const input = { left: false, right: false, gas: false, brake: false, hand: false };
let mission = null;            // { def, progress, timeLeft, best }
let markers = [];
let mmStatic = null;           // Minimap-Hintergrund

const $ = id => document.getElementById(id);

// ============================== Setup ==============================

function init() {
  renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setSize(innerWidth, innerHeight);
  $('scene').appendChild(renderer.domElement);

  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(65, innerWidth / innerHeight, 0.1, 700);
  clock = new THREE.Clock();

  addEventListener('resize', () => {
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight);
  });

  bindInput();
  buildMissionMenu();
  $('points').textContent = '⭐ ' + points;
  requestAnimationFrame(loop);
}

// ============================== Welt ==============================

function terrainHeight(x, z) {
  const W = curWorld;
  let h = Math.sin(x * W.wl) * Math.cos(z * W.wl * 0.85) * W.amp
        + Math.sin(x * W.wl * 2.1 + z * W.wl2 * 3) * W.amp * 0.3
        + Math.cos(z * W.wl * 1.6 - x * W.wl2 * 2) * W.amp * 0.25
        + Math.sin(x * 0.31) * Math.cos(z * 0.27) * W.rough * 0.22;
  for (const b of curBumps) {
    const dx = (x - b.x) / b.rx, dz = (z - b.z) / b.rz;
    h += b.h * Math.exp(-(dx * dx + dz * dz));
  }
  if (W.lake) {
    const dx = (x - LAKE.x) / LAKE.r, dz = (z - LAKE.z) / LAKE.r;
    h -= 2.8 * Math.exp(-(dx * dx + dz * dz));
  }
  // Spawn-Bereich flach halten
  const near = Math.exp(-(x * x + z * z) / 2500);
  return h * (1 - 0.85 * near);
}

function makeBumps() {
  curBumps = [];
  const n = 10;
  for (let i = 0; i < n; i++) {
    const ang = (i / n) * Math.PI * 2 + Math.random();
    const dist = 90 + Math.random() * 100;
    curBumps.push({
      x: Math.cos(ang) * dist, z: Math.sin(ang) * dist,
      rx: 16 + Math.random() * 22, rz: 16 + Math.random() * 22,
      h: 2.5 + Math.random() * 4,
    });
  }
}

function buildWorld(key) {
  curKey = key;
  curWorld = WORLDS[key];
  makeBumps();
  obstacles = [];
  clearMarkers();

  while (scene.children.length) scene.remove(scene.children[0]);

  scene.background = new THREE.Color(curWorld.sky);
  scene.fog = new THREE.Fog(curWorld.sky, 70, curWorld.fogFar);

  const hemi = new THREE.HemisphereLight(0xffffff, 0x668855, 0.9);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff2d9, 1.6);
  sun.position.set(60, 90, 40);
  scene.add(sun);

  buildTerrain();
  buildProps();
  if (curWorld.lake) buildLake();
  switchVehicle(curVehicle, true);

  px = 0; pz = 0; py = terrainHeight(0, 0);
  heading = 0; speed = 0; steer = 0; air = false; vy = 0;
  lastGroundY = py; lastClimb = 0;
  $('world-name').textContent = curWorld.name;
  buildMinimapStatic();
}

function buildTerrain() {
  const seg = 130;
  const geo = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, seg, seg);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const y = terrainHeight(x, z);
    pos.setY(i, y);
    const t = clamp((y + 2.5) / 9, 0, 1);
    const c = y > curWorld.amp * 0.55 ? curWorld.gh
            : [curWorld.g1[0] + (curWorld.g2[0] - curWorld.g1[0]) * t,
               curWorld.g1[1] + (curWorld.g2[1] - curWorld.g1[1]) * t,
               curWorld.g1[2] + (curWorld.g2[2] - curWorld.g1[2]) * t];
    const n = 1 + (Math.random() - 0.5) * 0.07;
    colors[i * 3] = c[0] * n; colors[i * 3 + 1] = c[1] * n; colors[i * 3 + 2] = c[2] * n;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 });
  scene.add(new THREE.Mesh(geo, mat));
}

function buildProps() {
  const W = curWorld;
  const trunkGeo = new THREE.CylinderGeometry(0.22, 0.3, 2.2, 6);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b4a2c, roughness: 1 });
  const pineGeo = new THREE.ConeGeometry(1.7, 4.4, 7);
  const pineMat = new THREE.MeshStandardMaterial({ color: 0x2c6b2f, roughness: 1 });
  const cacGeo = new THREE.CylinderGeometry(0.34, 0.4, 2.6, 8);
  const cacMat = new THREE.MeshStandardMaterial({ color: 0x3f8f3f, roughness: 1 });
  const cacTopGeo = new THREE.SphereGeometry(0.4, 8, 6);
  const rockGeo = new THREE.DodecahedronGeometry(1.3, 0);
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x8a8578, roughness: 1 });

  const pines = [], cacti = [], rocks = [];
  const nTrees = curKey === 'forest' ? 130 : W.trees;
  const nExtra = curKey === 'forest' ? 170 : 0;

  for (let i = 0; i < W.trees + nExtra; i++) {
    const x = (Math.random() * 2 - 1) * HALF * 0.94;
    const z = (Math.random() * 2 - 1) * HALF * 0.94;
    if (x * x + z * z < 400) continue;                      // Spawn frei halten
    if (W.lake) { const dx = x - LAKE.x, dz = z - LAKE.z; if (dx * dx + dz * dz < (LAKE.r + 6) ** 2) continue; }
    const style = W.treeStyle === 'mixed' ? (Math.random() < 0.55 ? 'pine' : 'cactus') : W.treeStyle;
    (style === 'pine' ? pines : cacti).push({ x, z, s: 0.7 + Math.random() * 0.9 });
    obstacles.push({ x, z, r: style === 'pine' ? 1.0 : 0.9 });
  }
  for (let i = 0; i < W.rocks; i++) {
    const x = (Math.random() * 2 - 1) * HALF * 0.95;
    const z = (Math.random() * 2 - 1) * HALF * 0.95;
    if (x * x + z * z < 400) continue;
    if (W.lake) { const dx = x - LAKE.x, dz = z - LAKE.z; if (dx * dx + dz * dz < (LAKE.r + 4) ** 2) continue; }
    rocks.push({ x, z, s: 0.6 + Math.random() * 1.6, ry: Math.random() * Math.PI });
    obstacles.push({ x, z, r: 1.3 });
  }

  const place = (mesh, list, yOff) => {
    if (!list.length) return;
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3();
    list.forEach((o, i) => {
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.random() * Math.PI * 2);
      sc.set(o.s, o.s, o.s);
      m.compose(new THREE.Vector3(o.x, terrainHeight(o.x, o.z) + yOff * o.s, o.z), q, sc);
      mesh.setMatrixAt(i, m);
    });
    mesh.count = list.length;
    scene.add(mesh);
  };
  place(new THREE.InstancedMesh(trunkGeo, trunkMat, pines.length), pines, 0.9);
  place(new THREE.InstancedMesh(pineGeo, pineMat, pines.length), pines, 3.4);
  place(new THREE.InstancedMesh(cacGeo, cacMat, cacti.length), cacti, 1.1);
  place(new THREE.InstancedMesh(cacTopGeo, cacMat, cacti.length), cacti, 2.5);
  place(new THREE.InstancedMesh(rockGeo, rockMat, rocks.length), rocks, 0.4);
}

function buildLake() {
  const geo = new THREE.CircleGeometry(LAKE.r, 40);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshStandardMaterial({
    color: 0x2f6fb5, roughness: 0.15, metalness: 0.5, transparent: true, opacity: 0.85,
  });
  const lake = new THREE.Mesh(geo, mat);
  lake.position.set(LAKE.x, -0.55, LAKE.z);
  scene.add(lake);
}

// ============================== Fahrzeuge ==============================

function wheelMesh(r, w, color) {
  const g = new THREE.CylinderGeometry(r, r, w, 14);
  g.rotateZ(Math.PI / 2);
  const hub = new THREE.CylinderGeometry(r * 0.45, r * 0.45, w + 0.04, 8);
  hub.rotateZ(Math.PI / 2);
  const grp = new THREE.Group();
  grp.add(new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0x1c1c1c, roughness: 0.9 })));
  grp.add(new THREE.Mesh(hub, new THREE.MeshStandardMaterial({ color, roughness: 0.4, metalness: 0.7 })));
  return grp;
}

function buildBuggy() {
  const grp = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(1.6, 0.5, 2.7),
    new THREE.MeshStandardMaterial({ color: 0xff7a1f, roughness: 0.4, metalness: 0.4 }));
  body.position.y = 0.62; grp.add(body);

  const nose = new THREE.Mesh(
    new THREE.BoxGeometry(1.4, 0.3, 0.7),
    new THREE.MeshStandardMaterial({ color: 0xff7a1f, roughness: 0.4, metalness: 0.4 }));
  nose.position.set(0, 0.5, 1.55); nose.rotation.x = 0.25; grp.add(nose);

  const barMat = new THREE.MeshStandardMaterial({ color: 0x333842, roughness: 0.5, metalness: 0.7 });
  for (const sx of [-0.62, 0.62]) {
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.1, 6), barMat);
    bar.position.set(sx, 1.15, -0.1); grp.add(bar);
  }
  const top = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.3, 6), barMat);
  top.rotation.z = Math.PI / 2; top.position.set(0, 1.68, -0.1); grp.add(top);
  const mid = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.3, 6), barMat);
  mid.rotation.z = Math.PI / 2; mid.position.set(0, 1.2, -0.65); grp.add(mid);

  const exhaust = new THREE.Mesh(
    new THREE.CylinderGeometry(0.08, 0.1, 0.5, 8),
    new THREE.MeshStandardMaterial({ color: 0x777d88, roughness: 0.4, metalness: 0.8 }));
  exhaust.rotation.x = Math.PI / 2.3; exhaust.position.set(0.5, 0.75, -1.45); grp.add(exhaust);

  const spin = [], steerW = [];
  const wheels = [
    { x: -0.95, z: 1.0, r: 0.36, w: 0.3 }, { x: 0.95, z: 1.0, r: 0.36, w: 0.3 },
    { x: -1.0, z: -1.05, r: 0.5, w: 0.45 }, { x: 1.0, z: -1.05, r: 0.5, w: 0.45 },
  ];
  for (const wdef of wheels) {
    const w = wheelMesh(wdef.r, wdef.w, 0xd9d9d9);
    w.position.set(wdef.x, wdef.r, wdef.z);
    grp.add(w); spin.push({ node: w, r: wdef.r });
    if (wdef.z > 0) steerW.push(w);
  }
  return { group: grp, spin, steerWheels: steerW, halfW: 1.0 };
}

function buildBike() {
  const grp = new THREE.Group();
  const frame = new THREE.Mesh(
    new THREE.BoxGeometry(0.24, 0.32, 1.5),
    new THREE.MeshStandardMaterial({ color: 0x22c9ff, roughness: 0.35, metalness: 0.6 }));
  frame.position.y = 0.72; grp.add(frame);
  const tank = new THREE.Mesh(
    new THREE.BoxGeometry(0.3, 0.24, 0.55),
    new THREE.MeshStandardMaterial({ color: 0x22c9ff, roughness: 0.3, metalness: 0.6 }));
  tank.position.set(0, 0.95, 0.25); grp.add(tank);
  const seat = new THREE.Mesh(
    new THREE.BoxGeometry(0.26, 0.12, 0.6),
    new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.9 }));
  seat.position.set(0, 0.95, -0.35); grp.add(seat);
  const barMat = new THREE.MeshStandardMaterial({ color: 0x333842, roughness: 0.5, metalness: 0.7 });
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.7, 6), barMat);
  handle.rotation.z = Math.PI / 2; handle.position.set(0, 1.25, 0.62); grp.add(handle);

  const rider = new THREE.Mesh(
    new THREE.BoxGeometry(0.4, 0.62, 0.34),
    new THREE.MeshStandardMaterial({ color: 0x2c3a2c, roughness: 0.9 }));
  rider.position.set(0, 1.35, -0.3); rider.rotation.x = 0.35; grp.add(rider);
  const helmet = new THREE.Mesh(
    new THREE.SphereGeometry(0.19, 10, 8),
    new THREE.MeshStandardMaterial({ color: 0xffd75e, roughness: 0.4 }));
  helmet.position.set(0, 1.75, -0.08); grp.add(helmet);

  const spin = [], steerW = [];
  for (const wdef of [{ x: 0, z: 0.85, r: 0.38 }, { x: 0, z: -0.85, r: 0.38 }]) {
    const w = wheelMesh(wdef.r, 0.18, 0x999999);
    w.position.set(wdef.x, wdef.r, wdef.z);
    grp.add(w); spin.push({ node: w, r: wdef.r });
    if (wdef.z > 0) steerW.push(w);
  }
  return { group: grp, spin, steerWheels: steerW, halfW: 0.35, bike: true };
}

function switchVehicle(key, silent) {
  curVehicle = key;
  if (veh) scene.remove(veh.group);
  veh = key === 'bike' ? buildBike() : buildBuggy();
  veh.group.rotation.order = 'YXZ';
  scene.add(veh.group);
  $('vehicle-name').textContent = VEHICLES[key].emoji + ' ' + VEHICLES[key].name;
  audio.setVehicle(key === 'bike' ? 'bike' : 'buggy');
  if (!silent) audio.starter();
}

// ============================== Physik ==============================

function updatePhysics(dt) {
  const V = VEHICLES[curVehicle];
  const steerIn = (input.left ? -1 : 0) + (input.right ? 1 : 0);
  steer += (steerIn * 0.6 - steer) * Math.min(dt * 10, 1);

  const throttle = input.gas ? 1 : 0;
  speed += throttle * V.accel * dt;
  speed -= speed * 0.35 * dt;                                  // Rollwiderstand
  if (input.hand) speed -= Math.sign(speed) * Math.min(Math.abs(speed), 18 * dt);
  if (input.brake) {
    if (speed > 0.3) speed -= 26 * dt;
    else speed = Math.max(speed - 9 * dt, -8);                 // Rückwärtsgang
  }
  speed = clamp(speed, -8, V.maxSpeed);

  const drift = input.hand && Math.abs(speed) > 8 ? 1.45 : 1;
  const dir = speed < 0 ? -1 : 1;
  // Negatives Vorzeichen: Bildschirm-rechts = -x (Kamera schaut entlang +forward)
  heading -= steer * Math.min(Math.abs(speed), 16) / 16 * V.turn * drift * dt * dir;

  let nx = px + Math.sin(heading) * speed * dt;
  let nz = pz + Math.cos(heading) * speed * dt;
  nx = clamp(nx, -HALF, HALF); nz = clamp(nz, -HALF, HALF);
  if (Math.abs(nx) >= HALF || Math.abs(nz) >= HALF) speed *= 0.5;

  // Hindernisse (Bäume, Kakteen, Felsen)
  crashCooldown -= dt;
  for (const o of obstacles) {
    const dx = nx - o.x, dz = nz - o.z;
    const d2 = dx * dx + dz * dz, rr = o.r + veh.halfW + 0.25;
    if (d2 < rr * rr) {
      const d = Math.sqrt(d2) || 0.01;
      nx = o.x + dx / d * rr; nz = o.z + dz / d * rr;
      if (Math.abs(speed) > 6 && crashCooldown <= 0) { audio.crash(); crashCooldown = 0.6; }
      speed *= -0.3;
    }
  }

  // Wasser (Open World): bremst stark
  if (curWorld.lake) {
    const dx = nx - LAKE.x, dz = nz - LAKE.z;
    if (dx * dx + dz * dz < LAKE.r * LAKE.r) speed -= speed * 2.2 * dt;
  }

  const ground = terrainHeight(nx, nz);
  if (air) {
    vy -= 22 * dt;
    py += vy * dt;
    if (py <= ground) {
      py = ground; air = false;
      const impact = Math.abs(vy);
      audio.thud(impact / 12);
      if (mission && mission.def.id === 'jump') recordJump();
      if (curVehicle === 'bike' && impact > 11) speed *= 0.55;   // harte Landung
      vy = 0;
    }
  } else {
    const dh = ground - lastGroundY;
    const climb = dh / Math.max(dt, 0.0001);
    if (dh < -0.35 && lastClimb > 6 && speed > 12) {
      air = true; vy = lastClimb * 0.55;
      jumpX = nx; jumpZ = nz;
      py += vy * dt;
    } else {
      py = ground;
    }
    lastClimb = climb;
  }
  lastGroundY = ground;
  px = nx; pz = nz;

  // Fahrzeug darstellen
  const g = veh.group;
  g.position.set(px, py, pz);
  g.rotation.y = heading;
  if (!air) {
    const ahead = terrainHeight(px + Math.sin(heading) * 1.3, pz + Math.cos(heading) * 1.3);
    const behind = terrainHeight(px - Math.sin(heading) * 1.3, pz - Math.cos(heading) * 1.3);
    const pitch = Math.atan2(ahead - behind, 2.6);
    const rL = terrainHeight(px + Math.cos(heading) * 1.1, pz - Math.sin(heading) * 1.1);
    const rR = terrainHeight(px - Math.cos(heading) * 1.1, pz + Math.sin(heading) * 1.1);
    const roll = Math.atan2(rL - rR, 2.2);
    const tw = V.wheelie && input.gas && speed > 1 && speed < 16 ? 0.5 : 0;
    wheelie += (tw - wheelie) * Math.min(dt * 3, 1);
    g.rotation.x = -pitch - wheelie;
    g.rotation.z = roll + (veh.bike ? steer * 0.35 * Math.min(1, speed / 14) : 0);
  }
  for (const w of veh.spin) w.node.rotation.x += speed * dt / w.r;
  for (const w of veh.steerWheels) w.rotation.y = -steer * 0.45;

  // Kamera
  const fx = Math.sin(heading), fz = Math.cos(heading);
  const desired = new THREE.Vector3(px - fx * V.camDist, py + V.camH, pz - fz * V.camDist);
  camera.position.lerp(desired, Math.min(1, dt * 5));
  camera.lookAt(px + fx * 2, py + 1.6, pz + fz * 2);

  // Motor-Sound
  let rpm = Math.abs(speed) / V.maxSpeed;
  if (input.gas && Math.abs(speed) < 2) rpm = Math.max(rpm, 0.25);
  audio.update(Math.max(rpm, 0.08), throttle);
}

// ============================== Missionen ==============================

function clearMarkers() {
  for (const m of markers) scene.remove(m);
  markers = [];
}

function randomSpot(minDist, maxDist) {
  for (let i = 0; i < 30; i++) {
    const ang = Math.random() * Math.PI * 2;
    const d = minDist + Math.random() * (maxDist - minDist);
    const x = clamp(px + Math.sin(ang) * d, -HALF + 10, HALF - 10);
    const z = clamp(pz + Math.cos(ang) * d, -HALF + 10, HALF - 10);
    if (curWorld.lake) {
      const dx = x - LAKE.x, dz = z - LAKE.z;
      if (dx * dx + dz * dz < (LAKE.r + 8) ** 2) continue;
    }
    let ok = true;
    for (const o of obstacles) {
      const dx = x - o.x, dz = z - o.z;
      if (dx * dx + dz * dz < 64) { ok = false; break; }
    }
    if (ok) return { x, z };
  }
  return { x: clamp(px + 60, -100, 100), z: clamp(pz + 60, -100, 100) };
}

function spawnMarker(kind, x, z) {
  const grp = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({
    color: kind === 'star' ? 0xffd75e : 0x35c8ff,
    emissive: kind === 'star' ? 0xffb02e : 0x2ea8ff,
    emissiveIntensity: 1.4, roughness: 0.4,
  });
  const shape = kind === 'star'
    ? new THREE.Mesh(new THREE.OctahedronGeometry(1.1, 0), mat)
    : new THREE.Mesh(new THREE.TorusGeometry(2.1, 0.22, 8, 24), mat);
  if (kind !== 'star') shape.rotation.x = Math.PI / 2;
  shape.position.y = kind === 'star' ? 2.2 : 2.4;
  grp.add(shape);
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.35, 0.35, 40, 8, 1, true),
    new THREE.MeshBasicMaterial({
      color: kind === 'star' ? 0xffd75e : 0x35c8ff, transparent: true, opacity: 0.22, side: THREE.DoubleSide,
    }));
  beam.position.y = 20; grp.add(beam);
  grp.position.set(x, terrainHeight(x, z), z);
  grp.userData.kind = kind;
  scene.add(grp);
  markers.push(grp);
  return grp;
}

function startMission(def) {
  clearMarkers();
  mission = { def, progress: 0, timeLeft: def.time, best: 0 };
  $('mission-box').style.display = 'block';
  if (def.id === 'cp') { const s = randomSpot(50, 150); spawnMarker('cp', s.x, s.z); }
  if (def.id === 'stars') for (let i = 0; i < 5; i++) { const s = randomSpot(40, 140); spawnMarker('star', s.x, s.z); }
  toast(def.icon + ' ' + def.title, def.desc);
  updateMissionHUD();
}

function endMission(success) {
  const def = mission.def;
  if (success) {
    points += def.reward;
    localStorage.setItem('offroad_points', points);
    $('points').textContent = '⭐ ' + points;
    audio.ding(660);
    toast('🎉 Mission geschafft!', '+' + def.reward + ' Punkte');
  } else {
    toast('⏰ Zeit vorbei!', 'Versuch es nochmal');
  }
  mission = null;
  clearMarkers();
  $('mission-box').style.display = 'none';
}

function recordJump(impact) {
  const d = Math.hypot(px - jumpX, pz - jumpZ);
  if (d > mission.best) mission.best = d;
  if (d >= mission.def.goal) endMission(true);
  else updateMissionHUD();
}

function updateMission(dt) {
  if (!mission) return;
  const def = mission.def;
  if (def.time > 0) {
    mission.timeLeft -= dt;
    if (mission.timeLeft <= 0) { endMission(false); return; }
  }
  // Einsammeln
  if (def.id !== 'jump') {
    for (let i = markers.length - 1; i >= 0; i--) {
      const m = markers[i];
      const dx = px - m.position.x, dz = pz - m.position.z;
      if (dx * dx + dz * dz < 30) {
        scene.remove(m); markers.splice(i, 1);
        mission.progress++;
        audio.ding(660 + mission.progress * 60);
        if (def.id === 'cp' && mission.progress < def.goal) {
          const s = randomSpot(50, 150); spawnMarker('cp', s.x, s.z);
        }
        if (mission.progress >= def.goal) { endMission(true); return; }
      }
    }
  }
  // Marker-Animation
  const t = performance.now() / 1000;
  for (const m of markers) {
    m.children[0].rotation.y = t * 2;
    m.children[0].position.y = (def.id === 'star' ? 2.2 : 2.4) + Math.sin(t * 3) * 0.3;
  }
  updateMissionHUD();
}

function updateMissionHUD() {
  if (!mission) return;
  const def = mission.def;
  $('mission-title').textContent = def.icon + ' ' + def.title;
  if (def.id === 'jump') {
    $('mission-desc').textContent = 'Bester Sprung: ' + mission.best.toFixed(1) + ' m / ' + def.goal + ' m';
    $('mission-timer').textContent = '🚀 Los, such dir eine Kuppe!';
    $('mission-timer').classList.remove('warn');
  } else {
    $('mission-desc').textContent = def.desc + '  ·  ' + mission.progress + '/' + def.goal;
    if (def.time > 0) {
      $('mission-timer').textContent = '⏱ ' + Math.ceil(mission.timeLeft) + ' s';
      $('mission-timer').classList.toggle('warn', mission.timeLeft < 10);
    }
  }
}

function buildMissionMenu() {
  const menu = $('mission-menu');
  menu.innerHTML = '';
  for (const def of MISSIONS) {
    const b = document.createElement('button');
    b.innerHTML = def.icon + ' ' + def.title + '<small>' + def.desc + ' · +' + def.reward + ' ⭐</small>';
    b.addEventListener('click', () => { menu.style.display = 'none'; startMission(def); });
    menu.appendChild(b);
  }
}

// ============================== Minimap ==============================

function buildMinimapStatic() {
  const S = 118;
  const c = document.createElement('canvas');
  c.width = S * 2; c.height = S * 2;
  const ctx = c.getContext('2d');
  const N = 59;
  for (let iz = 0; iz < N; iz++) {
    for (let ix = 0; ix < N; ix++) {
      const wx = (ix / (N - 1) - 0.5) * WORLD_SIZE;
      const wz = (iz / (N - 1) - 0.5) * WORLD_SIZE;
      const y = terrainHeight(wx, wz);
      const t = clamp((y + 2.5) / 9, 0, 1);
      const col = y > curWorld.amp * 0.55 ? curWorld.gh
        : [curWorld.g1[0] + (curWorld.g2[0] - curWorld.g1[0]) * t,
           curWorld.g1[1] + (curWorld.g2[1] - curWorld.g1[1]) * t,
           curWorld.g1[2] + (curWorld.g2[2] - curWorld.g1[2]) * t];
      ctx.fillStyle = 'rgb(' + (col[0] * 255 | 0) + ',' + (col[1] * 255 | 0) + ',' + (col[2] * 255 | 0) + ')';
      ctx.fillRect(ix * 4, iz * 4, 4.2, 4.2);
    }
  }
  if (curWorld.lake) {
    const mx = (LAKE.x / WORLD_SIZE + 0.5) * S * 2, my = (LAKE.z / WORLD_SIZE + 0.5) * S * 2;
    ctx.fillStyle = '#2f6fb5';
    ctx.beginPath(); ctx.arc(mx, my, LAKE.r / WORLD_SIZE * S * 2, 0, 7); ctx.fill();
  }
  mmStatic = c;
}

function drawMinimap() {
  if (!mmStatic) return;
  const cv = $('minimap'), ctx = cv.getContext('2d');
  ctx.clearRect(0, 0, cv.width, cv.height);
  ctx.drawImage(mmStatic, 0, 0);
  const toMap = (wx, wz) => [(wx / WORLD_SIZE + 0.5) * cv.width, (wz / WORLD_SIZE + 0.5) * cv.height];
  // Marker
  for (const m of markers) {
    const [mx, my] = toMap(m.position.x, m.position.z);
    ctx.fillStyle = m.userData.kind === 'star' ? '#ffd75e' : '#35c8ff';
    ctx.beginPath(); ctx.arc(mx, my, 4, 0, 7); ctx.fill();
  }
  // Spieler (Dreieck in Fahrtrichtung; Karte: +z zeigt nach unten)
  const [pxm, pym] = toMap(px, pz);
  ctx.save();
  ctx.translate(pxm, pym);
  ctx.rotate(-heading);
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.moveTo(0, 7); ctx.lineTo(5, -6); ctx.lineTo(-5, -6); ctx.closePath();
  ctx.fill();
  ctx.restore();
}

// ============================== HUD & Toast ==============================

let toastTimer = null;
function toast(title, sub) {
  const t = $('toast');
  t.innerHTML = title + (sub ? '<span class="sub">' + sub + '</span>' : '');
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2400);
}

// ============================== Eingabe ==============================

function bindInput() {
  const map = {
    KeyW: 'gas', ArrowUp: 'gas', KeyS: 'brake', ArrowDown: 'brake',
    KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right', Space: 'hand',
  };
  addEventListener('keydown', e => {
    if (map[e.code]) { input[map[e.code]] = true; e.preventDefault(); }
    if (e.code === 'KeyV' && mode === 'play') switchVehicle(curVehicle === 'buggy' ? 'bike' : 'buggy');
    if (e.code === 'KeyF') toggleFullscreen();
    if (e.code === 'KeyR' && mode === 'play') resetCar();
    if (e.code === 'KeyP' && mode === 'play') togglePause();
    if (e.code === 'KeyM' && mode === 'play') toggleMissionMenu();
  });
  addEventListener('keyup', e => { if (map[e.code]) input[map[e.code]] = false; });

  // Touch
  const touch = [
    ['t-left', 'left'], ['t-right', 'right'], ['t-gas', 'gas'], ['t-brake', 'brake'],
  ];
  for (const [id, key] of touch) {
    const el = $(id);
    el.addEventListener('pointerdown', e => { input[key] = true; e.preventDefault(); });
    el.addEventListener('pointerup', () => input[key] = false);
    el.addEventListener('pointercancel', () => input[key] = false);
    el.addEventListener('pointerleave', () => input[key] = false);
  }
  if ('ontouchstart' in window || navigator.maxTouchPoints > 0) $('touch').style.display = 'block';
  addEventListener('pointerdown', () => audio.start(), { once: true });
}

function resetCar() {
  px = 0; pz = 0; speed = 0; air = false; vy = 0;
  py = terrainHeight(0, 0); lastGroundY = py; lastClimb = 0;
  heading = 0;
  toast('📍 Zurück am Start');
}

// ============================== Menüs ==============================

function startGame(worldKey) {
  audio.start();
  $('menu').classList.add('hidden');
  $('pause').classList.add('hidden');
  $('hud').style.display = 'block';
  buildWorld(worldKey);
  mode = 'play';
  paused = false;
  switchVehicle(curVehicle, false);
  toast('🚗 Los geht\'s!', 'Missionen über 🎯 starten');
}

function togglePause() {
  if (mode !== 'play') return;
  paused = !paused;
  $('pause').classList.toggle('hidden', !paused);
  if (paused) audio.update(0, 0);
}

function toggleMissionMenu() {
  const m = $('mission-menu');
  m.style.display = m.style.display === 'flex' ? 'none' : 'flex';
}

function toggleFullscreen() {
  const el = document.documentElement;
  const isFs = document.fullscreenElement || document.webkitFullscreenElement;
  if (!isFs) {
    if (el.requestFullscreen) el.requestFullscreen().catch(() => {});
    else if (el.webkitRequestFullscreen) el.webkitRequestFullscreen();
    else {
      // iOS-Safari (iPhone) unterstützt kein Vollbild-API
      toast('📱 Vollbild geht so:', 'Teilen-Menü öffnen → „Zum Home-Bildschirm“');
      return;
    }
  } else {
    if (document.exitFullscreen) document.exitFullscreen();
    else if (document.webkitExitFullscreen) document.webkitExitFullscreen();
  }
}

function bindButtons() {
  document.querySelectorAll('#menu [data-world]').forEach(b =>
    b.addEventListener('click', () => startGame(b.dataset.world)));
  $('btn-pause').addEventListener('click', togglePause);
  $('btn-full').addEventListener('click', toggleFullscreen);
  $('btn-missions').addEventListener('click', toggleMissionMenu);
  $('btn-vehicle').addEventListener('click', () => switchVehicle(curVehicle === 'buggy' ? 'bike' : 'buggy'));
  $('btn-reset').addEventListener('click', resetCar);
  $('p-resume').addEventListener('click', togglePause);
  $('p-menu').addEventListener('click', () => {
    paused = false; mode = 'menu';
    $('pause').classList.add('hidden');
    $('hud').style.display = 'none';
    $('menu').classList.remove('hidden');
    input.gas = input.brake = input.left = input.right = input.hand = false;
  });
  $('p-sound').addEventListener('click', () => {
    const on = audio.toggle();
    $('p-sound').textContent = on ? '🔊 Sound: an' : '🔇 Sound: aus';
  });
}

// ============================== Loop ==============================

function loop() {
  requestAnimationFrame(loop);
  const dt = Math.min(clock.getDelta(), 0.05);
  if (mode === 'play' && !paused) {
    updatePhysics(dt);
    updateMission(dt);
    $('speed').innerHTML = Math.round(Math.abs(speed) * 3.6) + ' <small>km/h</small>';
    drawMinimap();
  }
  if (mode === 'play' || scene.children.length) renderer.render(scene, camera);
}

bindButtons();
init();
