import * as THREE from 'three';
import { rng, hashString } from './math';

const cache = {};

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')];
}

function tex(canvas, srgb = true) {
  const t = new THREE.CanvasTexture(canvas);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Soft round glow — used for sprites and particles. */
export function glowTexture() {
  if (cache.glow) return cache.glow;
  const [c, g] = makeCanvas(128, 128);
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.18, 'rgba(255,255,255,0.65)');
  grd.addColorStop(0.45, 'rgba(255,255,255,0.16)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  return (cache.glow = tex(c));
}

/** Stylized Spider-Man spiderweb decal with radial spokes, sagging spiral silk, and impact center. */
export function webTexture() {
  if (cache.web) return cache.web;
  const [c, g] = makeCanvas(512, 512);
  const cx = 256;
  const cy = 256;

  g.clearRect(0, 0, 512, 512);

  // Outer anchor lines
  g.strokeStyle = 'rgba(255, 255, 255, 0.85)';
  g.lineWidth = 4.5;
  g.lineCap = 'round';
  const spokes = 16;
  for (let i = 0; i < spokes; i++) {
    const ang = (i / spokes) * Math.PI * 2;
    const len = 210 + (i % 2 === 0 ? 35 : 15);
    g.beginPath();
    g.moveTo(cx, cy);
    g.lineTo(cx + Math.cos(ang) * len, cy + Math.sin(ang) * len);
    g.stroke();
  }

  // Concentric spiral rings with natural silk sag
  const rings = 7;
  g.lineWidth = 4;
  for (let ring = 1; ring <= rings; ring++) {
    const rad = (ring / rings) * 215;
    g.beginPath();
    for (let i = 0; i <= spokes; i++) {
      const a1 = (i / spokes) * Math.PI * 2;
      const a2 = ((i + 1) / spokes) * Math.PI * 2;
      const x1 = cx + Math.cos(a1) * rad;
      const y1 = cy + Math.sin(a1) * rad;
      const x2 = cx + Math.cos(a2) * rad;
      const y2 = cy + Math.sin(a2) * rad;
      // Inward silk sag toward center
      const mx = (x1 + x2) * 0.5 - Math.cos((a1 + a2) * 0.5) * (rad * 0.08);
      const my = (y1 + y2) * 0.5 - Math.sin((a1 + a2) * 0.5) * (rad * 0.08);
      if (i === 0) g.moveTo(x1, y1);
      g.quadraticCurveTo(mx, my, x2, y2);
    }
    g.strokeStyle = ring === rings ? 'rgba(255, 255, 255, 0.7)' : 'rgba(255, 255, 255, 0.95)';
    g.stroke();
  }

  // Glowing central hub impact burst
  const grd = g.createRadialGradient(cx, cy, 0, cx, cy, 55);
  grd.addColorStop(0, 'rgba(255, 255, 255, 1)');
  grd.addColorStop(0.35, 'rgba(255, 255, 255, 0.88)');
  grd.addColorStop(0.7, 'rgba(240, 248, 255, 0.4)');
  grd.addColorStop(1, 'rgba(255, 255, 255, 0)');
  g.fillStyle = grd;
  g.beginPath();
  g.arc(cx, cy, 55, 0, Math.PI * 2);
  g.fill();

  return (cache.web = tex(c));
}

/** 3-step ramp for cel shading. */
export function toonRamp() {
  if (cache.ramp) return cache.ramp;
  // a smooth light ramp (painted light) instead of hard cartoon bands
  const data = new Uint8Array([128, 128, 128, 255, 168, 168, 168, 255, 212, 212, 212, 255, 255, 255, 255, 255]);
  const t = new THREE.DataTexture(data, 4, 1);
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return (cache.ramp = t);
}

/**
 * 2×2 atlas of anime cumulus clouds. Red channel = "lit" (1) vs "shadow" (0),
 * alpha = shape. Flat bottoms, lit tops, crisp terminator — the classic look.
 */
export function cloudAtlas() {
  if (cache.clouds) return cache.clouds;
  const [c, g] = makeCanvas(1024, 512);
  const rand = rng(7);
  for (let cell = 0; cell < 4; cell++) {
    const ox = (cell % 2) * 512;
    const oy = Math.floor(cell / 2) * 256;
    const circles = [];
    const n = 9 + Math.floor(rand() * 5);
    for (let i = 0; i < n; i++) {
      const u = i / (n - 1);
      const r = (24 + 64 * Math.sin(Math.PI * (0.12 + u * 0.76))) * (0.75 + rand() * 0.35);
      const x = ox + 95 + u * 322 + (rand() - 0.5) * 24;
      const y = oy + 210 - r * (0.55 + rand() * 0.3);
      circles.push([x, y, r]);
    }
    for (let i = 0; i < 3; i++) {
      const r = 32 + rand() * 26;
      circles.push([ox + 190 + rand() * 140, oy + 210 - r - 45 - rand() * 20, r]);
    }
    g.save();
    g.beginPath();
    g.rect(ox, oy, 512, 218);
    g.clip();
    g.filter = 'blur(5px)'; // soft, painted edges
    g.fillStyle = 'rgb(30,30,30)';
    circles.forEach(([x, y, r]) => {
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
    });
    g.globalCompositeOperation = 'source-atop';
    g.fillStyle = 'rgb(255,255,255)';
    circles.forEach(([x, y, r]) => {
      g.beginPath();
      g.arc(x - r * 0.08, y - r * 0.3, r * 0.86, 0, Math.PI * 2);
      g.fill();
    });
    g.restore();
  }
  const t = tex(c, false);
  t.anisotropy = 1;
  return (cache.clouds = t);
}

/** Vertical light shaft for god rays. */
export function rayTexture() {
  if (cache.ray) return cache.ray;
  const [c, g] = makeCanvas(64, 256);
  const h = g.createLinearGradient(0, 0, 64, 0);
  h.addColorStop(0, 'rgba(255,255,255,0)');
  h.addColorStop(0.5, 'rgba(255,255,255,1)');
  h.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = h;
  g.fillRect(0, 0, 64, 256);
  g.globalCompositeOperation = 'destination-in';
  const v = g.createLinearGradient(0, 0, 0, 256);
  v.addColorStop(0, 'rgba(0,0,0,1)');
  v.addColorStop(0.6, 'rgba(0,0,0,0.5)');
  v.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = v;
  g.fillRect(0, 0, 64, 256);
  return (cache.ray = tex(c));
}

/** Toy alphabet block face. */
export function letterTexture(letter, bg) {
  const key = `letter-${letter}-${bg}`;
  if (cache[key]) return cache[key];
  const [c, g] = makeCanvas(128, 128);
  g.fillStyle = bg;
  g.fillRect(0, 0, 128, 128);
  g.strokeStyle = 'rgba(255,255,255,0.85)';
  g.lineWidth = 6;
  g.strokeRect(12, 12, 104, 104);
  g.font = '700 78px "Manrope", sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineWidth = 8;
  g.strokeStyle = 'rgba(40,20,30,0.55)';
  g.strokeText(letter, 64, 68);
  g.fillStyle = '#fff';
  g.fillText(letter, 64, 68);
  return (cache[key] = tex(c));
}

/** A glowing screen full of code. */
export function codeTexture(seed) {
  const key = `code-${seed}`;
  if (cache[key]) return cache[key];
  const [c, g] = makeCanvas(512, 320);
  const r = rng(seed);
  g.fillStyle = '#0a0f22';
  g.fillRect(0, 0, 512, 320);
  g.fillStyle = '#141c3a';
  g.fillRect(0, 0, 512, 26);
  ['#ff5f57', '#febc2e', '#28c840'].forEach((col, i) => {
    g.fillStyle = col;
    g.beginPath();
    g.arc(16 + i * 18, 13, 5, 0, Math.PI * 2);
    g.fill();
  });
  const cols = ['#7aa2ff', '#c792ea', '#89ddff', '#c3e88d', '#ffcb6b', '#f78c6c', '#a6accd'];
  for (let line = 0; line < 15; line++) {
    let x = 18 + Math.floor(r() * 4) * 22;
    const y = 44 + line * 18;
    const words = 1 + Math.floor(r() * 5);
    for (let w = 0; w < words; w++) {
      const len = 18 + r() * 70;
      g.fillStyle = cols[Math.floor(r() * cols.length)];
      g.globalAlpha = 0.9;
      g.fillRect(x, y, len, 8);
      x += len + 10;
    }
  }
  g.globalAlpha = 1;
  return (cache[key] = tex(c));
}

/** Night building facade. */
export function windowsTexture() {
  if (cache.windows) return cache.windows;
  const [c, g] = makeCanvas(64, 256);
  const r = rng(99);
  g.fillStyle = '#070b18';
  g.fillRect(0, 0, 64, 256);
  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 6; x++) {
      const v = r();
      g.fillStyle = v > 0.78 ? '#ffd27a' : v > 0.7 ? '#9fd8ff' : '#111a30';
      g.fillRect(4 + x * 10, 4 + y * 8, 6, 5);
    }
  }
  const t = tex(c);
  t.magFilter = THREE.NearestFilter;
  return (cache.windows = t);
}

