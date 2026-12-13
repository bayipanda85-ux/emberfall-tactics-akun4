// Emberfall Accord — roster, terrain and chapter data.
// Original setting: four lantern-keepers defend the last sky-bridges of
// Veyra from the Ashen Court. Every name, class and map below is invented
// for this entry; no commercial game's units, art or text are used.

export const COLS = 10;
export const ROWS = 7;

// Terrain codes used by the chapter maps.
// . plain   F pinewood (cover, slow)   H high stone (+hit/damage)
// ~ river (impassable)   S shrine (heals at activation start)
// V ember vent (burns at activation start)   # ruin wall (impassable, blocks shots)
export const TERRAIN = {
  ".": { name: "Lantern grass", cost: 1, cover: 0, height: 0, pass: true },
  F: { name: "Pinewood", cost: 2, cover: 25, height: 0, pass: true },
  H: { name: "High stone", cost: 2, cover: 10, height: 1, pass: true },
  "~": { name: "Sky river", cost: 99, cover: 0, height: 0, pass: false },
  S: { name: "Dawn shrine", cost: 1, cover: 10, height: 0, pass: true, heal: 5 },
  V: { name: "Ember vent", cost: 1, cover: 0, height: 0, pass: true, burn: 4 },
  "#": { name: "Ruin wall", cost: 99, cover: 0, height: 2, pass: false, blocks: true },
};

export const CLASSES = {
  blade: {
    title: "Bladewarden", glyph: "B", hp: 34, move: 4, range: 1, dmg: 11,
    hit: 88, speed: 7, color: "#ffd166", dark: "#8a5a12",
    weapon: "Oathbrand", ability: "Sundering Arc", cooldown: 3,
    abilityText: "Hit every adjacent foe for 8 and shove them back.",
    blurb: "Holds the bridge. Flanking hits bite hardest.",
  },
  bow: {
    title: "Longbow", glyph: "L", hp: 24, move: 4, range: 4, dmg: 9,
    hit: 82, speed: 9, color: "#8be08b", dark: "#2e6b34",
    weapon: "Yewstring", ability: "Pinning Volley", cooldown: 3,
    abilityText: "Range 5 shot: 7 damage and the target is rooted (move 0).",
    blurb: "High stone and clear lines make her lethal.",
  },
  mage: {
    title: "Embermage", glyph: "E", hp: 22, move: 3, range: 3, dmg: 10,
    hit: 80, speed: 6, color: "#ff9e6b", dark: "#8a3b12",
    weapon: "Cinder staff", ability: "Emberfall", cooldown: 4,
    abilityText: "Rain fire on a 3x3 area at range 4: 9 damage, sets burn.",
    blurb: "Fragile, slow, and the whole map is her argument.",
  },
  mend: {
    title: "Mender", glyph: "M", hp: 26, move: 4, range: 2, dmg: 6,
    hit: 84, speed: 8, color: "#9ad1ff", dark: "#245a8a",
    weapon: "Dawn bell", ability: "Kindled Ward", cooldown: 3,
    abilityText: "Heal an ally in range 3 for 12 and shield them for 6.",
    blurb: "Keeps the accord alive; her bell also stuns husks.",
  },
  husk: {
    title: "Ash Husk", glyph: "h", hp: 20, move: 3, range: 1, dmg: 8,
    hit: 78, speed: 5, color: "#c9b8a8", dark: "#5a4a3a",
    weapon: "Cinder claws", ability: "—", cooldown: 99,
    abilityText: "", blurb: "Slow ash in a borrowed shape.",
  },
  stinger: {
    title: "Glass Stinger", glyph: "s", hp: 16, move: 6, range: 1, dmg: 9,
    hit: 86, speed: 11, color: "#e08bd8", dark: "#6b2e63",
    weapon: "Glass sting", ability: "—", cooldown: 99,
    abilityText: "", blurb: "Fastest thing on the board. Kill it first.",
  },
  brute: {
    title: "Cinder Brute", glyph: "C", hp: 42, move: 3, range: 1, dmg: 14,
    hit: 74, speed: 4, color: "#ff7b6b", dark: "#7a2418",
    weapon: "Slag maul", ability: "—", cooldown: 99,
    abilityText: "", blurb: "A wall that walks toward your mender.",
  },
  hexer: {
    title: "Hexer of Soot", glyph: "x", hp: 18, move: 3, range: 3, dmg: 9,
    hit: 80, speed: 7, color: "#b79aff", dark: "#46307a",
    weapon: "Soot hex", ability: "—", cooldown: 99,
    abilityText: "", blurb: "Burns from range; pinewood blunts her.",
  },
  warden: {
    title: "Ashen Warden", glyph: "W", hp: 52, move: 3, range: 2, dmg: 13,
    hit: 82, speed: 6, color: "#f2e6c9", dark: "#6b5a2e",
    weapon: "Court spear", ability: "—", cooldown: 99,
    abilityText: "", blurb: "The Court's champion. Flank him or fall.",
  },
};

