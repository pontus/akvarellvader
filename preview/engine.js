// ---------------------------------------------------------------------------
// Watercolor engine (same algorithm as the Kotlin watch face)
// ---------------------------------------------------------------------------
const S = 450;

function mulberry(seed) {
  return function () {
    seed |= 0; seed = seed + 0x6D2B79F5 | 0;
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
class Rng {
  constructor(seed) { this.f = mulberry(seed); }
  next() { return this.f(); }
  range(a, b) { return a + (b - a) * this.f(); }
  gauss() { const u = 1 - this.f(), v = this.f(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
}

const hex = c => [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const rgba = (c, a) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
const PAPER = hex('#f6f1e6');

// Recursive midpoint displacement – the heart of the watercolor look.
function deform(pts, depth, r, scale = 1) {
  let p = pts;
  for (let d = 0; d < depth; d++) {
    const out = [], n = p.length;
    for (let i = 0; i < n; i++) {
      const a = p[i], b = p[(i + 1) % n];
      out.push(a);
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      const v = (a.v + b.v) / 2;
      out.push({ x: (a.x + b.x) / 2 + r.gauss() * len * v * scale,
                 y: (a.y + b.y) / 2 + r.gauss() * len * v * scale, v });
    }
    p = out;
  }
  return p;
}
function pathOf(ctx, p) {
  ctx.beginPath(); ctx.moveTo(p[0].x, p[0].y);
  for (let i = 1; i < p.length; i++) ctx.lineTo(p[i].x, p[i].y);
  ctx.closePath();
}
// Many translucent, slightly different layers of one shape = a wash.
function wash(ctx, poly, color, r, o = {}) {
  const passes = o.passes ?? 18, alpha = o.alpha ?? 0.06, pre = o.pre ?? 2, depth = o.depth ?? 3;
  const base = deform(poly, pre, r);
  const jit = o.jitter ?? 14;
  const soft = o.soft ?? softness(poly);
  ctx.filter = `blur(${soft}px)`;      // soft, bleeding edges
  for (let i = 0; i < passes; i++) {   // each glaze slightly different in hue/value
    const j = r.gauss() * jit;
    ctx.fillStyle = rgba([color[0] + j, color[1] + j * 0.8 + r.gauss() * 4, color[2] + j * 0.6 + r.gauss() * 4], alpha);
    pathOf(ctx, deform(base, depth, r)); ctx.fill();
  }
  ctx.filter = `blur(${soft * 0.7}px)`;
  if (o.fade) {   // pigment settles at the top edge, paper shows through further down
    const [y0, y1, a] = o.fade;
    ctx.save(); ctx.filter = 'none'; pathOf(ctx, base); ctx.clip();
    const g = ctx.createLinearGradient(0, y0, 0, y1);
    g.addColorStop(0, rgba(PAPER, 0)); g.addColorStop(1, rgba(PAPER, a));
    ctx.fillStyle = g; ctx.fillRect(0, y0, S, y1 - y0 + S);
    ctx.restore();
  }
  if (o.edge) {   // pigment pooling along the edge
    ctx.strokeStyle = rgba(mix(color, [20, 20, 30], 0.35), o.edge * 0.6);
    ctx.lineWidth = o.edgeWidth ?? 1.1;
    for (let k = 0; k < 2; k++) { pathOf(ctx, deform(base, 2, r, 0.4)); ctx.stroke(); }
  }
  ctx.filter = 'none';
}
// Blur radius from the shape's size: big washes bleed more than small details.
function softness(poly) {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const p of poly) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }
  return Math.max(0.5, Math.min(3, Math.min(x1 - x0, y1 - y0) * 0.02));
}
function circlePoly(cx, cy, rad, n, v, sy = 1) {
  const p = [];
  for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; p.push({ x: cx + Math.cos(a) * rad, y: cy + Math.sin(a) * rad * sy, v }); }
  return p;
}
function ridge(r, y0, amp, n, rough, v, jag = false) {
  const pts = [], ph = [r.next() * 6.28, r.next() * 6.28, r.next() * 6.28];
  for (let i = 0; i <= n; i++) {
    const t = i / n, x = -40 + (S + 80) * t;
    let h = 0.5 * Math.sin(t * 3.1 + ph[0]) + 0.3 * Math.sin(t * 7.3 + ph[1]) + 0.2 * Math.sin(t * 13 + ph[2]);
    if (jag) h = Math.abs(h) * 1.6 - 0.3 + (i % 2 ? -0.25 : 0.25) * r.next();
    pts.push({ x, y: y0 - amp * h + r.gauss() * rough, v });
  }
  pts.push({ x: S + 40, y: S * 1.6, v: 0.01 }, { x: -40, y: S * 1.6, v: 0.01 });
  return pts;
}
function ridgeY(pts, x) {   // height of a ridge at x (top edge only)
  for (let i = 0; i < pts.length - 3; i++) {
    const a = pts[i], b = pts[i + 1];
    if (x >= a.x && x <= b.x) return a.y + (b.y - a.y) * (x - a.x) / (b.x - a.x);
  }
  return pts[0].y;
}

// ---------------------------------------------------------------------------
// Palettes
// ---------------------------------------------------------------------------
const PHASES = {
  night: { top: '#1b2246', bot: '#3d4a7a', mtn: '#4b5680', hill: '#2e3c58', tree: '#182632', ground: '#38485e', water: '#26355a', ink: '#efe9dc', glow: '#f4e3a1' },
  dawn:  { top: '#7d8cc0', bot: '#f4b79c', mtn: '#8c87ab', hill: '#5e7978', tree: '#2c4842', ground: '#7c8e6a', water: '#9aa7c8', ink: '#2b3140', glow: '#f7c98a' },
  day:   { top: '#5a92cb', bot: '#d2e5ee', mtn: '#8aa4c0', hill: '#6c9a6d', tree: '#2c5743', ground: '#8fae69', water: '#6d9cc2', ink: '#25304a', glow: '#f8dd86' },
  dusk:  { top: '#474c88', bot: '#f19b7b', mtn: '#7a6a96', hill: '#4c5d6a', tree: '#243838', ground: '#5d6a55', water: '#7d7aa4', ink: '#f3ece0', glow: '#f6b479' },
};

function palette(w) {
  const base = PHASES[w.phase];
  const P = {}; for (const k in base) P[k] = hex(base[k]);
  const grey = w.phase === 'night' ? hex('#353a48') : hex('#a3abb5');
  const over = { clear: 0, partly: 0.12, cloudy: 0.5, fog: 0.62, drizzle: 0.45, rain: 0.55, snow: 0.5, thunder: 0.62 }[w.kind];
  for (const k of ['top', 'bot', 'mtn', 'hill', 'tree', 'ground', 'water']) P[k] = mix(P[k], grey, over * (k === 'tree' ? 0.4 : 1));
  if (w.snowCover) {
    const snow = w.phase === 'night' ? hex('#8c98b8') : hex('#f3f5f8');
    P.ground = mix(P.ground, snow, 0.88);
    P.hill = mix(P.hill, snow, 0.62);
    P.mtn = mix(P.mtn, snow, 0.5);
    P.shadow = w.phase === 'night' ? hex('#56628a') : hex('#b6c5db');
  }
  P.shadow = P.shadow || PAPER;
  P.over = over;
  return P;
}

// ---------------------------------------------------------------------------
// Scene painting (cached bitmap)
// ---------------------------------------------------------------------------
function makePaperTexture() {
  const c = new OffscreenCanvas(S, S), x = c.getContext('2d');
  const img = x.createImageData(S, S), r = new Rng(7);
  for (let i = 0; i < S * S; i++) {
    const n = 236 + r.next() * 19;
    img.data[i * 4] = n; img.data[i * 4 + 1] = n - 1; img.data[i * 4 + 2] = n - 4; img.data[i * 4 + 3] = 255;
  }
  x.putImageData(img, 0, 0);
  x.strokeStyle = 'rgba(120,100,70,0.05)';
  for (let i = 0; i < 260; i++) {  // paper fibres
    const px = r.next() * S, py = r.next() * S, a = r.next() * 6.28, l = 4 + r.next() * 10;
    x.beginPath(); x.moveTo(px, py); x.quadraticCurveTo(px + Math.cos(a) * l, py + Math.sin(a + 1) * l, px + Math.cos(a) * l * 1.6, py + Math.sin(a) * l * 1.6); x.stroke();
  }
  return c;
}
const paperTex = makePaperTexture();

function spruce(ctx, r, x, yBase, h, color, snow, snowCol) {
  const w = h * 0.36, tiers = 5 + (h > 40 ? 2 : 0), p = [];
  p.push({ x, y: yBase - h, v: 0.02 });
  for (let i = 1; i <= tiers; i++) {
    const t = i / tiers, ty = yBase - h + h * 0.92 * t, tw = w * (0.25 + 0.75 * t);
    p.push({ x: x + tw, y: ty, v: 0.06 }, { x: x + tw * 0.45, y: ty - h * 0.03, v: 0.05 });
  }
  p.push({ x: x + w * 0.12, y: yBase + 2, v: 0.02 }, { x: x - w * 0.12, y: yBase + 2, v: 0.02 });
  for (let i = tiers; i >= 1; i--) {
    const t = i / tiers, ty = yBase - h + h * 0.92 * t, tw = w * (0.25 + 0.75 * t);
    p.push({ x: x - tw * 0.45, y: ty - h * 0.03, v: 0.05 }, { x: x - tw, y: ty, v: 0.06 });
  }
  wash(ctx, p, color, r, { passes: 7, alpha: 0.16, pre: 1, depth: 2, soft: Math.min(0.9, 0.3 + h * 0.004) });
  if (snow) {
    for (let i = 1; i <= tiers; i++) {
      const t = i / tiers, ty = yBase - h + h * 0.92 * t - h * 0.05, tw = w * (0.25 + 0.75 * t) * 0.75;
      wash(ctx, [{ x: x - tw, y: ty + 1, v: 0.05 }, { x, y: ty - h * 0.06, v: 0.05 }, { x: x + tw, y: ty + 1, v: 0.05 }, { x, y: ty + h * 0.02, v: 0.05 }],
        snowCol, r, { passes: 4, alpha: 0.35, pre: 1, depth: 2, soft: 0.6 });
    }
  }
}

function cottage(ctx, r, x, y, w, P, w8) {
  const h = w * 0.62, wall = hex('#a7362b'), night = w8.phase === 'night' || w8.phase === 'dusk';
  wash(ctx, [{ x: x - w / 2, y: y - h, v: 0.01 }, { x: x + w / 2, y: y - h, v: 0.01 }, { x: x + w / 2, y, v: 0.01 }, { x: x - w / 2, y, v: 0.01 }],
    mix(wall, hex('#3a2a35'), night ? 0.45 : 0.1), r, { passes: 8, alpha: 0.2, pre: 1, depth: 2, soft: 0.4 });
  const roof = w8.snowCover ? mix(PAPER, hex('#c9d3e3'), 0.2) : hex('#33343c');
  wash(ctx, [{ x: x - w * 0.62, y: y - h + 1, v: 0.01 }, { x: x - w * 0.32, y: y - h - w * 0.38, v: 0.01 }, { x: x + w * 0.32, y: y - h - w * 0.38, v: 0.01 }, { x: x + w * 0.62, y: y - h + 1, v: 0.01 }],
    roof, r, { passes: 8, alpha: w8.snowCover ? 0.4 : 0.2, pre: 1, depth: 2, soft: 0.4 });
  // window
  const wx = x + w * 0.18, wy = y - h * 0.62, ws = w * 0.2;
  if (night) {
    const g = ctx.createRadialGradient(wx, wy, 0, wx, wy, w * 0.9);
    g.addColorStop(0, rgba(P.glow, 0.55)); g.addColorStop(1, rgba(P.glow, 0));
    ctx.fillStyle = g; ctx.fillRect(wx - w, wy - w, w * 2, w * 2);
  }
  ctx.fillStyle = night ? rgba(hex('#ffe7a3'), 0.95) : rgba(hex('#f2eee4'), 0.9);
  ctx.fillRect(wx - ws / 2, wy - ws / 2, ws, ws);
  ctx.fillStyle = rgba(hex('#f2eee4'), 0.85);
  ctx.fillRect(x - w * 0.3, y - h * 0.62, w * 0.16, h * 0.62);   // door
}

function paintScene(w) {
  const P = palette(w);
  const r = new Rng(1234);         // fixed seed: same landscape, new weather
  const c = new OffscreenCanvas(S, S), ctx = c.getContext('2d');
  ctx.fillStyle = rgba(PAPER, 1); ctx.fillRect(0, 0, S, S);

  const waterY = S * 0.68, lakeBottom = S * 0.775;

  // --- everything above the waterline goes to its own layer (for the reflection)
  const up = new OffscreenCanvas(S, S), u = up.getContext('2d');
  // sky: gradient + mottled wet-in-wet blobs
  const g = u.createLinearGradient(0, 0, 0, waterY);
  g.addColorStop(0, rgba(P.top, 0.85)); g.addColorStop(0.75, rgba(P.bot, 0.7)); g.addColorStop(1, rgba(mix(P.bot, PAPER, 0.4), 0.5));
  u.fillStyle = g; u.fillRect(0, 0, S, waterY + 4);
  for (let i = 0; i < 16; i++) {
    const cy = r.range(-0.05, 0.6) * S;
    wash(u, circlePoly(r.range(0, S), cy, r.range(0.12, 0.28) * S, 9, 0.12, 0.6),
      mix(P.top, P.bot, Math.min(1, cy / (S * 0.55))), r, { passes: 6, alpha: 0.05, pre: 2, depth: 3 });
  }
  for (let i = 0; i < 6; i++)  // lifted (blotted) highlights
    wash(u, circlePoly(r.range(0, S), r.range(0.05, 0.45) * S, r.range(0.05, 0.12) * S, 8, 0.15, 0.5), PAPER, r, { passes: 5, alpha: 0.06 });

  // sun / moon
  const showSun = w.phase !== 'night' && P.over < 0.45;
  const sunPos = { dawn: [0.2, 0.5], day: [0.77, 0.17], dusk: [0.8, 0.5], night: [0.25, 0.17] }[w.phase];
  const sx = sunPos[0] * S, sy = sunPos[1] * S;
  if (showSun) {
    const gl = u.createRadialGradient(sx, sy, 0, sx, sy, S * 0.25);
    gl.addColorStop(0, rgba(P.glow, 0.55 * (1 - P.over))); gl.addColorStop(1, rgba(P.glow, 0));
    u.fillStyle = gl; u.fillRect(0, 0, S, S);
    wash(u, circlePoly(sx, sy, S * 0.045, 10, 0.04), mix(P.glow, hex('#f2a54a'), 0.25), r, { passes: 10, alpha: 0.12 * (1 - P.over * 0.8) });
  } else if (w.phase === 'night' && P.over < 0.55) {
    const gl = u.createRadialGradient(sx, sy, 0, sx, sy, S * 0.16);
    gl.addColorStop(0, 'rgba(230,230,210,0.25)'); gl.addColorStop(1, 'rgba(230,230,210,0)');
    u.fillStyle = gl; u.fillRect(0, 0, S, S);
    wash(u, circlePoly(sx, sy, S * 0.038, 10, 0.03), hex('#f1ecd8'), r, { passes: 10, alpha: 0.2 });
    wash(u, circlePoly(sx + S * 0.017, sy - S * 0.008, S * 0.034, 10, 0.03), P.top, r, { passes: 8, alpha: 0.18 });  // crescent
  }

  // far mountains
  const mtn = ridge(r, S * 0.55, S * 0.11, 16, S * 0.012, 0.09, true);
  wash(u, mtn, P.mtn, r, { passes: 18, alpha: 0.055, edge: 0.06, fade: [S * 0.47, S * 0.66, 0.55] });
  const capCol = w.phase === 'night' ? mix(P.mtn, hex('#c9cfe4'), 0.45) : mix(PAPER, P.mtn, 0.12);
  for (let i = 1; i < mtn.length - 3; i++) {   // snow on the highest peaks
    const p = mtn[i];
    if (p.y > mtn[i - 1].y || p.y > mtn[i + 1].y || p.y > S * 0.53) continue;
    const d = S * (w.snowCover ? 0.035 : 0.02), l = mtn[i - 1], rr = mtn[i + 1];
    wash(u, [{ x: p.x, y: p.y + 1, v: 0.03 },
             { x: p.x + (rr.x - p.x) * 0.45, y: p.y + (rr.y - p.y) * 0.45 + 1, v: 0.05 },
             { x: p.x + d * 0.3, y: p.y + d, v: 0.25 }, { x: p.x - d * 0.2, y: p.y + d * 0.8, v: 0.25 },
             { x: p.x + (l.x - p.x) * 0.45, y: p.y + (l.y - p.y) * 0.45 + 1, v: 0.05 }], capCol, r, { passes: 7, alpha: 0.2, jitter: 4 });
  }
  // mid hills
  const hill = ridge(r, S * 0.635, S * 0.035, 10, S * 0.004, 0.05);
  wash(u, hill, P.hill, r, { passes: 20, alpha: 0.06, edge: 0.07, fade: [S * 0.6, S * 0.72, 0.35] });
  if (w.snowCover)
    wash(u, ridge(new Rng(99), S * 0.665, S * 0.02, 8, 0, 0.08), P.shadow, r, { passes: 8, alpha: 0.05 });
  // forest on the hills
  for (let i = 0; i < 46; i++) {
    const x = r.range(-10, S + 10);
    if (x > S * 0.56 && x < S * 0.74) continue;   // clearing for the cottage
    const yb = Math.min(ridgeY(hill, x) + r.range(4, 16), waterY + 2);
    spruce(u, r, x, yb, r.range(10, 24), P.tree, w.snowCover, w.phase === 'night' ? mix(P.shadow, hex('#dfe4f2'), 0.3) : mix(PAPER, P.shadow || PAPER, 0.15));
  }
  cottage(u, r, S * 0.64, Math.min(ridgeY(hill, S * 0.64) + 14, waterY - 2), S * 0.06, P, w);
  ctx.drawImage(up, 0, 0);

  // --- lake with reflection
  const lake = [{ x: -40, y: waterY, v: 0.002 }, { x: S + 40, y: waterY, v: 0.002 }, { x: S + 40, y: lakeBottom + 8, v: 0.02 }, { x: -40, y: lakeBottom - 4, v: 0.02 }];
  ctx.save();
  pathOf(ctx, lake); ctx.clip();
  ctx.fillStyle = rgba(mix(P.water, PAPER, w.frozen ? 0.55 : 0.1), 1); ctx.fillRect(0, waterY, S, S);
  ctx.globalAlpha = w.frozen ? 0.18 : 0.5;
  ctx.translate(0, waterY * 2); ctx.scale(1, -1);
  ctx.drawImage(up, 0, waterY - S * 0.25, S, S * 0.25, 0, waterY - S * 0.25, S, S * 0.25);
  ctx.restore();
  ctx.strokeStyle = rgba(PAPER, w.frozen ? 0.5 : 0.35);
  for (let i = 0; i < 22; i++) {     // ripple lines / ice cracks
    const y = r.range(waterY + 2, lakeBottom), x = r.range(0, S), l = r.range(10, 50);
    ctx.lineWidth = r.range(0.6, 1.6);
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + l, y + (w.frozen ? r.range(-3, 3) : 0)); ctx.stroke();
  }

  // --- foreground
  const fg = ridge(r, S * 0.8, S * 0.03, 8, S * 0.004, 0.04);
  wash(ctx, fg, P.ground, r, { passes: 20, alpha: 0.07, edge: 0.06, fade: [S * 0.76, S * 1.0, 0.5] });
  if (w.snowCover) wash(ctx, ridge(new Rng(5), S * 0.9, S * 0.03, 6, 0, 0.1), P.shadow, r, { passes: 10, alpha: 0.06 });
  else for (let i = 0; i < 40; i++) {   // grass strokes
    const x = r.range(0, S), y = r.range(S * 0.82, S);
    ctx.strokeStyle = rgba(mix(P.tree, P.ground, 0.4), 0.25); ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + r.range(-3, 3), y - r.range(4, 9)); ctx.stroke();
  }
  const treeSnow = w.phase === 'night' ? mix(P.shadow || PAPER, hex('#dfe4f2'), 0.35) : mix(PAPER, P.shadow || PAPER, 0.1);
  // framing spruces
  spruce(ctx, r, S * 0.12, S * 0.93, S * 0.3, P.tree, w.snowCover, treeSnow);
  spruce(ctx, r, S * 0.21, S * 0.96, S * 0.2, P.tree, w.snowCover, treeSnow);
  spruce(ctx, r, S * 0.88, S * 0.94, S * 0.26, P.tree, w.snowCover, treeSnow);

  // --- paper grain over everything
  ctx.globalCompositeOperation = 'multiply';
  ctx.drawImage(paperTex, 0, 0);
  ctx.globalCompositeOperation = 'source-over';

  return { canvas: c, P, mtn, hill, fg, waterY, lakeBottom };
}

function paintCloud(seed, w, h, color, shade) {
  const r = new Rng(seed), c = new OffscreenCanvas(w, h), x = c.getContext('2d');
  const n = 5 + (seed % 4);
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n, cx = w * (0.15 + 0.7 * t) + r.range(-8, 8);
    const rad = h * (0.22 + 0.2 * Math.sin(t * Math.PI)) * r.range(0.8, 1.15);
    const cy = h * 0.62 - rad * 0.35;
    wash(x, circlePoly(cx, cy + rad * 0.25, rad, 9, 0.1, 0.75), shade, r, { passes: 5, alpha: 0.06, soft: 3 });
    wash(x, circlePoly(cx, cy, rad, 9, 0.1, 0.75), color, r, { passes: 6, alpha: 0.08, soft: 2.5 });
  }
  return c;
}
function paintFog(seed, w, h, color) {
  const r = new Rng(seed), c = new OffscreenCanvas(w, h), x = c.getContext('2d');
  wash(x, circlePoly(w / 2, h / 2, w * 0.42, 12, 0.06, h / w * 0.9), color, r, { passes: 12, alpha: 0.08, jitter: 3, soft: 6 });
  return c;
}

