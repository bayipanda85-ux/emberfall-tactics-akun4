// Emberfall Accord — a complete original turn-based tactics game.
// Grid movement with terrain costs, initiative order, attack forecasts
// (cover / high ground / flanking), four hero abilities with cooldowns,
// status effects (burn, root, shield), counterattacks, an enemy AI that
// pathfinds and focus-fires, three hand-built chapters, difficulty modes,
// scoring with ranks, synthesized sound, and full keyboard + mouse play.
// Static files only: no network, no assets, no build step.

import { COLS, ROWS, CLASSES, HEROES, CHAPTERS, terrainAt, terrainCode } from "./data.js";
import { roundRect, drawTerrainTile, drawUnitFigure, drawLantern, drawSkyBackdrop } from "./art.js";
import { audioInit, audioToggleMute, audioMuted, sfx, musicStart } from "./audio.js";

const W = 1280, H = 480;
const BOARD_X = 22, BOARD_Y = 74, TILE_W = 65, TILE_H = 54;
const PANEL_X = 694;
const params = new URLSearchParams(location.search);
const SHOT = params.get("shot") || "";
let rngState = (parseInt(params.get("seed") || "20261213", 10) >>> 0) || 1;
function rand() { // mulberry32 — seeded so screenshots and tests repeat
  rngState = (rngState + 0x6d2b79f5) >>> 0;
  let t = rngState;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");

const G = {
  screen: "title", // title | battle | clear | victory | defeat
  chapterIdx: 0, chapter: CHAPTERS[0], units: [], order: [], turnIdx: 0,
  round: 1, active: null, moved: false, acted: false, abilityMode: false,
  hover: null, cursor: { x: 1, y: 3 }, reach: new Map(), pathPreview: [],
  log: [], particles: [], floaters: [], anim: null, enemyTimer: 0,
  difficulty: 1, // 0 Story, 1 Accord, 2 Ashen
  kills: 0, losses: 0, totalRounds: 0, startedAt: 0, help: false,
  buttons: [], shake: 0, flash: null, message: "",
};
const DIFF = [
  { name: "Story", foeHp: 0.85, foeDmg: 0.8, score: 0.8 },
  { name: "Accord", foeHp: 1, foeDmg: 1, score: 1 },
  { name: "Ashen", foeHp: 1.15, foeDmg: 1.2, score: 1.35 },
];

function log(text, color) {
  G.log.unshift({ text, color: color || "#d8e2ee" });
  G.log = G.log.slice(0, 6);
}
function unitAt(x, y) {
  return G.units.find((u) => u.alive && u.x === x && u.y === y) || null;
}
function tileCenter(x, y) {
  return { cx: BOARD_X + x * TILE_W + TILE_W / 2, cy: BOARD_Y + y * TILE_H + TILE_H / 2 };
}
function manhattan(a, b) { return Math.abs(a.x - b.x) + Math.abs(a.y - b.y); }

// ---------- chapter setup ----------
function makeUnit(key, name, team, x, y, seed) {
  const def = CLASSES[key];
  const hpMul = team === "foe" ? DIFF[G.difficulty].foeHp : 1;
  const maxHp = Math.round(def.hp * hpMul);
  return {
    key, name, team, x, y, def, seed, alive: true,
    hp: maxHp, maxHp, facing: team === "hero" ? 1 : -1,
    cooldown: 0, burn: 0, rooted: false, shield: 0,
    px: 0, py: 0, lunge: 0, flashT: 0,
  };
}
function startChapter(idx, keepHeroHp) {
  G.chapterIdx = idx;
  G.chapter = CHAPTERS[idx];
  const oldHp = {};
  if (keepHeroHp) for (const u of G.units) if (u.team === "hero") oldHp[u.name] = u.hp;
  G.units = [];
  G.chapter.heroes.forEach(([heroIdx, x, y], i) => {
    const hero = HEROES[heroIdx];
    const u = makeUnit(hero.key, hero.name, "hero", x, y, i + 1);
    if (keepHeroHp && oldHp[hero.name] !== undefined) {
      u.hp = Math.max(1, Math.min(u.maxHp, oldHp[hero.name] + 8)); // rest between chapters
    }
    G.units.push(u);
  });
  G.chapter.foes.forEach(([key, name, x, y], i) => {
    G.units.push(makeUnit(key, name, "foe", x, y, 20 + i));
  });
  G.round = 1; G.turnIdx = 0; G.anim = null; G.abilityMode = false;
  G.particles = []; G.floaters = [];
  buildOrder();
  G.screen = "battle";
  log(`${G.chapter.name} — ${G.chapter.objective}`, "#ffd98a");
  beginActivation();
}
function buildOrder() {
  G.order = G.units.filter((u) => u.alive).sort((a, b) =>
    b.def.speed - a.def.speed || (a.team === b.team ? a.seed - b.seed : a.team === "hero" ? -1 : 1));
}
function newGame() {
  G.kills = 0; G.losses = 0; G.totalRounds = 0; G.log = [];
  G.startedAt = performance.now();
  startChapter(0, false);
}

// ---------- movement / targeting rules ----------
function reachableTiles(unit) {
  // Dijkstra over terrain costs; walls, rivers and units block.
  const budget = unit.rooted ? 0 : unit.def.move;
  const dist = new Map(); const prev = new Map();
  const key = (x, y) => x + "," + y;
  dist.set(key(unit.x, unit.y), 0);
  const queue = [[0, unit.x, unit.y]];
  while (queue.length) {
    queue.sort((a, b) => a[0] - b[0]);
    const [d, x, y] = queue.shift();
    if (d > dist.get(key(x, y))) continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= COLS || ny >= ROWS) continue;
      const terr = terrainAt(G.chapter, nx, ny);
      if (!terr.pass) continue;
      const occ = unitAt(nx, ny);
      if (occ && occ !== unit) continue;
      const nd = d + terr.cost;
      if (nd > budget) continue;
      if (nd < (dist.get(key(nx, ny)) ?? 999)) {
        dist.set(key(nx, ny), nd);
        prev.set(key(nx, ny), key(x, y));
        queue.push([nd, nx, ny]);
      }
    }
  }
  dist.delete(key(unit.x, unit.y));
  return { dist, prev };
}
function pathTo(reach, unit, x, y) {
  const path = [];
  let cur = x + "," + y;
  const start = unit.x + "," + unit.y;
  while (cur && cur !== start) {
    const [px, py] = cur.split(",").map(Number);
    path.unshift({ x: px, y: py });
    cur = reach.prev.get(cur);
  }
  return path;
}
function hasLineOfSight(a, b) {
  // Ruin walls block ranged shots; units and pines do not.
  const steps = Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y)) * 2;
  for (let i = 1; i < steps; i++) {
    const x = Math.round(a.x + (b.x - a.x) * (i / steps));
    const y = Math.round(a.y + (b.y - a.y) * (i / steps));
    if ((x !== a.x || y !== a.y) && (x !== b.x || y !== b.y)) {
      if (terrainAt(G.chapter, x, y).blocks) return false;
    }
  }
  return true;
}
function canAttackFrom(attacker, from, target, rangeOverride) {
  const range = rangeOverride ?? attacker.def.range;
  const d = Math.abs(from.x - target.x) + Math.abs(from.y - target.y);
  if (d < 1 || d > range) return false;
  if (range > 1 && !hasLineOfSight(from, target)) return false;
  return true;
}
function forecast(attacker, target, fromPos) {
  const from = fromPos || attacker;
  const terrA = terrainAt(G.chapter, from.x, from.y);
  const terrT = terrainAt(G.chapter, target.x, target.y);
  const heightBonus = (terrA.height - terrT.height) * 10;
  const cover = attacker.def.range > 1 ? terrT.cover : 0;
  const flanked = G.units.some((u) => u.alive && u.team === attacker.team &&
    u !== attacker && manhattan(u, target) === 1);
  const hit = Math.max(35, Math.min(97,
    attacker.def.hit + heightBonus - cover + (flanked ? 12 : 0)));
  const dmgMul = attacker.team === "foe" ? DIFF[G.difficulty].foeDmg : 1;
  const dmg = Math.max(1, Math.round(attacker.def.dmg * dmgMul) +
    (terrA.height > terrT.height ? 2 : 0) + (flanked ? 3 : 0));
  return { hit, dmg, cover, heightBonus, flanked };
}

