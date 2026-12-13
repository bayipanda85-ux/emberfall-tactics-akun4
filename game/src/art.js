// Emberfall Accord — all art is canvas paths drawn at runtime.
// Terrain tiles, unit figures (hood, weapon, shield per class), lanterns,
// particles and UI ornaments. No image assets, nothing loaded.

export function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// Deterministic per-tile pseudo-random so the board never shimmers.
export function tileRand(x, y, salt) {
  let n = (x * 374761393 + y * 668265263 + (salt || 0) * 974634211) >>> 0;
  n = (n ^ (n >> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >> 16)) >>> 0) / 4294967295;
}

const TILE_FILL = {
  ".": ["#3d5a3a", "#46663f"], F: ["#2c4a30", "#33543a"],
  H: ["#6b6257", "#776c5e"], "~": ["#1d4e6b", "#25607f"],
  S: ["#5a5a3a", "#66663f"], V: ["#4a3230", "#573a34"], "#": ["#3a3f4a", "#454b58"],
};

export function drawTerrainTile(ctx, code, x, y, w, h, gx, gy, time) {
  const fills = TILE_FILL[code] || TILE_FILL["."];
  ctx.fillStyle = (gx + gy) % 2 ? fills[0] : fills[1];
  ctx.fillRect(x, y, w, h);
  // bevel: light top edge, dark bottom edge — reads as a raised board
  ctx.fillStyle = "rgba(255,255,255,0.07)"; ctx.fillRect(x, y, w, 2);
  ctx.fillStyle = "rgba(0,0,0,0.22)"; ctx.fillRect(x, y + h - 3, w, 3);
  ctx.strokeStyle = "rgba(10,16,12,0.35)"; ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);

  if (code === "." || code === "S") {
    ctx.strokeStyle = "rgba(190,230,160,0.35)"; ctx.lineWidth = 1.4;
    for (let i = 0; i < 5; i++) {
      const px = x + 6 + tileRand(gx, gy, i) * (w - 12);
      const py = y + h - 6 - tileRand(gx, gy, i + 9) * 10;
      ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px + 2, py - 6); ctx.stroke();
    }
    if (tileRand(gx, gy, 31) > 0.72) { // tiny lantern flower
      ctx.fillStyle = "#ffd98a";
      ctx.beginPath(); ctx.arc(x + w * 0.72, y + h * 0.3, 2.4, 0, 7); ctx.fill();
    }
  }
  if (code === "F") {
    drawPine(ctx, x + w * 0.3, y + h * 0.86, h * 0.78);
    drawPine(ctx, x + w * 0.68, y + h * 0.92, h * 0.95);
    drawPine(ctx, x + w * 0.5, y + h * 0.8, h * 0.6);
  }
  if (code === "H") {
    ctx.fillStyle = "rgba(0,0,0,0.18)";
    ctx.beginPath();
    ctx.moveTo(x + 4, y + h - 4); ctx.lineTo(x + w * 0.4, y + 8);
    ctx.lineTo(x + w * 0.72, y + h * 0.42); ctx.lineTo(x + w - 4, y + h - 4);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = "rgba(255,240,210,0.5)"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x + w * 0.4, y + 8); ctx.lineTo(x + w * 0.72, y + h * 0.42); ctx.stroke();
    ctx.fillStyle = "#ffe9b0"; ctx.font = "bold 11px Georgia";
    ctx.fillText("▲", x + w - 15, y + 14);
  }
  if (code === "~") {
    ctx.strokeStyle = "rgba(170,225,255,0.55)"; ctx.lineWidth = 2;
    for (let i = 0; i < 3; i++) {
      const wy = y + 10 + i * (h / 3) + Math.sin(time / 700 + gx + i) * 1.6;
      ctx.beginPath();
      for (let px = 0; px <= w - 8; px += 8) {
        const yy = wy + Math.sin((px + time / 9) / 9 + i) * 1.8;
        if (px === 0) ctx.moveTo(x + 4 + px, yy); else ctx.lineTo(x + 4 + px, yy);
      }
      ctx.stroke();
    }
  }
  if (code === "S") {
    // dawn shrine: stone arch, hanging lantern, warm pool of light
    const glow = ctx.createRadialGradient(x + w / 2, y + h / 2, 2, x + w / 2, y + h / 2, w * 0.62);
    glow.addColorStop(0, "rgba(255,214,130,0.5)"); glow.addColorStop(1, "rgba(255,214,130,0)");
    ctx.fillStyle = glow; ctx.fillRect(x, y, w, h);
    ctx.fillStyle = "#8a7f68";
    ctx.fillRect(x + w * 0.18, y + h * 0.3, 5, h * 0.56);
    ctx.fillRect(x + w * 0.74, y + h * 0.3, 5, h * 0.56);
    ctx.fillRect(x + w * 0.12, y + h * 0.2, w * 0.68, 6);
    drawLantern(ctx, x + w / 2, y + h * 0.52, 7, time);
  }
  if (code === "V") {
    ctx.fillStyle = "#2a1a16";
    ctx.beginPath(); ctx.ellipse(x + w / 2, y + h * 0.62, w * 0.3, h * 0.2, 0, 0, 7); ctx.fill();
    const pulse = 0.65 + Math.sin(time / 260 + gx * 2 + gy) * 0.35;
    ctx.fillStyle = `rgba(255,${Math.floor(110 + pulse * 70)},40,${0.75 * pulse})`;
    ctx.beginPath(); ctx.ellipse(x + w / 2, y + h * 0.62, w * 0.19, h * 0.11, 0, 0, 7); ctx.fill();
    ctx.fillStyle = "rgba(255,190,90,0.9)";
    for (let i = 0; i < 3; i++) {
      const rise = ((time / 14 + i * 23 + gx * 7) % 26);
      ctx.beginPath();
      ctx.arc(x + w / 2 + Math.sin(i * 2.4 + time / 300) * 7, y + h * 0.6 - rise, 1.7, 0, 7);
      ctx.fill();
    }
  }
  if (code === "#") {
    ctx.fillStyle = "#565e6e";
    ctx.fillRect(x + 3, y + 5, w - 6, h - 9);
    ctx.fillStyle = "#6a7384"; ctx.fillRect(x + 3, y + 5, w - 6, 7);
    ctx.strokeStyle = "rgba(0,0,0,0.4)"; ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(x + 3, y + h * 0.42); ctx.lineTo(x + w - 3, y + h * 0.42);
    ctx.moveTo(x + 3, y + h * 0.7); ctx.lineTo(x + w - 3, y + h * 0.7);
    ctx.moveTo(x + w * 0.4, y + 5); ctx.lineTo(x + w * 0.4, y + h * 0.42);
    ctx.moveTo(x + w * 0.66, y + h * 0.42); ctx.lineTo(x + w * 0.66, y + h * 0.7);
    ctx.stroke();
    ctx.fillStyle = "rgba(140,190,120,0.65)";
    ctx.beginPath(); ctx.arc(x + w * 0.2, y + 8, 4, 0, 7); ctx.arc(x + w * 0.3, y + 6, 3, 0, 7); ctx.fill();
  }
}

