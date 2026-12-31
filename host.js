// Сервер дуэли из server.cjs, работающий в Web Worker у игрока-хоста.
"use strict";
// sim.js
var Hz = 128;
var dt = 1 / Hz;
var goal = 9;
var cap = [30, 7];
var clamp = (x, a, b) => Math.min(b, Math.max(a, x));
var walls = [];
function box(x, z, w, d, h, type, y = 0) {
  walls.push({ x, z, w, d, h, type, y });
}
for (let s of [-1, 1]) {
  box(0, s * 13.3, 22, 0.6, 5.2, "end");
  box(10.3 * s, 0, 0.6, 26, 4.6, "side");
  box(s * 6.4, s * 6.2, 5.4, 2.35, 2.55, "cargo");
  box(-s * 5.65, s * 7.2, 2.4, 1.7, 1.25, "crate");
  box(-s * 7.55, s * 7.2, 1.4, 1.7, 2.5, "crate");
  box(s * 1.95, s * 8.05, 2.05, 1.15, 1, "crate");
  box(-s * 2.4, s * 4.7, 2.25, 1.3, 1.7, "block");
  box(s * 6.8, -s * 0.45, 1.55, 3.4, 1.15, "block");
  box(s * 3.3, -s * 1.5, 1.45, 1.45, 1.35, "crate");
  box(-s * 8.8, s * 10.9, 2.1, 1.8, 1.15, "crate");
}
box(0, 0, 2.7, 1.35, 1.04, "block");
var site = { x: -3, z: 0, r: 3.12 };
var city = [];
function add(x, z, w, d, h, type = "house") {
  city.push({ x, z, w, d, h, type });
}
for (let j of [-1, 1]) {
  add(0, j * 14.3, 25, 0.6, 6.8, "facade");
  add(j * 12.3, 0, 0.6, 28, 6.1, "facade");
}
add(-9.75, -7.3, 4.5, 5.8, 5.4);
add(-1.3, -7.4, 5.4, 4.6, 4.8);
add(4.6, -8.25, 1.75, 5.25, 3.4, "plaster");
add(9.7, -2.8, 4.6, 4.9, 5.4);
add(3.45, 0.3, 3.4, 5.2, 6.1);
add(8.3, 5.2, 4.1, 2.3, 3.1, "plaster");
add(-8.95, 6.5, 3.1, 4.8, 4.85);
add(0.52, 7.2, 3.9, 3.5, 4.25);
add(-5.5, 2.6, 2.1, 1.42, 2.2, "cargoA");
add(-1.45, -1.7, 1.58, 1.6, 1.08, "cargoA");
add(-8.58, -0.8, 1.56, 2.2, 1.45, "cargoA");
add(-2.72, 8.36, 2.4, 1.5, 1.31, "cargoA");
add(8, -9.1, 1.86, 2.2, 1.32, "cargoA");
add(7, 1.8, 1.2, 1.4, 1.44, "cargoA");
add(4.4, 10.3, 1.6, 1.3, 1.26, "cargoA");
var layouts = [walls, city];
function input() {
  return { f: 0, r: 0, yaw: 0, pitch: 0, jump: false, duck: false, walk: false, fire: false, load: false, swap: -1, cast: -1, soft: false, use: false };
}
function player(i, g = 0, map = 0) {
  return {
    id: i,
    map,
    stock: [1, 1, 2, 1],
    blind: 0,
    using: 0,
    x: map ? i ? -5.72 : -4.65 : i ? -0.58 : 0.58,
    y: 0,
    z: map ? i ? -12.1 : 11.7 : i ? -11 : 11,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: i ? Math.PI : 0,
    pitch: 0,
    ground: true,
    crouch: 0,
    hp: 100,
    g,
    ammo: [...cap],
    cd: 0,
    loading: 0,
    raise: 0,
    rise: 0,
    side: 0,
    burst: 0,
    rest: 1,
    held: false,
    hop: false,
    flash: 0
  };
}
var eye = (p) => p.y + 1.61 - 0.52 * p.crouch;
function obstructed(x, y, z, map = 0) {
  return layouts[map].some((b) => y < b.h - 1e-3 && Math.abs(x - b.x) < b.w / 2 + 0.2899999 && Math.abs(z - b.z) < b.d / 2 + 0.2899999);
}
function move(p, c) {
  let walls2 = layouts[p.map];
  p.yaw = c.yaw;
  p.pitch = c.pitch;
  p.crouch = clamp(p.crouch + dt * (c.duck ? 6 : -6), 0, 1);
  let max = (p.g ? 5.9 : 5.35) * (1 - 0.65 * p.crouch) * (c.walk ? 0.49 : 1);
  let len = Math.max(1, Math.hypot(c.f, c.r)), sin = Math.sin(c.yaw), cos = Math.cos(c.yaw);
  let dx = (c.r * cos - c.f * sin) / len, dz = (-c.f * cos - c.r * sin) / len;
  if (p.ground && c.jump && !p.hop) {
    p.vy = 5.7;
    p.ground = false;
  }
  p.hop = c.jump;
  if (p.ground) {
    let v2 = Math.hypot(p.vx, p.vz), fr = Math.max(0, 1 - 6 * dt * Math.max(v2, 2.1) / (v2 || 1));
    p.vx *= fr;
    p.vz *= fr;
  }
  let a = clamp((p.ground ? max : 1.1) - p.vx * dx - p.vz * dz, 0, (p.ground ? 8 : 12) * max * dt);
  p.vx += a * dx;
  p.vz += a * dz;
  let v = Math.max(1, Math.hypot(p.vx, p.vz) / 6.6);
  p.vx /= v;
  p.vz /= v;
  for (let k of ["x", "z"]) {
    p[k] += p["v" + k] * dt;
    for (let b of walls2) {
      let w = b.w / 2 + 0.29, d = b.d / 2 + 0.29;
      if (p.y < b.h - 1e-3 && Math.abs(p.x - b.x) < w - 1e-7 && Math.abs(p.z - b.z) < d - 1e-7) {
        p[k] = b[k] + (p[k] > b[k] ? 1 : -1) * (k === "x" ? w : d);
        p["v" + k] = 0;
      }
    }
  }
  let floor = 0;
  for (let b of walls2) if (p.y >= b.h - 1e-3 && Math.abs(p.x - b.x) < b.w / 2 + 0.2899999 && Math.abs(p.z - b.z) < b.d / 2 + 0.2899999) floor = Math.max(floor, b.h);
  p.vy -= 14.6 * dt;
  p.y += p.vy * dt;
  p.ground = p.y <= floor;
  if (p.ground) {
    p.y = floor;
    p.vy = 0;
  }
}
var pattern = [0, 6e-4, -1e-3, -2e-3, -2e-3, 1e-3, 3e-3, 5e-3, 6e-3, 4e-3, 1e-3, -4e-3, -6e-3, -5e-3, -5e-3, -2e-3, 2e-3, 4e-3, 6e-3, 5e-3, 5e-3, 3e-3, -2e-3, -4e-3, -6e-3, -4e-3, -4e-3, 2e-3, 4e-3, 4e-3];
function weapon(p, c, random = Math.random) {
  let g = p.g;
  p.rest += dt;
  p.cd = Math.max(0, p.cd - dt);
  p.raise = Math.max(0, p.raise - dt);
  if (p.rest > (g ? 0.12 : 0.135)) {
    p.rise *= 0.919;
    p.side *= 0.919;
    if (p.rest > 0.35) p.burst = 0;
  }
  if (!p.hp || p.using) return;
  if (c.swap >= 0 && c.swap !== g) {
    p.g = c.swap;
    p.raise = 0.33;
    p.loading = 0;
    p.burst = 0;
    return;
  }
  if (p.loading > 0) {
    p.loading = Math.max(0, p.loading - dt);
    if (!p.loading) p.ammo[g] = cap[g];
  }
  if ((c.load || !p.ammo[g]) && p.ammo[g] < cap[g] && !p.loading && !p.raise && !p.cd) p.loading = g ? 1.65 : 2.24;
  let trigger = c.fire && (!g || !p.held);
  p.held = c.fire;
  if (!trigger || p.loading || p.cd || p.raise || !p.ammo[g]) return;
  let bloom = (7e-4 + (g ? 3e-3 : 15e-4) * Math.min(5, p.burst) + 6e-3 * Math.max(0, Math.hypot(p.vx, p.vz) - 1.25)) * (1 - 0.4 * p.crouch) + (p.ground ? 0 : 0.073);
  let y = p.yaw + p.side + (random() * 2 - 1) * bloom, t = p.pitch + p.rise + (random() * 2 - 1) * bloom;
  p.cd = g ? 0.23 : 0.1;
  p.ammo[g]--;
  p.rest = 0;
  p.flash++;
  p.rise = Math.min(0.085, p.rise + (g ? 0.049 : p.burst > 6 ? 4e-3 : 9e-3) * (1 - 0.17 * p.crouch));
  p.side += g ? 5e-3 : pattern[p.burst % 30] * 1.6;
  p.burst++;
  return { o: [p.x, eye(p), p.z], d: [-Math.sin(y) * Math.cos(t), Math.sin(t), -Math.cos(y) * Math.cos(t)], g, id: p.id };
}
function ray(o, d, x, y, z, w, h, l) {
  let lo = 0, hi = 120;
  for (let i = 0; i < 3; i++) {
    let m = [x, y, z][i] - o[i], s = [w, h, l][i], k = 1 / (d[i] || 1e-12), a = (m - s) * k, b = (m + s) * k;
    lo = Math.max(lo, Math.min(a, b));
    hi = Math.min(hi, Math.max(a, b));
    if (lo > hi) return Infinity;
  }
  return lo;
}
function trace(shot, p) {
  let { o, d, g } = shot, dist = d[1] < 0 ? -o[1] / d[1] : 100;
  for (let b of layouts[shot.map ?? p.map ?? 0]) dist = Math.min(dist, ray(o, d, b.x, b.h / 2, b.z, b.w / 2, b.h / 2, b.d / 2));
  let hit = "", y = eye(p);
  for (let [zone, height, hw, hh] of [["head", y, 0.153, 0.167], ["body", y - 0.46, 0.265, 0.295], ["legs", (p.y + y - 0.755) / 2, 0.218, (y - 0.755 - p.y) / 2]]) {
    let n = ray(o, d, p.x, height, p.z, hw, hh, hw * 0.93);
    if (n < dist) {
      dist = n;
      hit = zone;
    }
  }
  return { ...shot, at: o.map((v, i) => v + d[i] * dist), zone: hit, dmg: hit === "head" ? g ? 160 : 112 : hit === "body" ? g ? 55 : 35 : hit ? g ? 39 : 26 : 0 };
}
function match(guns, map = 0) {
  let m = { map, guns, score: [0, 0], round: 0 };
  reset(m);
  return m;
}
function reset(m) {
  m.fx = [];
  m.seq = 0;
  m.bomb = null;
  m.result = "";
  m.ps = m.guns.map((g, i) => player(i, g, m.map));
  m.round++;
  m.phase = "ready";
  m.left = 2 * Hz;
  m.winner = -1;
  m.hist = [];
}
function tick(m, cs, emit, rewind = [0, 0]) {
  if (m.phase === "done") return;
  if (--m.left <= 0) {
    if (m.phase === "ready") {
      m.phase = "live";
      m.left = 60 * Hz;
    } else if (m.phase === "end") {
      reset(m);
      return;
    } else if (m.map) {
      if (m.bomb) {
        emit({ event: "blast", kind: 4, x: m.bomb.x, y: 0.3, z: m.bomb.z });
        m.result = "\u0412\u0437\u0440\u044B\u0432 \u043D\u0430 A";
        end(m, 1);
      } else {
        m.result = "\u0412\u0440\u0435\u043C\u044F \u0432\u044B\u0448\u043B\u043E";
        end(m, 0);
      }
      return;
    } else {
      let diff = m.ps[0].hp - m.ps[1].hp;
      end(m, diff > 0 ? 0 : diff < 0 ? 1 : -1);
      return;
    }
  }
  if (m.phase === "ready") {
    for (let i = 0; i < 2; i++) {
      const c = cs[i], p = m.ps[i];
      p.yaw = c.yaw;
      p.pitch = c.pitch;
      if (c.swap === 0 || c.swap === 1) p.g = c.swap;
    }
  }
  if (m.phase !== "live") return;
  let ps = m.ps;
  for (let i = 0; i < 2; i++) if (ps[i].hp) move(ps[i], cs[i]);
  advanceUtility(m, cs, emit);
  if (m.phase !== "live") return;
  let dx = ps[1].x - ps[0].x, dz = ps[1].z - ps[0].z, l = Math.hypot(dx, dz) || 1e-4;
  if (ps[0].hp && ps[1].hp && l < 0.6 && Math.abs(ps[0].y - ps[1].y) < 1.4) {
    for (let i = 0; i < 2; i++) {
      let x = ps[i].x + (i ? 1 : -1) * dx * (0.6 - l) / l * 0.5, z = ps[i].z + (i ? 1 : -1) * dz * (0.6 - l) / l * 0.5;
      if (!obstructed(x, ps[i].y, z, m.map)) Object.assign(ps[i], { x, z });
    }
  }
  m.hist.push(ps.map(({ x, y, z, crouch }) => ({ x, y, z, crouch })));
  if (m.hist.length > 32) m.hist.shift();
  for (let i = 0; i < 2; i++) {
    let s = weapon(ps[i], cs[i]);
    if (!s) continue;
    s.map = m.map;
    let target = m.hist[Math.max(0, m.hist.length - 1 - rewind[i])][1 - i], other = ps[1 - i], hit = trace(s, other.hp ? target : { x: 999, y: 999, z: 999, crouch: 0 });
    if (hit.dmg) other.hp = Math.max(0, other.hp - hit.dmg);
    hit.kill = !!hit.dmg && !other.hp;
    emit(hit);
  }
  if (m.bomb) {
    if (!ps[0].hp) end(m, 1);
    return;
  }
  if (!ps[0].hp || !ps[1].hp) end(m, ps[0].hp ? 0 : ps[1].hp ? 1 : -1);
}
function end(m, i) {
  m.winner = i;
  if (i >= 0) m.score[i]++;
  m.phase = m.score[i] >= goal ? "done" : "end";
  m.left = 2 * Hz;
}
function canUse(m, p) {
  if (!m.map || !p.hp || !p.ground || p.y > 0.1 || m.phase !== "live") return false;
  if (p.id === 1) return !m.bomb && Math.hypot(p.x - site.x, p.z - site.z) < site.r;
  return !!m.bomb && Math.hypot(p.x - m.bomb.x, p.z - m.bomb.z) < 1.48;
}
function clearLine(map, a, b) {
  const d = b.map((v, i) => v - a[i]);
  return !layouts[map].some((w) => ray(a, d, w.x, w.h / 2, w.z, w.w / 2, w.h / 2, w.d / 2) < 0.999);
}
function wound(m, f, p, damage, emit) {
  if (!p.hp) return;
  p.hp = Math.max(0, p.hp - damage);
  emit({ event: "damage", id: f.owner, victim: p.id, kind: f.kind, dmg: damage, kill: !p.hp, at: [p.x, eye(p) - 0.35, p.z] });
}
function burst(m, f, emit) {
  f.active = true;
  f.age = 0;
  f.life = [16, 7, 0.18, 0.42][f.kind];
  emit({ event: "blast", kind: f.kind, x: f.x, y: f.y, z: f.z });
  let origin = [f.x, f.y, f.z];
  if (f.kind === 2 || f.kind === 3) for (let p of m.ps) {
    const y = eye(p) - (f.kind === 3 ? 0.64 : 0), x = f.x - p.x, z = f.z - p.z;
    let l = Math.max(0.01, Math.hypot(x, f.y - y, z));
    if (!clearLine(m.map, origin, [p.x, y, p.z])) continue;
    if (f.kind === 2) {
      let dot = (-(x * Math.sin(p.yaw) + z * Math.cos(p.yaw)) * Math.cos(p.pitch) + (f.y - y) * Math.sin(p.pitch)) / l;
      const time = clamp(1.15 - l / 26, 0, 1) * (0.38 + 2.92 * clamp((dot + 0.36) * 0.8, 0, 1));
      p.blind = Math.max(p.blind, time);
    } else if (l < 9.5) wound(m, f, p, Math.ceil(107 * Math.exp(-l * l / 23)), emit);
  }
}
function projectile(m, f, emit) {
  if (f.rest) {
    if (f.age > 1.36) burst(m, f, emit);
    return;
  }
  f.vy -= 11 * dt;
  let bounce = 0, floor = false;
  for (let axis of ["x", "z", "y"]) {
    let vk = "v" + axis, old = f[axis], v = f[vk];
    f[axis] += v * dt;
    let blocked = f.y < 0.084 || Math.abs(f.x) > (m.map ? 11.9 : 9.9) || Math.abs(f.z) > (m.map ? 13.9 : 12.9);
    if (!blocked) blocked = layouts[m.map].some((w) => Math.abs(f.x - w.x) < w.w / 2 + 0.08 && Math.abs(f.z - w.z) < w.d / 2 + 0.08 && f.y < w.h + 0.08);
    if (blocked) {
      f[axis] = old;
      f[vk] = -v * 0.42;
      bounce = Math.max(bounce, Math.abs(v));
      if (axis === "y" && v < 0) {
        floor = true;
        f.vx *= 0.7;
        f.vz *= 0.7;
        if (Math.abs(f.vy) < 0.62) f.rest = true;
      }
    }
  }
  if (bounce > 2.3) emit({ event: "bounce", kind: f.kind, x: f.x, y: f.y, z: f.z });
  if (f.kind === 1 && floor || f.kind === 0 && f.age > 1.36 && floor || (f.kind === 2 || f.kind === 3) && f.age >= 1.53) burst(m, f, emit);
  if (f.age > 5.5 && !f.active) f.life = 0;
}
function advanceUtility(m, cs, emit) {
  for (let i = 0; i < 2; i++) {
    let p = m.ps[i], c = cs[i];
    p.blind = Math.max(0, p.blind - dt);
    if (c.use && !c.fire && !c.jump && !c.f && !c.r && canUse(m, p)) {
      p.using += dt;
      p.loading = 0;
      if (p.using >= (i ? 3.2 : 5)) {
        if (i) {
          m.bomb = { x: p.x, z: p.z };
          m.left = 35 * Hz;
          p.using = 0;
          emit({ event: "plant", id: i });
        } else {
          m.result = "\u041E\u0431\u0435\u0437\u0432\u0440\u0435\u0436\u0435\u043D\u043E";
          end(m, 0);
          return;
        }
      }
    } else p.using = 0;
    let kind = c.cast;
    if (!p.hp || !p.stock[kind] || p.raise || p.using || p.cd) continue;
    p.stock[kind]--;
    p.raise = 0.64;
    p.loading = 0;
    const pitch = clamp(p.pitch + 0.15, -1.45, 1.52), v = c.soft ? 6.2 : 16.3, flat = Math.cos(pitch) * v;
    m.fx.push({
      uid: ++m.seq,
      kind,
      owner: i,
      active: false,
      age: 0,
      life: 8,
      x: p.x,
      y: eye(p) - 0.06,
      z: p.z,
      vx: p.vx * 0.9 - Math.sin(p.yaw) * flat,
      vz: p.vz * 0.9 - Math.cos(p.yaw) * flat,
      vy: p.vy * 0.7 + Math.sin(pitch) * v
    });
    emit({ event: "throw", id: i, kind });
  }
  for (let f of m.fx) {
    f.age += dt;
    f.life -= dt;
    if (!f.active) projectile(m, f, emit);
  }
  for (let f of m.fx) {
    if (!f.active || f.kind !== 1) continue;
    if (m.fx.some((a) => a.active && a.kind === 0 && Math.hypot(a.x - f.x, a.z - f.z, a.y - f.y) < 5.45)) {
      f.life = 0;
      emit({ event: "out" });
      continue;
    }
    if (f.age >= (f.next || 0)) {
      f.next = f.age + 0.19;
      for (let p of m.ps) if (Math.hypot(p.x - f.x, p.z - f.z) < Math.min(3.12, 0.88 + f.age * 3.8) && Math.abs(p.y - f.y) < 0.94 && clearLine(m.map, [f.x, f.y, f.z], [p.x, p.y + 0.32, p.z])) {
        wound(m, f, p, Math.min(10, 3 + Math.floor(f.age * 6)), emit);
      }
    }
  }
  m.fx = m.fx.filter((f) => f.life > 0);
}