// ---------- combat resolution ----------
function spawnParticles(cx, cy, color, n, speed) {
  for (let i = 0; i < n; i++) {
    const a = rand() * Math.PI * 2, v = (0.4 + rand()) * (speed || 90);
    G.particles.push({
      x: cx, y: cy, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 40,
      life: 0.55 + rand() * 0.4, t: 0, color, r: 1.6 + rand() * 2.6,
    });
  }
}
function floater(x, y, text, color, big) {
  const c = tileCenter(x, y);
  G.floaters.push({ x: c.cx, y: c.cy - 34, text, color, t: 0, big: !!big });
}
function applyDamage(target, rawDmg, sourceName) {
  let dmg = rawDmg;
  if (target.shield > 0) {
    const absorbed = Math.min(target.shield, dmg);
    target.shield -= absorbed; dmg -= absorbed;
    if (absorbed) floater(target.x, target.y, `shield -${absorbed}`, "#9ad1ff");
  }
  target.hp -= dmg;
  target.flashT = 0.25;
  floater(target.x, target.y, dmg > 0 ? `-${dmg}` : "blocked", "#ff9a7a", dmg >= 12);
  const c = tileCenter(target.x, target.y);
  spawnParticles(c.cx, c.cy - 18, target.team === "hero" ? "#ffb35c" : "#c9b8a8", 14, 110);
  if (target.hp <= 0 && target.alive) {
    target.hp = 0; target.alive = false;
    sfx.death();
    floater(target.x, target.y, "FALLEN", "#ffffff", true);
    log(`${target.name} falls${sourceName ? " to " + sourceName : ""}.`,
      target.team === "hero" ? "#ff9a7a" : "#a8e6a1");
    if (target.team === "foe") G.kills++; else G.losses++;
    spawnParticles(c.cx, c.cy - 16, "#ffe9b0", 26, 140);
  } else if (dmg > 0) sfx.hurt();
  return dmg;
}
function resolveAttack(attacker, target, opts) {
  const o = opts || {};
  const fc = forecast(attacker, target);
  const dmg = o.fixedDmg ?? fc.dmg;
  const hitChance = o.alwaysHit ? 100 : fc.hit;
  attacker.facing = target.x >= attacker.x ? 1 : -1;
  attacker.lunge = 0.28;
  if (attacker.key === "bow" || attacker.key === "stinger") sfx.bow();
  else if (attacker.key === "mage" || attacker.key === "hexer") sfx.fire();
  else sfx.sword();
  const tc = tileCenter(target.x, target.y);
  if (attacker.def.range > 1) { // projectile trail
    const ac = tileCenter(attacker.x, attacker.y);
    for (let i = 0; i < 12; i++) {
      G.particles.push({
        x: ac.cx + (tc.cx - ac.cx) * (i / 12), y: ac.cy - 26 + (tc.cy - ac.cy) * (i / 12),
        vx: 0, vy: 0, life: 0.3, t: -i * 0.016, color: attacker.def.color, r: 2.4,
      });
    }
  }
  if (rand() * 100 < hitChance) {
    log(`${attacker.name} hits ${target.name} for ${dmg}` +
      (fc.flanked && !o.fixedDmg ? " (flanked!)" : "") + ".",
      attacker.team === "hero" ? "#d8e2ee" : "#ffb8a8");
    applyDamage(target, dmg, attacker.name);
    if (o.onHit) o.onHit(target);
    // counterattack: defender answers at 60% if the attacker is in reach
    if (!o.noCounter && target.alive && attacker.alive &&
        canAttackFrom(target, target, attacker)) {
      const cf = forecast(target, attacker);
      if (rand() * 100 < cf.hit) {
        const cd = Math.max(1, Math.round(cf.dmg * 0.6));
        log(`${target.name} counters for ${cd}.`, "#c9d4e2");
        applyDamage(attacker, cd, target.name);
      } else {
        floater(attacker.x, attacker.y, "counter missed", "#aebdd0");
      }
    }
  } else {
    sfx.miss();
    floater(target.x, target.y, "MISS", "#aebdd0", true);
    log(`${attacker.name} misses ${target.name} (${hitChance}% to hit).`, "#aebdd0");
  }
  checkChapterEnd();
}
function checkChapterEnd() {
  if (G.screen !== "battle") return true;
  const heroesAlive = G.units.some((u) => u.team === "hero" && u.alive);
  const foesAlive = G.units.some((u) => u.team === "foe" && u.alive);
  if (!foesAlive) {
    G.totalRounds += G.round;
    if (G.chapterIdx >= CHAPTERS.length - 1) {
      G.screen = "victory"; sfx.win();
      log("The Ashen Court breaks. Veyra keeps its lanterns.", "#ffd98a");
    } else {
      G.screen = "clear"; sfx.win();
      log(`${G.chapter.name} cleared in ${G.round} rounds (par ${G.chapter.par}).`, "#ffd98a");
    }
    return true;
  }
  if (!heroesAlive) {
    G.screen = "defeat"; sfx.lose();
    log("The last lantern goes out…", "#ff9a7a");
    return true;
  }
  return false;
}
function finalScore() {
  const heroesAlive = G.units.filter((u) => u.team === "hero" && u.alive).length;
  const parTotal = CHAPTERS.reduce((s, c) => s + c.par, 0);
  const speedBonus = Math.max(0, (parTotal + 6 - G.totalRounds)) * 40;
  const raw = G.kills * 70 + heroesAlive * 140 + speedBonus + 250;
  return Math.round(raw * DIFF[G.difficulty].score);
}
function finalRank(score) {
  if (score >= 2100) return "S — Lanternkeeper";
  if (score >= 1750) return "A — Bridge Warden";
  if (score >= 1400) return "B — Accord Blade";
  return "C — Ember Carrier";
}