function drawPine(ctx, cx, baseY, height) {
  ctx.fillStyle = "#4a3520";
  ctx.fillRect(cx - 2, baseY - height * 0.22, 4, height * 0.22);
  const tiers = [[0.46, 0.18], [0.38, 0.42], [0.28, 0.66], [0.16, 0.88]];
  for (const [halfW, top] of tiers) {
    ctx.fillStyle = top > 0.6 ? "#2f6b3e" : "#265433";
    ctx.beginPath();
    ctx.moveTo(cx - height * halfW * 0.62, baseY - height * top);
    ctx.lineTo(cx, baseY - height * (top + 0.3));
    ctx.lineTo(cx + height * halfW * 0.62, baseY - height * top);
    ctx.closePath(); ctx.fill();
  }
}

export function drawLantern(ctx, cx, cy, r, time) {
  const flicker = 0.9 + Math.sin(time / 130 + cx) * 0.1;
  const glow = ctx.createRadialGradient(cx, cy, 1, cx, cy, r * 3.4);
  glow.addColorStop(0, `rgba(255,205,110,${0.55 * flicker})`);
  glow.addColorStop(1, "rgba(255,205,110,0)");
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(cx, cy, r * 3.4, 0, 7); ctx.fill();
  ctx.fillStyle = "#ffca7a";
  ctx.beginPath(); ctx.ellipse(cx, cy, r * 0.72, r, 0, 0, 7); ctx.fill();
  ctx.strokeStyle = "#a86a1e"; ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.ellipse(cx, cy, r * 0.72, r, 0, 0, 7); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(cx - r * 0.72, cy); ctx.lineTo(cx + r * 0.72, cy); ctx.stroke();
  ctx.fillStyle = "#7a4a12"; ctx.fillRect(cx - 2.5, cy - r - 3, 5, 3);
}