/** The lit window of the "quiet year" room, with a silhouette at a desk. */
export function roomWindowTexture() {
  if (cache.roomWindow) return cache.roomWindow;
  const [c, g] = makeCanvas(256, 200);
  const grd = g.createLinearGradient(0, 0, 0, 200);
  grd.addColorStop(0, '#ffd998');
  grd.addColorStop(1, '#ff9f5a');
  g.fillStyle = grd;
  g.fillRect(0, 0, 256, 200);
  // screen glow
  const sg = g.createRadialGradient(150, 130, 0, 150, 130, 70);
  sg.addColorStop(0, 'rgba(160,210,255,0.9)');
  sg.addColorStop(1, 'rgba(160,210,255,0)');
  g.fillStyle = sg;
  g.fillRect(0, 0, 256, 200);
  // silhouette: head, shoulders, desk, laptop
  g.fillStyle = '#2a1424';
  g.beginPath();
  g.arc(92, 96, 22, 0, Math.PI * 2);
  g.fill();
  g.beginPath();
  g.moveTo(48, 200);
  g.quadraticCurveTo(50, 126, 92, 122);
  g.quadraticCurveTo(134, 126, 138, 200);
  g.fill();
  g.fillRect(0, 160, 256, 40);
  g.fillRect(140, 118, 52, 42);
  // window cross bars
  g.fillStyle = '#3a2238';
  g.fillRect(124, 0, 8, 200);
  g.fillRect(0, 96, 256, 6);
  return (cache.roomWindow = tex(c));
}