// ---------- turn flow ----------
function beginActivation() {
  if (checkChapterEnd()) return;
  // advance to the next living unit in initiative order
  let guard = 0;
  while (guard++ < 60) {
    if (G.turnIdx >= G.order.length) {
      G.round++; G.turnIdx = 0; buildOrder();
      log(`— Round ${G.round} —`, "#8fa8c8");
    }
    const unit = G.order[G.turnIdx];
    if (unit && unit.alive) { G.active = unit; break; }
    G.turnIdx++;
  }
  const u = G.active;
  if (!u) return;
  G.moved = false; G.acted = false; G.abilityMode = false;
  G.cursor = { x: u.x, y: u.y };
  if (u.cooldown > 0) u.cooldown--;
  const terr = terrainAt(G.chapter, u.x, u.y);
  if (u.burn > 0) {
    u.burn--;
    log(`${u.name} burns for 3.`, "#ffb35c");
    floater(u.x, u.y, "burn -3", "#ffb35c");
    u.hp -= 3;
    if (u.hp <= 0) { u.hp = 0; u.alive = false; if (u.team === "foe") G.kills++; else G.losses++; }
    if (checkChapterEnd()) return;
    if (!u.alive) { endActivation(); return; }
  }
  if (terr.heal && u.hp < u.maxHp) {
    const healed = Math.min(terr.heal, u.maxHp - u.hp);
    u.hp += healed; sfx.heal();
    floater(u.x, u.y, `shrine +${healed}`, "#a8e6a1");
  }
  if (terr.burn) {
    log(`${u.name} stands in an ember vent (-${terr.burn}).`, "#ffb35c");
    applyDamage(u, terr.burn, "the vent");
    if (checkChapterEnd()) return;
    if (!u.alive) { endActivation(); return; }
  }
  G.reach = reachableTiles(u);
  G.pathPreview = [];
  if (u.team === "hero") {
    sfx.turn();
    log(`${u.name} (${u.def.title}) — move ${u.rooted ? 0 : u.def.move}, ` +
      `range ${u.def.range}${u.cooldown ? `, ability in ${u.cooldown}` : ", ability ready"}.`,
      "#ffe9b0");
  } else {
    G.enemyTimer = 0.55; // brief beat so the player sees whose turn it is
  }
}
function endActivation() {
  if (G.active) G.active.rooted = false;
  G.turnIdx++;
  G.abilityMode = false;
  beginActivation();
}
function animateMove(unit, path, done) {
  if (!path.length) { done(); return; }
  sfx.move();
  G.anim = {
    type: "move", unit, path, t: 0, per: 0.13,
    from: { x: unit.x, y: unit.y }, done,
  };
}
function playerMoveTo(x, y) {
  const u = G.active;
  const path = pathTo(G.reach, u, x, y);
  if (!path.length) return;
  G.moved = true;
  animateMove(u, path, () => {
    u.x = x; u.y = y; u.px = 0; u.py = 0;
    G.reach = { dist: new Map(), prev: new Map() };
    log(`${u.name} moves to ${String.fromCharCode(65 + x)}${y + 1} ` +
      `(${terrainAt(G.chapter, x, y).name}).`, "#c9d4e2");
  });
}
function playerAttack(target) {
  const u = G.active;
  G.acted = true;
  resolveAttack(u, target, {
    onHit: (t) => { if (u.key === "mend" && t.key === "husk") t.rooted = true; },
  });
  if (G.screen === "battle") setTimeout(() => { if (G.screen === "battle") endActivation(); }, 420);
}

// ---------- hero abilities ----------
function abilityTargets(unit) {
  // Tiles the player may click while ability mode is armed.
  const tiles = [];
  if (unit.key === "blade") return [{ x: unit.x, y: unit.y }]; // self: arc around
  const range = unit.key === "bow" ? 5 : unit.key === "mage" ? 4 : 3;
  for (let x = 0; x < COLS; x++) for (let y = 0; y < ROWS; y++) {
    const d = Math.abs(x - unit.x) + Math.abs(y - unit.y);
    if (d < 1 || d > range) continue;
    if (!hasLineOfSight(unit, { x, y })) continue;
    const occ = unitAt(x, y);
    if (unit.key === "mend") { if (occ && occ.team === "hero") tiles.push({ x, y }); }
    else if (unit.key === "bow") { if (occ && occ.team === "foe") tiles.push({ x, y }); }
    else tiles.push({ x, y }); // mage: any tile, 3x3 splash
  }
  return tiles;
}
function useAbility(unit, tx, ty) {
  unit.cooldown = unit.def.cooldown;
  G.acted = true; G.abilityMode = false;
  if (unit.key === "blade") {
    sfx.sword(); G.shake = 0.25;
    log(`${unit.name} unleashes Sundering Arc!`, "#ffd98a");
    const foes = G.units.filter((u) => u.alive && u.team === "foe" && manhattan(u, unit) === 1);
    for (const foe of foes) {
      applyDamage(foe, 8, unit.name);
      const dx = Math.sign(foe.x - unit.x), dy = Math.sign(foe.y - unit.y);
      const nx = foe.x + dx, ny = foe.y + dy;
      if (foe.alive && nx >= 0 && ny >= 0 && nx < COLS && ny < ROWS &&
          terrainAt(G.chapter, nx, ny).pass && !unitAt(nx, ny)) {
        foe.x = nx; foe.y = ny; floater(nx, ny, "shoved!", "#ffe9b0");
      }
    }
    if (!foes.length) log("…but no foe stands adjacent.", "#aebdd0");
  } else if (unit.key === "bow") {
    const target = unitAt(tx, ty);
    log(`${unit.name} fires a Pinning Volley at ${target.name}.`, "#ffd98a");
    resolveAttack(unit, target, {
      fixedDmg: 7, noCounter: true,
      onHit: (t) => { t.rooted = true; floater(t.x, t.y, "ROOTED", "#a8e6a1", true); },
    });
  } else if (unit.key === "mage") {
    sfx.fire(); G.shake = 0.4;
    G.flash = { x: tx, y: ty, t: 0.45 };
    log(`${unit.name} calls Emberfall on ${String.fromCharCode(65 + tx)}${ty + 1}!`, "#ffd98a");
    for (let x = tx - 1; x <= tx + 1; x++) for (let y = ty - 1; y <= ty + 1; y++) {
      const c = tileCenter(x, y);
      spawnParticles(c.cx, c.cy - 10, "#ff9e4a", 16, 130);
      const occ = unitAt(x, y);
      if (occ && occ.team === "foe") {
        applyDamage(occ, 9, unit.name);
        if (occ.alive) { occ.burn = 2; floater(x, y, "BURNING", "#ffb35c"); }
      } else if (occ && occ.team === "hero" && occ !== unit) {
        applyDamage(occ, 4, "friendly fire");
      }
    }
  } else if (unit.key === "mend") {
    const target = unitAt(tx, ty);
    sfx.heal();
    const healed = Math.min(12, target.maxHp - target.hp);
    target.hp += healed; target.shield += 6;
    floater(tx, ty, `+${healed} HP`, "#a8e6a1", true);
    floater(tx, ty, "ward +6", "#9ad1ff");
    const c = tileCenter(tx, ty);
    spawnParticles(c.cx, c.cy - 20, "#a8e6ff", 20, 70);
    log(`${unit.name} mends ${target.name} (+${healed}, shield 6).`, "#a8e6a1");
  }
  if (!checkChapterEnd() && G.screen === "battle") {
    setTimeout(() => { if (G.screen === "battle") endActivation(); }, 480);
  }
}

// ---------- enemy AI ----------
// Scores every reachable tile + target pair: expected damage, kill bonus,
// focus on the weakest hero, cover/height for itself, hexers keep distance.
function enemyPlan(unit) {
  const reach = reachableTiles(unit);
  const spots = [{ x: unit.x, y: unit.y }, ...[...reach.dist.keys()].map((k) => {
    const [x, y] = k.split(",").map(Number); return { x, y };
  })];
  const heroes = G.units.filter((u) => u.alive && u.team === "hero");
  let best = null;
  for (const spot of spots) {
    const terr = terrainAt(G.chapter, spot.x, spot.y);
    let spotScore = terr.cover * 0.12 + terr.height * 4 - (terr.burn ? 14 : 0);
    if (terr.heal) spotScore += 3;
    for (const hero of heroes) {
      if (!canAttackFrom(unit, spot, hero)) continue;
      const fc = forecast(unit, hero, spot);
      let score = spotScore + fc.dmg * (fc.hit / 100) * 2.2;
      if (fc.dmg >= hero.hp + hero.shield) score += 60; // take the kill
      score += (1 - hero.hp / hero.maxHp) * 16; // focus the wounded
      if (hero.key === "mend") score += 7; // hunt the healer
      if (hero.key === "mage") score += 5;
      if (unit.key === "hexer" && manhattan(spot, hero) < 2) score -= 10;
      if (!best || score > best.score) best = { spot, target: hero, score, reach };
    }
    // no attack from here: value closing distance to the nearest hero
    const nearest = Math.min(...heroes.map((h) => manhattan(spot, h)));
    const advance = spotScore - nearest * 3.2 +
      (unit.key === "hexer" && nearest < 3 ? -8 : 0);
    if (!best || advance > best.score) {
      if (!best || !best.target) best = { spot, target: null, score: advance, reach };
    }
  }
  return best;
}
function runEnemyTurn(unit) {
  const plan = enemyPlan(unit);
  if (!plan) { endActivation(); return; }
  const path = pathTo(plan.reach, unit, plan.spot.x, plan.spot.y);
  animateMove(unit, path, () => {
    unit.x = plan.spot.x; unit.y = plan.spot.y; unit.px = 0; unit.py = 0;
    if (plan.target && plan.target.alive && G.screen === "battle") {
      setTimeout(() => {
        if (G.screen !== "battle") return;
        resolveAttack(unit, plan.target, {
          onHit: (t) => { if (unit.key === "hexer") t.burn = Math.max(t.burn, 1); },
        });
        setTimeout(() => { if (G.screen === "battle") endActivation(); }, 430);
      }, 240);
    } else {
      log(`${unit.name} advances.`, "#c9b8a8");
      setTimeout(() => { if (G.screen === "battle") endActivation(); }, 260);
    }
  });
}