// One readable figure per class: cloak colour = class, weapon silhouette
// tells the role at screenshot size. `facing` 1 = right, -1 = left.
export function drawUnitFigure(ctx, unit, cx, baseY, scale, time, opts) {
  const o = opts || {};
  const s = scale;
  const bob = o.dead ? 0 : Math.sin(time / 420 + unit.seed * 3) * 1.4 * s;
  const y = baseY + bob;
  const face = unit.facing || 1;
  ctx.save();
  ctx.translate(cx, y);
  ctx.scale(face * s, s);
  if (o.dead) { ctx.rotate(1.35); ctx.globalAlpha = 0.55; }

  // shadow + team ring are drawn by the caller; here: body
  const c = unit.def.color, dark = unit.def.dark;
  // cloak
  ctx.fillStyle = dark;
  ctx.beginPath();
  ctx.moveTo(-11, 0); ctx.quadraticCurveTo(-13, -22, -6, -30);
  ctx.lineTo(6, -30); ctx.quadraticCurveTo(13, -22, 11, 0);
  ctx.quadraticCurveTo(0, 3, -11, 0); ctx.fill();
  ctx.fillStyle = c;
  ctx.beginPath();
  ctx.moveTo(-8, -1); ctx.quadraticCurveTo(-9, -20, -4, -28);
  ctx.lineTo(4, -28); ctx.quadraticCurveTo(9, -20, 8, -1);
  ctx.quadraticCurveTo(0, 1.5, -8, -1); ctx.fill();
  // belt + sash
  ctx.fillStyle = "rgba(30,20,10,0.75)"; ctx.fillRect(-7, -15, 14, 3.4);
  ctx.fillStyle = "#ffe9b0"; ctx.fillRect(-1.6, -15, 3.2, 3.4);
  // head + hood
  ctx.fillStyle = unit.team === "hero" ? "#f2c99a" : "#d8cbb8";
  ctx.beginPath(); ctx.arc(0, -33, 6.4, 0, 7); ctx.fill();
  ctx.fillStyle = dark;
  ctx.beginPath(); ctx.arc(0, -35, 7.6, Math.PI * 0.95, Math.PI * 2.05); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-7.6, -35); ctx.lineTo(-4, -28); ctx.lineTo(-8.6, -27); ctx.closePath(); ctx.fill();
  // eyes
  ctx.fillStyle = unit.team === "hero" ? "#26303a" : "#ff5a3c";
  ctx.beginPath(); ctx.arc(2.4, -33, 1.15, 0, 7); ctx.arc(-1.6, -33, 1.15, 0, 7); ctx.fill();

  const k = unit.key;
  ctx.lineCap = "round";
  if (k === "blade" || k === "husk" || k === "warden") {
    // sword / claws / spear raised on the facing side
    ctx.strokeStyle = "#e8eef4"; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(9, -20); ctx.lineTo(19, -38); ctx.stroke();
    ctx.strokeStyle = "#8a5a12"; ctx.lineWidth = 3.4;
    ctx.beginPath(); ctx.moveTo(6.5, -16.5); ctx.lineTo(10.5, -22); ctx.stroke();
    if (k === "blade") { // shield with lantern mark
      ctx.fillStyle = "#7a4a12";
      ctx.beginPath(); ctx.moveTo(-13, -26); ctx.lineTo(-5, -26); ctx.lineTo(-5, -12);
      ctx.quadraticCurveTo(-9, -7, -13, -12); ctx.closePath(); ctx.fill();
      ctx.fillStyle = "#ffd98a"; ctx.beginPath(); ctx.arc(-9, -18, 2.6, 0, 7); ctx.fill();
    }
    if (k === "warden") { // horned helm
      ctx.strokeStyle = "#f2e6c9"; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(-6, -39); ctx.quadraticCurveTo(-13, -44, -14, -37); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(6, -39); ctx.quadraticCurveTo(13, -44, 14, -37); ctx.stroke();
    }
  } else if (k === "bow") {
    ctx.strokeStyle = "#6b4a26"; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(10, -24, 13, -1.25, 1.25); ctx.stroke();
    ctx.strokeStyle = "rgba(240,240,230,0.85)"; ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(10 + Math.cos(-1.25) * 13, -24 + Math.sin(-1.25) * 13);
    ctx.lineTo(10 + Math.cos(1.25) * 13, -24 + Math.sin(1.25) * 13); ctx.stroke();
    ctx.strokeStyle = "#d8c9a0"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(2, -24); ctx.lineTo(20, -24); ctx.stroke();
  } else if (k === "mage" || k === "hexer") {
    ctx.strokeStyle = "#5a3d22"; ctx.lineWidth = 3.2;
    ctx.beginPath(); ctx.moveTo(10, -2); ctx.lineTo(13, -40); ctx.stroke();
    const pulse = 0.8 + Math.sin(time / 180 + unit.seed) * 0.25;
    const orb = ctx.createRadialGradient(13, -43, 1, 13, -43, 10 * pulse);
    orb.addColorStop(0, k === "mage" ? "rgba(255,190,90,0.95)" : "rgba(190,150,255,0.95)");
    orb.addColorStop(1, "rgba(255,120,40,0)");
    ctx.fillStyle = orb; ctx.beginPath(); ctx.arc(13, -43, 10 * pulse, 0, 7); ctx.fill();
    ctx.fillStyle = k === "mage" ? "#ffb35c" : "#c9a8ff";
    ctx.beginPath(); ctx.arc(13, -43, 3.6, 0, 7); ctx.fill();
  } else if (k === "mend") {
    ctx.strokeStyle = "#8a6a3a"; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(9, -18); ctx.lineTo(15, -34); ctx.stroke();
    ctx.fillStyle = "#ffd98a";
    ctx.beginPath(); ctx.moveTo(11.5, -34); ctx.lineTo(18.5, -34); ctx.lineTo(16.5, -27);
    ctx.lineTo(13.5, -27); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.arc(15, -25.6, 1.8, 0, 7); ctx.fill();
  } else if (k === "stinger") {
    ctx.strokeStyle = "#e8b8e0"; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(8, -22); ctx.quadraticCurveTo(20, -30, 22, -18); ctx.stroke();
    ctx.fillStyle = "#ff8bd8";
    ctx.beginPath(); ctx.moveTo(22, -18); ctx.lineTo(17, -14); ctx.lineTo(24, -12); ctx.closePath(); ctx.fill();
    ctx.fillStyle = "rgba(230,200,255,0.5)"; // glass wings
    ctx.beginPath(); ctx.ellipse(-9, -30, 9, 3.6, -0.7, 0, 7); ctx.fill();
  } else if (k === "brute") {
    ctx.scale(1.22, 1.14);
    ctx.strokeStyle = "#4a3526"; ctx.lineWidth = 4.4;
    ctx.beginPath(); ctx.moveTo(9, -16); ctx.lineTo(17, -36); ctx.stroke();
    ctx.fillStyle = "#6b5a4a";
    ctx.beginPath(); ctx.arc(18.5, -39, 6.4, 0, 7); ctx.fill();
    ctx.fillStyle = "#ff8a5c"; ctx.beginPath(); ctx.arc(16.5, -41, 2, 0, 7); ctx.fill();
  }
  ctx.restore();
}