// ------------------------------------------------------------- memory cards
/** Paper and film grain, painted once and reused by every print (it used to cost ~4000 draws per print). */
const grains = {};
function grainLayer(kind, W, H) {
  const key = `${kind}${W}x${H}`;
  if (grains[key]) return grains[key];
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');
  const r = rng(kind === 'paper' ? 11 : 23);
  if (kind === 'paper') {
    for (let i = 0; i < 1400; i++) {
      g.fillStyle = `rgba(110,90,60,${r() * 0.05})`;
      g.fillRect(r() * W, r() * H, 1.5, 1.5);
    }
  } else {
    for (let i = 0; i < 2600; i++) {
      g.fillStyle = r() > 0.5 ? `rgba(255,255,255,${r() * 0.07})` : `rgba(0,0,0,${r() * 0.07})`;
      g.fillRect(r() * W, r() * H, 1.2, 1.2);
    }
  }
  grains[key] = c;
  return c;
}

export function drawMemoryCard(canvas, mem, palette, img, scale = 1) {
  const W = 512;
  const H = 640;
  // the layout is in 512×640 units; `scale` paints it sharper (photo and text)
  if (canvas.width !== Math.round(W * scale)) canvas.width = Math.round(W * scale);
  if (canvas.height !== Math.round(H * scale)) canvas.height = Math.round(H * scale);
  const g = canvas.getContext('2d');
  g.setTransform(scale, 0, 0, scale, 0, 0);
  g.imageSmoothingQuality = 'high';
  g.fillStyle = '#ece4d3';
  g.fillRect(0, 0, W, H);
  const r = rng(hashString(mem.id));
  g.drawImage(grainLayer('paper', W, H), 0, 0);
  const px = 30;
  const py = 30;
  const pw = W - 60;
  const ph = W - 60;
  if (img) {
    const s = Math.max(pw / img.width, ph / img.height);
    const w = img.width * s;
    const h = img.height * s;
    g.save();
    g.beginPath();
    g.rect(px, py, pw, ph);
    g.clip();
    g.drawImage(img, px + (pw - w) / 2, py + (ph - h) / 2, w, h);
    g.restore();
  } else {
    drawPlaceholder(g, px, py, pw, ph, mem, palette, r);
  }
  g.strokeStyle = 'rgba(0,0,0,0.18)';
  g.lineWidth = 2;
  g.strokeRect(px, py, pw, ph);
  // several photos in this frame: a small paper tag in the corner
  const count = mem.images ? mem.images.length : 0;
  if (count > 1) {
    const label = `1 / ${count}`;
    g.font = '600 20px "JetBrains Mono", monospace';
    const tw = g.measureText(label).width + 26;
    g.fillStyle = 'rgba(30, 22, 16, 0.72)';
    g.beginPath();
    g.roundRect ? g.roundRect(px + pw - tw - 14, py + 14, tw, 36, 18) : g.rect(px + pw - tw - 14, py + 14, tw, 36);
    g.fill();
    g.fillStyle = '#f7f1e5';
    g.textAlign = 'center';
    g.fillText(label, px + pw - tw / 2 - 14, py + 39);
  }

  g.textAlign = 'center';
  g.fillStyle = '#3b3027';
  g.font = '500 44px "Caveat", cursive';
  g.fillText(mem.title || mem.month || '', W / 2, py + ph + 64);
  g.font = '500 19px "JetBrains Mono", monospace';
  g.fillStyle = 'rgba(43,38,32,0.55)';
  const when = mem.month ? `${mem.month.toUpperCase()} · ${mem.year}` : `CHAPTER ${mem.chapter} · ${mem.year}`;
  g.fillText(mem.place ? `${mem.place.toUpperCase()} · ${when}` : when, W / 2, py + ph + 102);
}

