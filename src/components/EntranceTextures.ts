import * as THREE from 'three';

export interface PbrTextureSet {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function configureTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  repeatX: number,
  repeatY: number,
  anisotropy = 4,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

function seededNoise(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/**
 * Midnight Slate & Dark Basalt Architectural Plaza Pavers
 */
export function createPlazaStoneTextures(repeat = 9): PbrTextureSet {
  const size = 512;
  const rand = seededNoise(4021);

  const [colorC, colorCtx] = makeCanvas(size);
  const [roughC, roughCtx] = makeCanvas(size);
  const [bumpC, bumpCtx] = makeCanvas(size);

  colorCtx.fillStyle = '#12152e';
  colorCtx.fillRect(0, 0, size, size);
  roughCtx.fillStyle = '#5e5e5e';
  roughCtx.fillRect(0, 0, size, size);
  bumpCtx.fillStyle = '#909090';
  bumpCtx.fillRect(0, 0, size, size);

  const rows = 4;
  const cols = 4;
  const rowH = size / rows;
  const colW = size / cols;

  for (let r = 0; r < rows; r++) {
    const rowOffset = (r % 2) * (colW * 0.5);
    for (let c = -1; c <= cols; c++) {
      const x = c * colW + rowOffset;
      const y = r * rowH;
      const toneShift = Math.floor((rand() - 0.5) * 12);
      const baseR = 20 + toneShift;
      const baseG = 23 + toneShift;
      const baseB = 50 + Math.floor(toneShift * 1.1);

      colorCtx.fillStyle = `rgb(${baseR},${baseG},${baseB})`;
      colorCtx.fillRect(x + 2, y + 2, colW - 4, rowH - 4);

      const slabRough = 75 + Math.floor(rand() * 45);
      roughCtx.fillStyle = `rgb(${slabRough},${slabRough},${slabRough})`;
      roughCtx.fillRect(x + 2, y + 2, colW - 4, rowH - 4);

      const slabBump = 140 + Math.floor(rand() * 32);
      bumpCtx.fillStyle = `rgb(${slabBump},${slabBump},${slabBump})`;
      bumpCtx.fillRect(x + 2, y + 2, colW - 4, rowH - 4);

      colorCtx.strokeStyle = '#090b1d';
      colorCtx.lineWidth = 3;
      colorCtx.strokeRect(x, y, colW, rowH);

      roughCtx.strokeStyle = '#c8c8c8';
      roughCtx.lineWidth = 3;
      roughCtx.strokeRect(x, y, colW, rowH);

      bumpCtx.strokeStyle = '#383838';
      bumpCtx.lineWidth = 3;
      bumpCtx.strokeRect(x, y, colW, rowH);
    }
  }

  for (let i = 0; i < 3600; i++) {
    const gx = rand() * size;
    const gy = rand() * size;
    const bright = rand() > 0.5;
    colorCtx.fillStyle = bright ? 'rgba(245, 192, 74, 0.05)' : 'rgba(6, 7, 20, 0.14)';
    colorCtx.fillRect(gx, gy, 3, 1.5);
    bumpCtx.fillStyle = bright ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.08)';
    bumpCtx.fillRect(gx, gy, 3, 1.5);
  }

  const map = configureTexture(colorC, true, repeat, repeat);
  const roughnessMap = configureTexture(roughC, false, repeat, repeat);
  const bumpMap = configureTexture(bumpC, false, repeat, repeat);

  return {
    map,
    roughnessMap,
    bumpMap,
    dispose: () => {
      map.dispose();
      roughnessMap.dispose();
      bumpMap.dispose();
    },
  };
}

/**
 * Midnight Obsidian & Gold-Veined Architectural Marble
 */
export function createMarbleTextures(
  baseHex = '#111827',
  veinRgba = 'rgba(245, 192, 74, 0.24)',
  repeatX = 2,
  repeatY = 2,
): PbrTextureSet {
  const size = 512;
  const rand = seededNoise(8812);

  const [colorC, colorCtx] = makeCanvas(size);
  const [roughC, roughCtx] = makeCanvas(size);
  const [bumpC, bumpCtx] = makeCanvas(size);

  colorCtx.fillStyle = baseHex;
  colorCtx.fillRect(0, 0, size, size);
  roughCtx.fillStyle = '#383838';
  roughCtx.fillRect(0, 0, size, size);
  bumpCtx.fillStyle = '#8e8e8e';
  bumpCtx.fillRect(0, 0, size, size);

  for (let i = 0; i < 16; i++) {
    const cx = rand() * size;
    const cy = rand() * size;
    const r = 65 + rand() * 115;
    const g = colorCtx.createRadialGradient(cx, cy, 4, cx, cy, r);
    g.addColorStop(0, rand() > 0.5 ? 'rgba(245, 192, 74, 0.12)' : 'rgba(245,192,74,0.08)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    colorCtx.fillStyle = g;
    colorCtx.fillRect(0, 0, size, size);
  }

  for (let v = 0; v < 14; v++) {
    let x = rand() * size;
    let y = rand() * size;
    colorCtx.beginPath();
    colorCtx.moveTo(x, y);
    roughCtx.beginPath();
    roughCtx.moveTo(x, y);
    bumpCtx.beginPath();
    bumpCtx.moveTo(x, y);

    const steps = 16;
    const angleBase = rand() * Math.PI * 2;
    for (let s = 0; s < steps; s++) {
      const a = angleBase + (rand() - 0.5) * 1.1;
      x += Math.cos(a) * 28;
      y += Math.sin(a) * 28;
      colorCtx.lineTo(x, y);
      roughCtx.lineTo(x, y);
      bumpCtx.lineTo(x, y);
    }

    const w = 0.8 + rand() * 2.0;
    colorCtx.strokeStyle = veinRgba;
    colorCtx.lineWidth = w;
    colorCtx.stroke();

    roughCtx.strokeStyle = 'rgba(95,95,95,0.45)';
    roughCtx.lineWidth = w;
    roughCtx.stroke();

    bumpCtx.strokeStyle = 'rgba(120,120,120,0.35)';
    bumpCtx.lineWidth = w;
    bumpCtx.stroke();
  }

  const map = configureTexture(colorC, true, repeatX, repeatY);
  const roughnessMap = configureTexture(roughC, false, repeatX, repeatY);
  const bumpMap = configureTexture(bumpC, false, repeatX, repeatY);

  return {
    map,
    roughnessMap,
    bumpMap,
    dispose: () => {
      map.dispose();
      roughnessMap.dispose();
      bumpMap.dispose();
    },
  };
}

/**
 * Woven Royal Crimson & Gold-Trimmed Gala Carpet Runner
 */
export function createCarpetTextures(repeatY = 3): PbrTextureSet {
  const size = 256;
  const rand = seededNoise(992);

  const [colorC, colorCtx] = makeCanvas(size);
  const [roughC, roughCtx] = makeCanvas(size);
  const [bumpC, bumpCtx] = makeCanvas(size);

  colorCtx.fillStyle = '#5b1328';
  colorCtx.fillRect(0, 0, size, size);

  colorCtx.fillStyle = '#f5c04a';
  colorCtx.fillRect(8, 0, 6, size);
  colorCtx.fillRect(18, 0, 2, size);
  colorCtx.fillRect(size - 14, 0, 6, size);
  colorCtx.fillRect(size - 20, 0, 2, size);

  roughCtx.fillStyle = '#dadada';
  roughCtx.fillRect(0, 0, size, size);
  bumpCtx.fillStyle = '#888888';
  bumpCtx.fillRect(0, 0, size, size);

  for (let i = 0; i < 3600; i++) {
    const x = rand() * size;
    const y = rand() * size;
    colorCtx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.08)' : 'rgba(20,4,12,0.22)';
    colorCtx.fillRect(x, y, 2, 1);
    bumpCtx.fillStyle = rand() > 0.5 ? 'rgba(220,220,220,0.2)' : 'rgba(65,65,65,0.2)';
    bumpCtx.fillRect(x, y, 2, 1);
  }

  const map = configureTexture(colorC, true, 1, repeatY);
  const roughnessMap = configureTexture(roughC, false, 1, repeatY);
  const bumpMap = configureTexture(bumpC, false, 1, repeatY);

  return {
    map,
    roughnessMap,
    bumpMap,
    dispose: () => {
      map.dispose();
      roughnessMap.dispose();
      bumpMap.dispose();
    },
  };
}

/**
 * Illuminated Evening Glass Curtain-Wall Texture with Warm Gold Atrium Reflections
 */
export function createCurtainWallTexture(): THREE.CanvasTexture {
  const w = 256;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#0c1029');
  bg.addColorStop(0.42, '#171d45');
  bg.addColorStop(0.8, '#20183a');
  bg.addColorStop(1, '#090b1d');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  const glow = ctx.createRadialGradient(w * 0.5, h * 0.34, 14, w * 0.5, h * 0.4, 180);
  glow.addColorStop(0, 'rgba(245, 192, 74, 0.58)');
  glow.addColorStop(0.55, 'rgba(245, 192, 74, 0.25)');
  glow.addColorStop(1, 'rgba(10, 11, 30, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = 'rgba(245, 192, 74, 0.42)';
  ctx.fillRect(0, h * 0.48, w, 4);

  const refl = ctx.createLinearGradient(0, 0, w, h);
  refl.addColorStop(0, 'rgba(255, 255, 255, 0.16)');
  refl.addColorStop(0.5, 'rgba(255, 255, 255, 0.02)');
  refl.addColorStop(1, 'rgba(245, 192, 74, 0.08)');
  ctx.fillStyle = refl;
  ctx.fillRect(0, 0, w, h);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Illuminated Gold & White Marquee Fascia Sign Texture
 */
export function createMarqueeSignTexture(): THREE.CanvasTexture {
  const w = 1024;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, w, h);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 108px "Playfair Display", Georgia, serif';
  ctx.fillStyle = '#f5c04a';
  ctx.fillText('V E N U Z A', w / 2, h / 2 - 12);

  ctx.font = '600 22px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillStyle = '#c5cae3';
  ctx.fillText('PREMIER EVENT & CONFERENCE CENTRE', w / 2, h / 2 + 64);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Distant Midnight City Skyline Silhouette Texture
 */
export function createCitySkylineTexture(): THREE.CanvasTexture {
  const w = 1024;
  const h = 256;
  const rand = seededNoise(5150);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, w, h);

  let x = 0;
  while (x < w) {
    const bw = 30 + Math.floor(rand() * 52);
    const bh = 60 + Math.floor(rand() * 160);
    const by = h - bh;

    ctx.fillStyle = 'rgba(18, 22, 54, 0.86)';
    ctx.fillRect(x, by, bw - 3, bh);

    ctx.fillStyle = rand() > 0.45 ? 'rgba(245, 192, 74, 0.25)' : 'rgba(245, 192, 74, 0.22)';
    ctx.fillRect(x + 4, by + 6, 4, bh - 12);
    x += bw;
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.repeat.set(2, 1);
  tex.needsUpdate = true;
  return tex;
}

export function createRadialGlowTexture(innerRgba: string, outerRgba: string): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const g = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  g.addColorStop(0, innerRgba);
  g.addColorStop(1, outerRgba);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}