export const HEROES = [
  { key: "blade", name: "Sera Vane" },
  { key: "bow", name: "Tomas Reed" },
  { key: "mage", name: "Ilya Ember" },
  { key: "mend", name: "Noor Bell" },
];

// Three hand-built chapters. `map` rows are terrain codes; spawns are
// [classKey, name, x, y]. Objective text is shown in the HUD and dossier.
export const CHAPTERS = [
  {
    name: "Chapter I — The Lantern Bridge",
    objective: "Defeat the Ashen Court scouts. Hold the shrine.",
    par: 6,
    map: [
      "..F...F...",
      ".FF..~~.h.",
      "..H..~~...",
      "S...##..V.",
      "..H..~~...",
      ".FF..~~...",
      "..F...F...",
    ],
    heroes: [[0, 1, 3], [1, 0, 2], [2, 0, 4], [3, 1, 5]],
    foes: [
      ["husk", "Husk A", 8, 1], ["husk", "Husk B", 8, 5],
      ["stinger", "Stinger", 9, 3], ["hexer", "Hexer", 9, 0],
      ["husk", "Husk C", 7, 3],
    ],
  },
  {
    name: "Chapter II — Pinewood Ambush",
    objective: "Stingers in the pines. Use cover; root them down.",
    par: 7,
    map: [
      "F.F..H..F.",
      ".FFF...FF.",
      "..F.##....",
      "H...SV..H.",
      "..F.##....",
      ".FFF...FF.",
      "F.F..H..F.",
    ],
    heroes: [[0, 1, 3], [1, 0, 1], [2, 0, 5], [3, 1, 5]],
    foes: [
      ["stinger", "Stinger A", 7, 1], ["stinger", "Stinger B", 7, 5],
      ["husk", "Husk A", 8, 3], ["hexer", "Hexer", 9, 3],
      ["brute", "Brute", 9, 1], ["husk", "Husk B", 8, 5],
    ],
  },
  {
    name: "Chapter III — Court of Ash",
    objective: "Break the Ashen Warden. Every lantern counts.",
    par: 8,
    map: [
      "..H..V..H.",
      ".F..##..F.",
      "...F..F...",
      "S..H..H..S",
      "...F..F...",
      ".F..##..F.",
      "..H..V..H.",
    ],
    heroes: [[0, 1, 3], [1, 0, 2], [2, 0, 4], [3, 2, 5]],
    foes: [
      ["warden", "Ashen Warden", 8, 3], ["brute", "Brute", 7, 1],
      ["hexer", "Hexer A", 9, 0], ["hexer", "Hexer B", 9, 6],
      ["stinger", "Stinger", 7, 5], ["husk", "Husk", 6, 3],
    ],
  },
];

export function terrainAt(chapter, x, y) {
  if (x < 0 || y < 0 || x >= COLS || y >= ROWS) return TERRAIN["#"];
  return TERRAIN[chapter.map[y][x]] || TERRAIN["."];
}
export function terrainCode(chapter, x, y) {
  if (x < 0 || y < 0 || x >= COLS || y >= ROWS) return "#";
  return chapter.map[y][x];
}