function drawPlaceholder(g, x, y, w, h, mem, [c1, c2], r) {
  // muted, film-like colour: desaturate each palette colour and soften it
  const mute = (hex, k = 0.55) => {
    const c = parseInt(hex.slice(1), 16);
    const R = c >> 16, G = (c >> 8) & 255, B = c & 255;
    const L = 0.3 * R + 0.59 * G + 0.11 * B;
    const m = (v) => Math.round((v + (L - v) * k) * 0.92 + 14);
    return `rgb(${m(R)},${m(G)},${m(B)})`;
  };
  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();
  const grd = g.createLinearGradient(x, y, x, y + h);
  grd.addColorStop(0, mute(c1));
  grd.addColorStop(1, mute(c2));
  g.fillStyle = grd;
  g.fillRect(x, y, w, h);
  // a soft light leak, like old film
  const leak = g.createRadialGradient(x + w * 0.82, y + h * 0.12, 0, x + w * 0.82, y + h * 0.12, w * 0.75);
  leak.addColorStop(0, 'rgba(255,226,196,0.38)');
  leak.addColorStop(1, 'rgba(255,226,196,0)');
  g.fillStyle = leak;
  g.fillRect(x, y, w, h);
  // grain
  g.drawImage(grainLayer('film', w, h), x, y);
  // vignette
  const v = g.createRadialGradient(x + w / 2, y + h / 2, w * 0.25, x + w / 2, y + h / 2, w * 0.75);
  v.addColorStop(0, 'rgba(0,0,0,0)');
  v.addColorStop(1, 'rgba(20,12,8,0.32)');
  g.fillStyle = v;
  g.fillRect(x, y, w, h);
  g.restore();
  g.textAlign = 'center';
  g.fillStyle = 'rgba(255,250,242,0.88)';
  g.font = 'italic 400 64px "Cormorant Garamond", serif';
  g.fillText(mem.month || String(mem.year), x + w / 2, y + h / 2 + 14);
  g.fillStyle = 'rgba(255,250,242,0.5)';
  g.fillRect(x + w / 2 - 22, y + h / 2 + 38, 44, 1);
  g.font = '500 11px "JetBrains Mono", monospace';
  g.fillStyle = 'rgba(255,250,242,0.62)';
  const label = mem.future ? 'STILL BEING WRITTEN' : mem.month ? String(mem.year) : mem.empty ? 'A SPACE FOR ANOTHER MEMORY' : 'A PHOTOGRAPH FROM THIS YEAR';
  g.fillText(label.split('').join(' '), x + w / 2, y + h / 2 + 64);
}