// ---------- input ----------
function tileFromMouse(mx, my) {
  const x = Math.floor((mx - BOARD_X) / TILE_W);
  const y = Math.floor((my - BOARD_Y) / TILE_H);
  if (x < 0 || y < 0 || x >= COLS || y >= ROWS) return null;
  return { x, y };
}
function playerCanAct() {
  return G.screen === "battle" && G.active && G.active.team === "hero" &&
    !G.anim && !G.acted;
}
function clickTile(x, y) {
  if (!playerCanAct()) return;
  const u = G.active;
  const occ = unitAt(x, y);
  if (G.abilityMode) {
    const ok = abilityTargets(u).some((t) => t.x === x && t.y === y);
    if (ok) { useAbility(u, x, y); return; }
    G.abilityMode = false; sfx.deny();
    log("Ability cancelled.", "#aebdd0");
    return;
  }
  if (occ && occ.team === "foe" && canAttackFrom(u, u, occ)) {
    playerAttack(occ); return;
  }
  if (!G.moved && G.reach.dist.has(x + "," + y)) { playerMoveTo(x, y); return; }
  if (occ && occ.team === "foe") {
    const d = manhattan(u, occ);
    sfx.deny();
    log(d > u.def.range
      ? `${occ.name} is ${d} tiles away — ${u.name}'s range is ${u.def.range}. Move closer.`
      : `No clear shot on ${occ.name} — a ruin wall blocks it.`, "#ffb8a8");
  } else if (G.moved) {
    sfx.deny(); log(`${u.name} has moved. Attack, use an ability (Q), or Wait (E).`, "#aebdd0");
  }
}
canvas.addEventListener("mousemove", (e) => {
  const r = canvas.getBoundingClientRect();
  const mx = (e.clientX - r.left) * (W / r.width);
  const my = (e.clientY - r.top) * (H / r.height);
  G.mouse = { x: mx, y: my };
  const tile = tileFromMouse(mx, my);
  G.hover = tile;
  if (tile && playerCanAct() && !G.moved && !G.abilityMode &&
      G.reach.dist.has(tile.x + "," + tile.y)) {
    G.pathPreview = pathTo(G.reach, G.active, tile.x, tile.y);
  } else G.pathPreview = [];
});
canvas.addEventListener("click", (e) => {
  audioInit(); musicStart();
  const r = canvas.getBoundingClientRect();
  const mx = (e.clientX - r.left) * (W / r.width);
  const my = (e.clientY - r.top) * (H / r.height);
  for (const b of G.buttons) {
    if (mx >= b.x && mx <= b.x + b.w && my >= b.y && my <= b.y + b.h) {
      b.action(); return;
    }
  }
  const tile = tileFromMouse(mx, my);
  if (tile) { G.cursor = tile; clickTile(tile.x, tile.y); }
});
window.addEventListener("keydown", (e) => {
  audioInit(); musicStart();
  const k = e.key.toLowerCase();
  if (k === "m") { log(audioToggleMute() ? "Sound off." : "Sound on.", "#aebdd0"); return; }
  if (k === "h") { G.help = !G.help; return; }
  if (G.screen === "title" && (k === " " || k === "enter")) { newGame(); return; }
  if (G.screen === "clear" && (k === " " || k === "enter")) {
    startChapter(G.chapterIdx + 1, true); return;
  }
  if ((G.screen === "victory" || G.screen === "defeat") && (k === "r" || k === "enter")) {
    G.screen = "title"; startChapter(0, false); G.screen = "title"; return;
  }
  if (!playerCanAct()) return;
  const moves = { arrowup: [0, -1], w: [0, -1], arrowdown: [0, 1], s: [0, 1],
    arrowleft: [-1, 0], a: [-1, 0], arrowright: [1, 0], d: [1, 0] };
  if (moves[k]) {
    e.preventDefault();
    G.cursor.x = Math.max(0, Math.min(COLS - 1, G.cursor.x + moves[k][0]));
    G.cursor.y = Math.max(0, Math.min(ROWS - 1, G.cursor.y + moves[k][1]));
    G.hover = { ...G.cursor };
    if (!G.moved && G.reach.dist.has(G.cursor.x + "," + G.cursor.y)) {
      G.pathPreview = pathTo(G.reach, G.active, G.cursor.x, G.cursor.y);
    } else G.pathPreview = [];
  } else if (k === "enter" || k === " ") {
    e.preventDefault(); clickTile(G.cursor.x, G.cursor.y);
  } else if (k === "q") {
    toggleAbility();
  } else if (k === "e") {
    log(`${G.active.name} waits.`, "#c9d4e2"); endActivation();
  } else if (k === "escape") {
    G.abilityMode = false; G.help = false;
  }
});
function toggleAbility() {
  if (!playerCanAct()) return;
  const u = G.active;
  if (u.cooldown > 0) {
    sfx.deny();
    log(`${u.def.ability} recharges in ${u.cooldown} turn(s).`, "#ffb8a8");
    return;
  }
  G.abilityMode = !G.abilityMode;
  sfx.select();
  if (G.abilityMode) log(`${u.def.ability}: ${u.def.abilityText} Click a highlighted tile.`, "#ffd98a");
}