var games = /* @__PURE__ */ new Set();
var clients = /* @__PURE__ */ new Set();
var wait = [];
var frames = 0;
var rate = 0;
// Вместо WebSocket: каждое соединение живёт в основном потоке, сюда приходят только сообщения.
var links = new Map();
function link(id) {
  const on = {};
  return {
    on: (name, fn) => on[name] = fn,
    emit: (name, data) => on[name]?.(data),
    readyState: 1,
    bufferedAmount: 0,
    send: (data) => postMessage({ id, data }),
    ping: () => postMessage({ id, ping: true }),
    terminate() {
      if (!links.delete(id)) return;
      this.readyState = 3;
      postMessage({ id, close: true });
      this.emit("close");
    }
  };
}
self.onmessage = ({ data: { id, type, data } }) => {
  if (type === "open") {
    const socket = link(id);
    links.set(id, socket);
    connect(socket);
  } else if (type === "close") links.get(id)?.terminate();
  else links.get(id)?.emit(type, data);
};
function send(p, t, data = {}) {
  if (p.ws.readyState === 1 && p.ws.bufferedAmount < 65536) p.ws.send(JSON.stringify({ t, ...data }));
}
function leave(p) {
  if (wait.includes(p)) wait.splice(wait.indexOf(p), 1);
  let pair = p.pair;
  if (!pair) return;
  clearTimeout(pair.timer);
  games.delete(pair);
  for (let x of pair.players) {
    x.pair = null;
    send(x, "left", { self: x === p });
  }
}
function pairUp(map) {
  let players = wait.filter((p) => p.map === map).slice(0, 2);
  if (players.length === 2) {
    for (let p of players) wait.splice(wait.indexOf(p), 1);
    const pair = { players };
    pair.timer = setTimeout(() => {
      for (let p of players) {
        p.pair = null;
        send(p, "expired");
      }
    }, 12e3);
    players.forEach((p, i) => {
      Object.assign(p, { pair, ok: false, id: i });
      send(p, "found", { name: players[1 - i].name });
    });
  }
}
function controls(p, c) {
  if (!Number.isFinite(c.yaw) || !Number.isFinite(c.pitch)) return;
  let prev2 = p.c;
  p.c = {
    yaw: clamp(c.yaw, -1e4, 1e4),
    pitch: clamp(c.pitch, -1.52, 1.52),
    f: Math.sign(+c.f || 0),
    r: Math.sign(+c.r || 0),
    cast: [0, 1, 2, 3].includes(c.cast) ? c.cast : prev2.cast,
    soft: prev2.cast >= 0 ? prev2.soft : !!c.soft,
    use: !!c.use,
    jump: !!c.jump,
    duck: !!c.duck,
    walk: !!c.walk,
    fire: !!c.fire,
    load: !!c.load || prev2.load,
    swap: [0, 1].includes(c.swap) ? c.swap : prev2.swap
  };
  if (!prev2.fire && p.c.fire) p.click = true;
  p.last = performance.now();
}
function connect(socket) {
  const p = { ws: socket, ping: 50, budget: 350, missed: 0 };
  clients.add(p);
  send(p, "hello", { hz: Hz });
  socket.on("pong", () => {
    p.missed = 0;
    p.ping = Math.min(350, performance.now() - p.sent);
    send(p, "ping", { ms: Math.round(p.ping) });
  });
  socket.on("error", () => socket.terminate());
  socket.on("close", () => {
    clients.delete(p);
    leave(p);
  });
  socket.on("message", (buf) => {
    if (--p.budget < 0) return;
    let c;
    try {
      c = JSON.parse(buf);
    } catch {
      return;
    }
    if (!c || typeof c.t !== "string") return;
    let pair = p.pair;
    if (c.t === "leave") return leave(p);
    if (c.t === "queue" && !pair && !wait.includes(p)) {
      p.name = String(c.name || "\u0418\u0433\u0440\u043E\u043A").replace(/[^\p{L}0-9_ -]/gu, "").trim().slice(0, 16) || "\u0418\u0433\u0440\u043E\u043A";
      p.map = Number(c.map === 1);
      p.g = Number(c.g === 1);
      wait.push(p);
      send(p, "queue");
      pairUp(p.map);
    } else if (c.t === "accept" && pair && !pair.m) {
      p.ok = true;
      if (pair.players.every((x) => x.ok)) {
        clearTimeout(pair.timer);
        pair.m = match(pair.players.map((x) => x.g), p.map);
        pair.timer = setTimeout(() => {
          for (let p2 of pair.players) {
            p2.pair = null;
            send(p2, "expired");
          }
        }, 3e4);
        for (let x of pair.players) {
          x.loaded = false;
          x.c = input();
          x.c.yaw = x.id * Math.PI;
          x.click = false;
          x.last = performance.now();
          send(x, "start", { map: x.map, id: x.id, guns: pair.m.guns, names: pair.players.map((a) => a.name) });
        }
      }
    } else if (c.t === "loaded" && pair?.m && !p.loaded) {
      p.loaded = true;
      if (pair.players.every((x) => x.loaded)) {
        clearTimeout(pair.timer);
        games.add(pair);
      }
    } else if (c.t === "input" && pair?.m) controls(p, c);
  });
}
function step() {
  frames++;
  for (let pair of games) {
    const { players, m } = pair;
    const cs = players.map((p) => {
      if (performance.now() - p.last > 450) {
        p.c = { ...input(), yaw: p.c.yaw, pitch: p.c.pitch };
        p.click = false;
      }
      let c = { ...p.c, fire: p.click || p.c.fire };
      p.c.load = false;
      p.c.cast = -1;
      p.c.swap = -1;
      p.click = false;
      return c;
    });
    let old = m.phase;
    tick(m, cs, (h) => players.forEach((p) => send(p, "hit", h)), players.map((p) => Math.round(Math.min(210, p.ping + 47) * Hz / 1e3)));
    if (frames % 4 === 0 || old !== m.phase) {
      const { phase, ps, round, score, left, winner, map, fx, bomb, result } = m;
      for (let p of players) send(p, "state", { phase, ps, round, score, left, winner, map, fx, bomb, result });
      if (phase === "done") {
        games.delete(pair);
        for (let p of players) p.pair = null;
      }
    }
  }
}
var prev = performance.now();
var acc = 0;
setInterval(() => {
  let t = performance.now();
  acc += Math.min(t - prev, 250);
  prev = t;
  while (acc >= 1e3 / Hz) {
    step();
    acc -= 1e3 / Hz;
  }
}, 2);
setInterval(() => {
  rate = frames;
  frames = 0;
  for (let p of clients) p.budget = 350;
}, 1e3);
setInterval(() => {
  for (let p of clients) {
    if (p.missed >= 5) {
      p.ws.terminate();
      continue;
    }
    p.missed++;
    p.sent = performance.now();
    p.ws.ping();
  }
}, 3e3);