// ------------------------------------------------------------- organic tree textures
/** Stylized tree bark texture with vertical striations, ridges, and organic wood knots. */
export function barkTexture() {
  if (cache.bark) return cache.bark;
  const [c, g] = makeCanvas(256, 512);
  const r = rng(42);

  // Base rich wood tone
  g.fillStyle = '#6e4933';
  g.fillRect(0, 0, 256, 512);

  // Vertical fibrous grain bands
  const grainTones = ['#4a2e1d', '#5c3a26', '#3b2214', '#7d5238', '#543422', '#85593e'];
  for (let i = 0; i < 40; i++) {
    const x = r() * 256;
    const w = 4 + r() * 14;
    g.fillStyle = grainTones[Math.floor(r() * grainTones.length)];
    g.globalAlpha = 0.35 + r() * 0.45;
    g.fillRect(x, 0, w, 512);
  }

  // Vertical wavy bark furrow lines
  g.globalAlpha = 0.55;
  for (let i = 0; i < 35; i++) {
    const x0 = (i / 35) * 256 + (r() - 0.5) * 12;
    g.strokeStyle = r() > 0.4 ? '#2d180d' : '#8c5f43';
    g.lineWidth = 1.2 + r() * 2.2;
    g.beginPath();
    let cx = x0;
    g.moveTo(cx, 0);
    for (let y = 0; y < 512; y += 32) {
      cx += (r() - 0.5) * 6;
      g.lineTo(cx, y + 32);
    }
    g.stroke();
  }

  // Organic wood knots / eyes
  g.globalAlpha = 0.75;
  for (let k = 0; k < 4; k++) {
    const kx = 35 + r() * 186;
    const ky = 70 + k * 110 + (r() - 0.5) * 40;
    const kw = 10 + r() * 8;
    const kh = 18 + r() * 12;

    // Dark knot center
    g.fillStyle = '#1e0f08';
    g.beginPath();
    g.ellipse(kx, ky, kw * 0.5, kh * 0.5, 0, 0, Math.PI * 2);
    g.fill();

    // Concentric knot rings
    g.strokeStyle = '#432617';
    g.lineWidth = 1.5;
    g.beginPath();
    g.ellipse(kx, ky, kw * 0.9, kh * 0.9, 0, 0, Math.PI * 2);
    g.stroke();
    g.strokeStyle = '#784d33';
    g.beginPath();
    g.ellipse(kx, ky, kw * 1.3, kh * 1.3, 0, 0, Math.PI * 2);
    g.stroke();
  }

  g.globalAlpha = 1.0;
  const t = tex(c);
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1, 2);
  return (cache.bark = t);
}

/** Stylized Ghibli-style leaf clusters with dappled foliage, leaf silhouettes, and sunlit leaf edges. */
export function foliageTexture() {
  if (cache.foliage) return cache.foliage;
  const [c, g] = makeCanvas(512, 512);
  const r = rng(77);

  // Neutral lush foliage base
  g.fillStyle = '#8fad72';
  g.fillRect(0, 0, 512, 512);

  // Ambient under-canopy depth / shadow clumps
  g.fillStyle = '#496b34';
  for (let i = 0; i < 45; i++) {
    const x = r() * 512;
    const y = r() * 512;
    const rad = 25 + r() * 45;
    g.globalAlpha = 0.35 + r() * 0.3;
    g.beginPath();
    g.arc(x, y, rad, 0, Math.PI * 2);
    g.fill();
  }

  // Layered leaf clusters: individual leaf blade shapes
  const leafColors = ['#a4cc82', '#6b9c4c', '#558238', '#c5e89a', '#3f6327', '#b5dc8c'];
  for (let i = 0; i < 420; i++) {
    const x = r() * 512;
    const y = r() * 512;
    const ang = r() * Math.PI * 2;
    const len = 9 + r() * 14;
    const wid = 5 + r() * 7;
    g.fillStyle = leafColors[Math.floor(r() * leafColors.length)];
    g.globalAlpha = 0.5 + r() * 0.45;

    g.save();
    g.translate(x, y);
    g.rotate(ang);
    g.beginPath();
    g.moveTo(0, -len * 0.5);
    g.quadraticCurveTo(wid * 0.5, 0, 0, len * 0.5);
    g.quadraticCurveTo(-wid * 0.5, 0, 0, -len * 0.5);
    g.fill();
    g.restore();
  }

  // Crisp sun-dappled rim highlights on leaf tips
  g.fillStyle = '#e8ffc8';
  g.globalAlpha = 0.6;
  for (let i = 0; i < 180; i++) {
    const x = r() * 512;
    const y = r() * 512;
    const s = 2 + r() * 4;
    g.beginPath();
    g.arc(x, y, s, 0, Math.PI * 2);
    g.fill();
  }

  g.globalAlpha = 1.0;
  const t = tex(c);
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(2, 2);
  return (cache.foliage = t);
}