// ---------- rendering ----------
function text(str, x, y, size, color, align, bold, font) {
  ctx.fillStyle = color || "#e8eef4";
  ctx.font = `${bold ? "bold " : ""}${size}px ${font || "Georgia, serif"}`;
  ctx.textAlign = align || "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillText(str, x, y);
}
function panel(x, y, w, h, fill) {
  ctx.fillStyle = fill || "rgba(16,24,38,0.92)";
  roundRect(ctx, x, y, w, h, 10); ctx.fill();
  ctx.strokeStyle = "rgba(255,217,138,0.35)"; ctx.lineWidth = 1.4;
  roundRect(ctx, x, y, w, h, 10); ctx.stroke();
}
function button(x, y, w, h, label, action, opts) {
  const o = opts || {};
  const hover = G.mouse && G.mouse.x >= x && G.mouse.x <= x + w &&
    G.mouse.y >= y && G.mouse.y <= y + h;
  ctx.fillStyle = o.disabled ? "rgba(70,80,95,0.85)"
    : hover ? "#a86a1e" : o.primary ? "#8a5a12" : "rgba(38,52,74,0.95)";
  roundRect(ctx, x, y, w, h, 8); ctx.fill();
  ctx.strokeStyle = o.primary ? "#ffd98a" : "rgba(200,215,235,0.4)";
  ctx.lineWidth = 1.4; roundRect(ctx, x, y, w, h, 8); ctx.stroke();
  text(label, x + w / 2, y + h / 2 + 5, o.size || 15,
    o.disabled ? "#9aa8ba" : "#fff4dc", "center", true);
  if (!o.disabled) G.buttons.push({ x, y, w, h, action });
}
function shortName(u) {
  const first = u.name.split(" ")[0];
  return { Stinger: "Sting", Warden: "Warden" }[first] || first;
}
function drawInitiativeBar(time) {
  panel(BOARD_X - 6, 8, COLS * TILE_W + 12, 58);
  text("TURN ORDER", BOARD_X + 4, 26, 11, "#8fa8c8", "left", true, "Verdana, sans-serif");
  text(`Round ${G.round} · par ${G.chapter.par}`, BOARD_X + COLS * TILE_W - 4, 26,
    12, "#ffd98a", "right", true, "Verdana, sans-serif");
  const order = G.order.filter((u) => u.alive);
  order.forEach((u, i) => {
    const x = BOARD_X + 6 + i * 62, y = 32;
    const isActive = u === G.active;
    ctx.fillStyle = isActive ? "rgba(255,190,80,0.32)"
      : u.team === "hero" ? "rgba(70,120,80,0.4)" : "rgba(130,60,50,0.4)";
    roundRect(ctx, x, y, 56, 28, 7); ctx.fill();
    ctx.strokeStyle = isActive ? "#ffd98a" : "rgba(200,215,235,0.3)";
    ctx.lineWidth = isActive ? 2.4 : 1.2;
    roundRect(ctx, x, y, 56, 28, 7); ctx.stroke();
    ctx.fillStyle = u.def.color;
    ctx.beginPath(); ctx.arc(x + 14, y + 14, 10, 0, 7); ctx.fill();
    text(u.def.glyph, x + 14, y + 19, 13, "#1c2430", "center", true, "Verdana, sans-serif");
    text(shortName(u), x + 27, y + 13, 9.5, "#e8eef4", "left", true, "Verdana, sans-serif");
    // mini hp bar
    ctx.fillStyle = "rgba(0,0,0,0.55)"; ctx.fillRect(x + 27, y + 17, 24, 5);
    ctx.fillStyle = u.hp / u.maxHp > 0.35 ? "#7ed47e" : "#ff7b6b";
    ctx.fillRect(x + 27, y + 17, 24 * Math.max(0, u.hp / u.maxHp), 5);
    if (isActive) text("▼", x + 28, y - 1, 11, "#ffd98a", "center", true);
  });
}
function drawBoard(time) {
  // board frame + coordinate letters
  ctx.fillStyle = "#101a2a";
  roundRect(ctx, BOARD_X - 8, BOARD_Y - 8, COLS * TILE_W + 16, ROWS * TILE_H + 16, 12);
  ctx.fill();
  ctx.strokeStyle = "rgba(255,217,138,0.45)"; ctx.lineWidth = 2;
  roundRect(ctx, BOARD_X - 8, BOARD_Y - 8, COLS * TILE_W + 16, ROWS * TILE_H + 16, 12);
  ctx.stroke();

  const active = G.active;
  const abilityTiles = G.abilityMode && active ? abilityTargets(active) : [];
  const abilitySet = new Set(abilityTiles.map((t) => t.x + "," + t.y));
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
    const px = BOARD_X + x * TILE_W, py = BOARD_Y + y * TILE_H;
    drawTerrainTile(ctx, terrainCode(G.chapter, x, y), px, py, TILE_W, TILE_H, x, y, time);
    if (playerCanAct() && !G.moved && !G.abilityMode && G.reach.dist.has(x + "," + y)) {
      ctx.fillStyle = "rgba(110,190,255,0.34)";
      ctx.fillRect(px + 2, py + 2, TILE_W - 4, TILE_H - 4);
      ctx.strokeStyle = "rgba(170,225,255,0.75)"; ctx.lineWidth = 1.4;
      ctx.strokeRect(px + 2.5, py + 2.5, TILE_W - 5, TILE_H - 5);
    }
    if (abilitySet.has(x + "," + y)) {
      const inSplash = active.key === "mage" && G.hover &&
        Math.abs(x - G.hover.x) <= 1 && Math.abs(y - G.hover.y) <= 1;
      ctx.fillStyle = active.key === "mend" ? "rgba(120,255,170,0.36)"
        : inSplash ? "rgba(255,110,50,0.55)" : "rgba(255,140,80,0.18)";
      ctx.fillRect(px + 2, py + 2, TILE_W - 4, TILE_H - 4);
      ctx.strokeStyle = "#ffd98a"; ctx.lineWidth = 2;
      ctx.strokeRect(px + 2.5, py + 2.5, TILE_W - 5, TILE_H - 5);
    }
    // attackable foes get a red corner frame
    const occ = unitAt(x, y);
    if (playerCanAct() && !G.abilityMode && occ && occ.team === "foe" &&
        canAttackFrom(active, active, occ)) {
      ctx.strokeStyle = "#ff5a3c"; ctx.lineWidth = 3;
      const c = 13;
      for (const [cx, cy, dx, dy] of [[px + 3, py + 3, 1, 1], [px + TILE_W - 3, py + 3, -1, 1],
          [px + 3, py + TILE_H - 3, 1, -1], [px + TILE_W - 3, py + TILE_H - 3, -1, -1]]) {
        ctx.beginPath(); ctx.moveTo(cx + dx * c, cy); ctx.lineTo(cx, cy);
        ctx.lineTo(cx, cy + dy * c); ctx.stroke();
      }
    }
    if (G.flash && Math.abs(x - G.flash.x) <= 1 && Math.abs(y - G.flash.y) <= 1) {
      ctx.fillStyle = `rgba(255,160,60,${G.flash.t})`;
      ctx.fillRect(px, py, TILE_W, TILE_H);
    }
  }
  // path preview dots
  for (const step of G.pathPreview) {
    const c = tileCenter(step.x, step.y);
    ctx.fillStyle = "#ffe9b0";
    ctx.beginPath(); ctx.arc(c.cx, c.cy, 5, 0, 7); ctx.fill();
    ctx.strokeStyle = "#8a5a12"; ctx.lineWidth = 1.6; ctx.stroke();
  }
  // hover / cursor frame
  const focus = G.hover || G.cursor;
  if (focus && G.screen === "battle") {
    ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 2.4;
    ctx.strokeRect(BOARD_X + focus.x * TILE_W + 1.5, BOARD_Y + focus.y * TILE_H + 1.5,
      TILE_W - 3, TILE_H - 3);
  }
  // units, back row first so figures overlap naturally
  const sorted = [...G.units].sort((a, b) => a.y - b.y);
  for (const u of sorted) {
    const c = tileCenter(u.x, u.y);
    const cx = c.cx + (u.px || 0), baseY = BOARD_Y + u.y * TILE_H + TILE_H - 5 + (u.py || 0);
    ctx.fillStyle = "rgba(0,0,0,0.35)";
    ctx.beginPath(); ctx.ellipse(cx, baseY + 2, 19, 6, 0, 0, 7); ctx.fill();
    if (u.alive) {
      ctx.strokeStyle = u === G.active ? "#ffd98a"
        : u.team === "hero" ? "rgba(126,212,126,0.9)" : "rgba(255,110,85,0.9)";
      ctx.lineWidth = u === G.active ? 3.4 : 2.2;
      ctx.beginPath(); ctx.ellipse(cx, baseY + 2, 21, 7.5, 0, 0, 7); ctx.stroke();
      if (u === G.active) {
        const pulse = 0.6 + Math.sin(time / 200) * 0.4;
        ctx.strokeStyle = `rgba(255,217,138,${pulse})`; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.ellipse(cx, baseY + 2, 26, 9.5, 0, 0, 7); ctx.stroke();
      }
    }
    const lungeX = u.lunge > 0 ? u.facing * Math.sin((0.28 - u.lunge) / 0.28 * Math.PI) * 12 : 0;
    drawUnitFigure(ctx, u, cx + lungeX, baseY, 1.06, time, { dead: !u.alive });
    if (u.flashT > 0) {
      ctx.fillStyle = `rgba(255,80,50,${u.flashT * 1.6})`;
      ctx.beginPath(); ctx.arc(cx, baseY - 22, 21, 0, 7); ctx.fill();
    }
    if (u.alive) {
      // hp bar + status pips above the figure
      const bw = 44, bx = cx - bw / 2, by = baseY - 56;
      ctx.fillStyle = "rgba(8,12,18,0.78)"; roundRect(ctx, bx - 2, by - 2, bw + 4, 15, 4); ctx.fill();
      ctx.fillStyle = "#3a4656"; ctx.fillRect(bx, by, bw, 6);
      ctx.fillStyle = u.hp / u.maxHp > 0.5 ? "#7ed47e" : u.hp / u.maxHp > 0.25 ? "#ffd166" : "#ff7b6b";
      ctx.fillRect(bx, by, bw * Math.max(0, u.hp / u.maxHp), 6);
      if (u.shield > 0) {
        ctx.fillStyle = "#9ad1ff";
        ctx.fillRect(bx, by, Math.min(bw, u.shield * 2.2), 2.6);
      }
      text(`${u.hp}`, cx, by + 13.5, 10, "#ffffff", "center", true, "Verdana, sans-serif");
      let pip = "";
      if (u.burn > 0) pip += "🔥";
      if (u.rooted) pip += "⛓";
      if (pip) text(pip, cx + 26, by + 11, 11, "#ffb35c", "left");
    }
  }
  // lantern posts at board corners
  drawLantern(ctx, BOARD_X - 2, BOARD_Y - 2, 7, time);
  drawLantern(ctx, BOARD_X + COLS * TILE_W + 2, BOARD_Y - 2, 7, time);
}
function drawSidePanel(time) {
  panel(PANEL_X, 8, W - PANEL_X - 14, H - 16);
  const x = PANEL_X + 18;
  text("EMBERFALL ACCORD", x, 36, 21, "#ffd98a", "left", true);
  text(G.chapter.name, x, 58, 14.5, "#e8eef4", "left", true);
  wrapText(G.chapter.objective, x, 76, W - PANEL_X - 50, 13, "#aebdd0");
  const foesLeft = G.units.filter((u) => u.team === "foe" && u.alive).length;
  const heroesLeft = G.units.filter((u) => u.team === "hero" && u.alive).length;
  text(`Heroes ${heroesLeft}/4   ·   Foes left ${foesLeft}   ·   Kills ${G.kills}`,
    x, 108, 13, "#c9d4e2", "left", false, "Verdana, sans-serif");

  const u = G.active;
  if (u && G.screen === "battle") {
    panel(x - 4, 120, W - PANEL_X - 42, 118, u.team === "hero"
      ? "rgba(30,52,40,0.9)" : "rgba(58,32,28,0.9)");
    text(u.team === "hero" ? "YOUR MOVE" : "ENEMY TURN", x + 8, 140, 11,
      u.team === "hero" ? "#a8e6a1" : "#ffb8a8", "left", true, "Verdana, sans-serif");
    text(`${u.name} — ${u.def.title}`, x + 8, 162, 18, "#ffffff", "left", true);
    text(`HP ${u.hp}/${u.maxHp}${u.shield ? ` (+${u.shield} shield)` : ""} · Move ${u.rooted ? 0 : u.def.move}` +
      ` · Range ${u.def.range} · Damage ${u.def.dmg} · Hit ${u.def.hit}%`,
      x + 8, 182, 13, "#d8e2ee", "left", false, "Verdana, sans-serif");
    text(`Weapon: ${u.def.weapon} · Standing on ${terrainAt(G.chapter, u.x, u.y).name}`,
      x + 8, 200, 12.5, "#aebdd0", "left", false, "Verdana, sans-serif");
    if (u.team === "hero") {
      text(G.acted ? "Acted." : G.moved ? "Moved — now attack, ability, or Wait."
        : "Blue tiles: move. Red frames: attack. Then Wait (E).",
        x + 8, 220, 13, "#ffe9b0", "left", true, "Verdana, sans-serif");
      const cd = u.cooldown > 0;
      button(PANEL_X + 26, 246, 300, 34,
        `Q · ${u.def.ability}${cd ? ` (ready in ${u.cooldown})` : ""}`,
        toggleAbility, { disabled: cd || G.acted, primary: !cd && !G.acted, size: 14 });
      button(PANEL_X + 338, 246, 196, 34, "E · Wait / End turn",
        () => { if (playerCanAct()) { log(`${u.name} waits.`, "#c9d4e2"); endActivation(); } },
        { disabled: !playerCanAct(), size: 14 });
    } else {
      text(`${u.def.blurb}`, x + 8, 220, 13, "#ffb8a8", "left", false, "Verdana, sans-serif");
    }
  }
  // forecast / hover readout
  const fy = 292;
  const focus = G.hover || G.cursor;
  const occ = focus ? unitAt(focus.x, focus.y) : null;
  if (occ && G.active && occ.team === "foe" && G.active.team === "hero" &&
      canAttackFrom(G.active, G.active, occ)) {
    const fc = forecast(G.active, occ);
    panel(x - 4, fy - 16, W - PANEL_X - 42, 62, "rgba(66,36,26,0.94)");
    text(`FORECAST — ${G.active.name} → ${occ.name}`, x + 8, fy + 4, 12,
      "#ffb8a8", "left", true, "Verdana, sans-serif");
    text(`${fc.hit}% to hit · ${fc.dmg} damage` +
      (fc.cover ? ` · cover -${fc.cover}%` : "") +
      (fc.heightBonus ? ` · height ${fc.heightBonus > 0 ? "+" : ""}${fc.heightBonus}%` : "") +
      (fc.flanked ? " · FLANKED +3 dmg" : ""),
      x + 8, fy + 24, 14, "#ffffff", "left", true, "Verdana, sans-serif");
    text(occ.hp + occ.shield <= fc.dmg ? "A hit would finish them. Click to strike!"
      : `They would counter if in reach. Click to strike.`,
      x + 8, fy + 42, 12.5, "#ffd98a", "left", false, "Verdana, sans-serif");
  } else if (focus) {
    const terr = terrainAt(G.chapter, focus.x, focus.y);
    const bits = [`${String.fromCharCode(65 + focus.x)}${focus.y + 1} ${terr.name}`];
    if (terr.cover) bits.push(`cover ${terr.cover}% vs ranged`);
    if (terr.height) bits.push("high ground +10% hit, +2 dmg");
    if (terr.heal) bits.push(`heals ${terr.heal} at turn start`);
    if (terr.burn) bits.push(`burns ${terr.burn} at turn start`);
    if (!terr.pass) bits.push("impassable");
    if (occ) bits.push(`${occ.name} (${occ.def.title}) HP ${occ.hp}/${occ.maxHp}`);
    text(bits.join(" · "), x, fy + 6, 12.5, "#aebdd0", "left", false, "Verdana, sans-serif");
  }
  // battle log
  let ly = 372;
  text("BATTLE LOG", x, ly, 11, "#8fa8c8", "left", true, "Verdana, sans-serif");
  ly += 17;
  for (const entry of G.log.slice(0, 4)) {
    text(truncate(entry.text, 66), x, ly, 12, entry.color, "left", false, "Verdana, sans-serif");
    ly += 16;
  }
  text("Mouse / WASD+Enter · Q ability · E wait · H help · M mute",
    x, H - 18, 11.5, "#7e93ad", "left", false, "Verdana, sans-serif");
}
function truncate(s, n) { return s.length > n ? s.slice(0, n - 1) + "…" : s; }
function wrapText(str, x, y, maxW, size, color) {
  ctx.font = `${size}px Verdana, sans-serif`;
  const words = str.split(" ");
  let line = "", ly = y;
  for (const word of words) {
    if (ctx.measureText(line + word).width > maxW && line) {
      text(line, x, ly, size, color, "left", false, "Verdana, sans-serif");
      line = ""; ly += size + 4;
    }
    line += word + " ";
  }
  if (line) text(line.trim(), x, ly, size, color, "left", false, "Verdana, sans-serif");
  return ly;
}