export function drawSkyBackdrop(ctx, w, h, time) {
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, "#16233d"); sky.addColorStop(0.55, "#24365a");
  sky.addColorStop(1, "#3a4a63");
  ctx.fillStyle = sky; ctx.fillRect(0, 0, w, h);
  // stars
  ctx.fillStyle = "rgba(255,244,214,0.8)";
  for (let i = 0; i < 90; i++) {
    const sx = tileRand(i, 3, 7) * w, sy = tileRand(i, 5, 11) * h * 0.5;
    const tw = 0.4 + Math.abs(Math.sin(time / 900 + i)) * 0.6;
    ctx.globalAlpha = tw * 0.8;
    ctx.fillRect(sx, sy, 1.7, 1.7);
  }
  ctx.globalAlpha = 1;
  // moon + far sky-islands
  const moon = ctx.createRadialGradient(w - 120, 52, 4, w - 120, 52, 60);
  moon.addColorStop(0, "rgba(255,240,200,0.9)"); moon.addColorStop(1, "rgba(255,240,200,0)");
  ctx.fillStyle = moon; ctx.beginPath(); ctx.arc(w - 120, 52, 60, 0, 7); ctx.fill();
  ctx.fillStyle = "#f7ead0"; ctx.beginPath(); ctx.arc(w - 120, 52, 21, 0, 7); ctx.fill();
  ctx.fillStyle = "rgba(22,35,61,0.85)";
  for (let i = 0; i < 5; i++) {
    const ix = 60 + i * 270 + tileRand(i, 9, 3) * 60;
    const iy = 26 + tileRand(i, 4, 5) * 40 + Math.sin(time / 2400 + i * 2) * 3;
    ctx.beginPath();
    ctx.ellipse(ix, iy, 52, 9, 0, 0, 7);
    ctx.moveTo(ix - 34, iy + 4); ctx.lineTo(ix, iy + 30); ctx.lineTo(ix + 34, iy + 4);
    ctx.closePath(); ctx.fill();
  }
}