/** Stylized cherry blossom sakura petal clusters with individual 5-lobed florets and soft petal layering. */
export function blossomTexture() {
  if (cache.blossom) return cache.blossom;
  const [c, g] = makeCanvas(512, 512);
  const r = rng(108);

  // Soft sakura petal base
  g.fillStyle = '#f7b0c8';
  g.fillRect(0, 0, 512, 512);

  // Soft depth clouds of deeper rose
  g.fillStyle = '#df668f';
  for (let i = 0; i < 40; i++) {
    const x = r() * 512;
    const y = r() * 512;
    const rad = 24 + r() * 45;
    g.globalAlpha = 0.35 + r() * 0.3;
    g.beginPath();
    g.arc(x, y, rad, 0, Math.PI * 2);
    g.fill();
  }

  // 5-petaled sakura flower clusters and falling petals
  const petalTones = ['#ffffff', '#ffe4ee', '#fca8c4', '#f580a6', '#ffc5d8', '#e95f8c'];
  for (let i = 0; i < 280; i++) {
    const cx = r() * 512;
    const cy = r() * 512;
    const baseRot = r() * Math.PI * 2;
    const flowerRad = 7 + r() * 11;

    g.save();
    g.translate(cx, cy);
    g.rotate(baseRot);

    // 5 petals per floret
    for (let p = 0; p < 5; p++) {
      const pAng = (p / 5) * Math.PI * 2;
      const px = Math.cos(pAng) * flowerRad * 0.6;
      const py = Math.sin(pAng) * flowerRad * 0.6;
      g.fillStyle = petalTones[Math.floor(r() * petalTones.length)];
      g.globalAlpha = 0.65 + r() * 0.35;
      g.beginPath();
      g.arc(px, py, flowerRad * 0.45, 0, Math.PI * 2);
      g.fill();
    }

    // Warm deep floral stamen center
    g.fillStyle = '#b82f63';
    g.globalAlpha = 0.8;
    g.beginPath();
    g.arc(0, 0, flowerRad * 0.22, 0, Math.PI * 2);
    g.fill();

    g.restore();
  }

  // Glowing white petal highlights
  g.fillStyle = '#ffffff';
  g.globalAlpha = 0.7;
  for (let i = 0; i < 150; i++) {
    const x = r() * 512;
    const y = r() * 512;
    const s = 2 + r() * 3.5;
    g.beginPath();
    g.arc(x, y, s, 0, Math.PI * 2);
    g.fill();
  }

  g.globalAlpha = 1.0;
  const t = tex(c);
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(2, 2);
  return (cache.blossom = t);
}

/** Stylized autumn foliage with rich golden amber, russet, and scarlet leaf clusters. */
export function autumnTexture() {
  if (cache.autumn) return cache.autumn;
  const [c, g] = makeCanvas(512, 512);
  const r = rng(204);

  g.fillStyle = '#d97d2e';
  g.fillRect(0, 0, 512, 512);

  // Deep burnt umber under-leaf shadows
  g.fillStyle = '#6e2b14';
  for (let i = 0; i < 45; i++) {
    const x = r() * 512;
    const y = r() * 512;
    const rad = 25 + r() * 45;
    g.globalAlpha = 0.35 + r() * 0.3;
    g.beginPath();
    g.arc(x, y, rad, 0, Math.PI * 2);
    g.fill();
  }

  // Golden, amber, scarlet, and ochre leaf silhouettes
  const autumnTones = ['#e8a838', '#d45422', '#f2c84b', '#b83218', '#e68728', '#c9461e'];
  for (let i = 0; i < 380; i++) {
    const x = r() * 512;
    const y = r() * 512;
    const ang = r() * Math.PI * 2;
    const len = 9 + r() * 13;
    const wid = 5 + r() * 7;
    g.fillStyle = autumnTones[Math.floor(r() * autumnTones.length)];
    g.globalAlpha = 0.55 + r() * 0.45;

    g.save();
    g.translate(x, y);
    g.rotate(ang);
    g.beginPath();
    g.moveTo(0, -len * 0.5);
    g.quadraticCurveTo(wid * 0.5, 0, 0, len * 0.5);
    g.quadraticCurveTo(-wid * 0.5, 0, 0, -len * 0.5);
    g.fill();
    g.restore();
  }

  // Sunlit golden leaf tip specks
  g.fillStyle = '#ffec85';
  g.globalAlpha = 0.65;
  for (let i = 0; i < 160; i++) {
    const x = r() * 512;
    const y = r() * 512;
    const s = 2 + r() * 3.5;
    g.beginPath();
    g.arc(x, y, s, 0, Math.PI * 2);
    g.fill();
  }

  g.globalAlpha = 1.0;
  const t = tex(c);
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(2, 2);
  return (cache.autumn = t);
}