function drawTitle(time) {
  ctx.fillStyle = "rgba(8,13,24,0.62)";
  ctx.fillRect(0, 0, W, H);
  panel(300, 34, 680, 412, "rgba(14,22,38,0.96)");
  drawLantern(ctx, 356, 96, 13, time);
  drawLantern(ctx, 924, 96, 13, time);
  text("EMBERFALL ACCORD", 640, 102, 46, "#ffd98a", "center", true);
  text("A turn-based tactics tale of lanterns, pines and ash", 640, 130, 16, "#d8e2ee", "center");
  text("Four keepers hold the sky-bridges of Veyra against the Ashen Court.", 640, 154, 14.5, "#aebdd0", "center");
  text("Three chapters · initiative order · cover, high ground & flanking · abilities on cooldown",
    640, 176, 13, "#8fa8c8", "center", false, "Verdana, sans-serif");
  // hero roster cards
  HEROES.forEach((hero, i) => {
    const def = CLASSES[hero.key];
    const x = 332 + i * 158, y = 196;
    panel(x, y, 146, 118, "rgba(28,42,64,0.95)");
    const fake = { key: hero.key, def, team: "hero", facing: 1, seed: i + 1 };
    drawUnitFigure(ctx, fake, x + 73, y + 62, 0.92, time, {});
    text(hero.name, x + 73, y + 84, 14, "#ffffff", "center", true);
    text(def.title, x + 73, y + 101, 12, def.color, "center", true, "Verdana, sans-serif");
    text(`Move ${def.move} · Rng ${def.range} · Dmg ${def.dmg}`, x + 73, y + 114, 10.5,
      "#aebdd0", "center", false, "Verdana, sans-serif");
  });
  text("Difficulty:", 470, 352, 14, "#d8e2ee", "right", true, "Verdana, sans-serif");
  DIFF.forEach((d, i) => {
    button(486 + i * 108, 330, 98, 32, d.name,
      () => { G.difficulty = i; sfx.select(); },
      { primary: G.difficulty === i, size: 14 });
  });
  button(500, 376, 280, 44, "▶  Begin Chapter I", () => { audioInit(); musicStart(); newGame(); },
    { primary: true, size: 19 });
  text("Click blue tiles to move · red frames to attack · Q ability · E wait · H help",
    640, 438, 12.5, "#8fa8c8", "center", false, "Verdana, sans-serif");
}
function drawEndOverlay(time) {
  ctx.fillStyle = "rgba(8,13,24,0.58)";
  ctx.fillRect(0, 0, W, H);
  panel(340, 62, 600, 356, "rgba(14,22,38,0.97)");
  drawLantern(ctx, 640, 118, 16, time);
  if (G.screen === "clear") {
    text("CHAPTER CLEARED", 640, 176, 38, "#ffd98a", "center", true);
    text(`${G.chapter.name} — won in ${G.round} rounds (par ${G.chapter.par})`,
      640, 208, 16, "#d8e2ee", "center");
    text("The keepers rest: surviving heroes recover 8 HP.", 640, 234, 14, "#aebdd0", "center");
    text(`Kills so far ${G.kills} · heroes standing ${G.units.filter((u) => u.team === "hero" && u.alive).length}/4`,
      640, 262, 14, "#c9d4e2", "center", false, "Verdana, sans-serif");
    button(480, 300, 320, 48, `▶  ${CHAPTERS[G.chapterIdx + 1].name.split(" — ")[0]}`,
      () => startChapter(G.chapterIdx + 1, true), { primary: true, size: 18 });
  } else if (G.screen === "victory") {
    const score = finalScore();
    text("THE LANTERNS HOLD", 640, 176, 40, "#ffd98a", "center", true);
    text("The Ashen Warden falls. Veyra's bridges burn bright again.", 640, 206, 15.5, "#d8e2ee", "center");
    text(`Score ${score}`, 640, 252, 34, "#ffffff", "center", true);
    text(`Rank ${finalRank(score)} · ${DIFF[G.difficulty].name} difficulty`, 640, 282, 16, "#a8e6a1", "center", true);
    text(`Kills ${G.kills} · heroes standing ${G.units.filter((u) => u.team === "hero" && u.alive).length}/4` +
      ` · total rounds ${G.totalRounds} (par ${CHAPTERS.reduce((s, c) => s + c.par, 0)})`,
      640, 310, 14, "#c9d4e2", "center", false, "Verdana, sans-serif");
    button(500, 336, 280, 46, "↻  Play again (R)",
      () => { startChapter(0, false); G.screen = "title"; }, { primary: true, size: 17 });
  } else if (G.screen === "defeat") {
    text("THE LAST LANTERN FALLS", 640, 180, 36, "#ff9a7a", "center", true);
    text(`${G.chapter.name} is lost in round ${G.round}.`, 640, 212, 16, "#d8e2ee", "center");
    text("Tips: pinewood blunts ranged foes, high stone sharpens yours,", 640, 244, 14, "#aebdd0", "center");
    text("flank with a second hero, root stingers, and mend early.", 640, 266, 14, "#aebdd0", "center");
    button(480, 300, 320, 48, "↻  Retry the accord (R)",
      () => { startChapter(0, false); G.screen = "title"; }, { primary: true, size: 17 });
  }
}
function drawHelp() {
  ctx.fillStyle = "rgba(8,13,24,0.72)";
  ctx.fillRect(0, 0, W, H);
  panel(290, 40, 700, 400, "rgba(14,22,38,0.98)");
  text("HOW TO PLAY", 640, 84, 30, "#ffd98a", "center", true);
  const lines = [
    "Units act in initiative order (top bar, fastest first). On a hero's turn:",
    "1 · Move onto a blue tile (terrain costs: pinewood & high stone cost 2).",
    "2 · Attack a red-framed foe, use the hero ability (Q), or Wait (E).",
    "",
    "Forecasts are honest: cover (pinewood) cuts ranged hit chance,",
    "high stone adds +10% hit and +2 damage, and a second hero beside",
    "the target flanks it (+12% hit, +3 damage). Defenders counter at 60%.",
    "",
    "Shrines heal 5 at turn start; ember vents burn 4. Ruin walls block",
    "shots and movement; rivers are impassable. Burn ticks 3 a turn,",
    "rooted units cannot move, shields soak damage before HP.",
    "",
    "Abilities: Sundering Arc (shove), Pinning Volley (root),",
    "Emberfall (3×3 fire + burn, friendly fire!), Kindled Ward (heal+shield).",
    "",
    "Win all three chapters. Score rewards kills, survivors and speed vs par.",
    "Keys: WASD/arrows + Enter, Q ability, E wait, H help, M mute.",
  ];
  lines.forEach((line, i) => {
    text(line, 640, 118 + i * 19.5, 14.5, i === 0 ? "#ffe9b0" : "#d8e2ee", "center",
      false, "Verdana, sans-serif");
  });
  button(560, 392, 160, 34, "Close (H)", () => { G.help = false; }, { primary: true, size: 15 });
}

// ---------- main loop ----------
let lastT = performance.now();
let frames = 0;
function frame(now) {
  const dt = Math.min(0.05, (now - lastT) / 1000);
  lastT = now;
  G.buttons = [];
  // animation state
  if (G.anim && G.anim.type === "move") {
    const a = G.anim;
    a.t += dt;
    const total = a.path.length * a.per;
    const pos = Math.min(a.path.length - 0.001, a.t / a.per);
    const idx = Math.floor(pos), frac = pos - idx;
    const from = idx === 0 ? a.from : a.path[idx - 1];
    const to = a.path[idx];
    const fc = tileCenter(from.x, from.y), tc = tileCenter(to.x, to.y);
    const uc = tileCenter(a.unit.x, a.unit.y);
    a.unit.px = (fc.cx + (tc.cx - fc.cx) * frac) - uc.cx;
    a.unit.py = (fc.cy + (tc.cy - fc.cy) * frac) - uc.cy;
    a.unit.facing = to.x >= from.x ? 1 : -1;
    if (a.t >= total) {
      const done = a.done;
      G.anim = null;
      done();
    }
  }
  if (G.screen === "battle" && G.active && G.active.team === "foe" && !G.anim) {
    G.enemyTimer -= dt;
    if (G.enemyTimer <= 0) {
      G.enemyTimer = 999;
      runEnemyTurn(G.active);
    }
  }
  for (const u of G.units) {
    if (u.lunge > 0) u.lunge -= dt;
    if (u.flashT > 0) u.flashT -= dt;
  }
  if (G.flash) { G.flash.t -= dt * 1.4; if (G.flash.t <= 0) G.flash = null; }
  if (G.shake > 0) G.shake -= dt;
  G.particles = G.particles.filter((p) => (p.t += dt) < p.life);
  for (const p of G.particles) {
    if (p.t < 0) continue;
    p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 160 * dt;
  }
  G.floaters = G.floaters.filter((f) => (f.t += dt) < 1.25);
  for (const f of G.floaters) f.y -= 34 * dt;

  ctx.save();
  if (G.shake > 0) {
    ctx.translate((rand() - 0.5) * 7 * G.shake * 3, (rand() - 0.5) * 5 * G.shake * 3);
  }
  drawSkyBackdrop(ctx, W, H, now);
  drawInitiativeBar(now);
  drawBoard(now);
  drawSidePanel(now);
  // particles + floaters above the board
  for (const p of G.particles) {
    if (p.t < 0) continue;
    ctx.globalAlpha = Math.max(0, 1 - p.t / p.life);
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 7); ctx.fill();
  }
  ctx.globalAlpha = 1;
  for (const f of G.floaters) {
    ctx.globalAlpha = Math.max(0, 1 - f.t / 1.25);
    text(f.text, f.x + 1, f.y + 1, f.big ? 19 : 14, "rgba(0,0,0,0.7)", "center", true, "Verdana, sans-serif");
    text(f.text, f.x, f.y, f.big ? 19 : 14, f.color, "center", true, "Verdana, sans-serif");
  }
  ctx.globalAlpha = 1;
  if (G.screen === "title") drawTitle(now);
  else if (G.screen !== "battle") drawEndOverlay(now);
  if (G.help) drawHelp();
  ctx.restore();

  frames++;
  if (SHOT && frames === 8) window.__shotReady = true;
  requestAnimationFrame(frame);
}

// ---------- staged screenshot scenes (real game state, posed) ----------
function stageShot(name) {
  if (name === "cover") {
    startChapter(0, false);
    G.screen = "title";
  } else if (name === "battle") {
    startChapter(0, false);
    // mid-fight: heroes advanced, damage traded, Tomas to act with a forecast
    const [sera, tomas, ilya, noor] = G.units.filter((u) => u.team === "hero");
    Object.assign(sera, { x: 4, y: 3, hp: 27 });
    Object.assign(tomas, { x: 3, y: 2, hp: 24 });
    Object.assign(ilya, { x: 2, y: 4, hp: 18 });
    Object.assign(noor, { x: 3, y: 5, hp: 22, shield: 6 });
    const foes = G.units.filter((u) => u.team === "foe");
    Object.assign(foes[0], { x: 6, y: 2, hp: 12 });
    Object.assign(foes[1], { x: 6, y: 5, hp: 20 });
    Object.assign(foes[2], { x: 5, y: 3, hp: 9, burn: 1 });
    Object.assign(foes[3], { x: 8, y: 1, hp: 18 });
    Object.assign(foes[4], { x: 6, y: 4, hp: 15 });
    G.round = 3; buildOrder();
    G.active = tomas; G.moved = false; G.acted = false;
    G.reach = reachableTiles(tomas);
    G.hover = { x: 6, y: 2 }; G.cursor = { x: 6, y: 2 };
    G.log = [
      { text: "Sera Vane hits Stinger for 14 (flanked!).", color: "#d8e2ee" },
      { text: "Hexer burns Ilya Ember for 6.", color: "#ffb8a8" },
      { text: "Noor Bell mends Sera Vane (+7, shield 6).", color: "#a8e6a1" },
    ];
  } else if (name === "ability") {
    startChapter(1, false);
    const [sera, tomas, ilya, noor] = G.units.filter((u) => u.team === "hero");
    Object.assign(sera, { x: 4, y: 3, hp: 30 });
    Object.assign(tomas, { x: 3, y: 1, hp: 20 });
    Object.assign(ilya, { x: 3, y: 4, hp: 22 });
    Object.assign(noor, { x: 3, y: 5, hp: 26 });
    const foes = G.units.filter((u) => u.team === "foe");
    Object.assign(foes[0], { x: 6, y: 3, hp: 16 });
    Object.assign(foes[1], { x: 6, y: 5, hp: 11 });
    Object.assign(foes[2], { x: 7, y: 4, hp: 14 });
    Object.assign(foes[3], { x: 8, y: 3, hp: 18 });
    Object.assign(foes[4], { x: 7, y: 2, hp: 35 });
    Object.assign(foes[5], { x: 8, y: 5, hp: 20 });
    G.round = 4; buildOrder();
    G.active = ilya; G.moved = true; G.acted = false; G.abilityMode = true;
    G.reach = { dist: new Map(), prev: new Map() };
    G.hover = { x: 7, y: 4 }; G.cursor = { x: 7, y: 4 };
    G.flash = { x: 7, y: 4, t: 0.32 };
    for (let x = 6; x <= 8; x++) for (let y = 3; y <= 5; y++) {
      const c = tileCenter(x, y);
      spawnParticles(c.cx, c.cy - 12, "#ff9e4a", 7, 90);
    }
    G.log = [
      { text: "Emberfall: rain fire on a 3x3 area. Click a highlighted tile.", color: "#ffd98a" },
      { text: "Tomas Reed roots Stinger A with Pinning Volley.", color: "#d8e2ee" },
    ];
  } else if (name === "victory") {
    startChapter(2, false);
    G.kills = 17; G.totalRounds = 19; G.round = 6;
    for (const u of G.units) {
      if (u.team === "foe") { u.alive = false; u.hp = 0; }
      else u.hp = Math.max(9, u.maxHp - 6);
    }
    const heroes = G.units.filter((u) => u.team === "hero");
    Object.assign(heroes[0], { x: 6, y: 3 });
    Object.assign(heroes[1], { x: 5, y: 2 });
    Object.assign(heroes[2], { x: 5, y: 4 });
    Object.assign(heroes[3], { x: 6, y: 5 });
    G.screen = "victory";
  } else {
    startChapter(0, false);
    G.screen = "title";
  }
}
stageShot(SHOT);
requestAnimationFrame(frame);
