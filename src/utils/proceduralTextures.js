import * as THREE from 'three';

let cachedCondensationMaps = null;

/**
 * Generates seamless procedural condensation maps ("fresh out of the fridge"):
 * - roughnessMap: frosted mist + glossy micro-droplets + subtle vertical drip trails
 * - normalMap: Sobel tangent-space normal map from droplet heightfield for crisp specular catchlights
 */
export function getCondensationMaps() {
  if (cachedCondensationMaps) return cachedCondensationMaps;

  const size = 512;

  // Deterministic PRNG for consistent crisp look across reloads
  let seed = 133742;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  // 1. Heightfield buffer (0..1)
  const heightBuf = new Float32Array(size * size);

  // Subtle base cold-mist grain
  for (let i = 0; i < heightBuf.length; i++) {
    heightBuf[i] = rand() * 0.035;
  }

  const stampDroplet = (cx, cy, rx, ry, strength) => {
    const xMin = Math.floor(cx - rx - 1);
    const xMax = Math.ceil(cx + rx + 1);
    const yMin = Math.floor(cy - ry - 1);
    const yMax = Math.ceil(cy + ry + 1);
    for (let y = yMin; y <= yMax; y++) {
      const wy = ((y % size) + size) % size;
      const dy = (y - cy) / ry;
      for (let x = xMin; x <= xMax; x++) {
        const dx = (x - cx) / rx;
        const d2 = dx * dx + dy * dy;
        if (d2 < 1.0) {
          const wx = ((x % size) + size) % size;
          // Spherical dome profile
          const h = Math.sqrt(1.0 - d2) * strength;
          const idx = wy * size + wx;
          if (h > heightBuf[idx]) heightBuf[idx] = h;
        }
      }
    }
  };

  // Micro condensation beads (dense fine mist)
  for (let i = 0; i < 2400; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 0.9 + rand() * 2.1;
    stampDroplet(x, y, r, r * (1.0 + rand() * 0.25), 0.35 + rand() * 0.3);
  }

  // Medium water beads
  for (let i = 0; i < 420; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const rx = 2.6 + rand() * 3.8;
    const ry = rx * (1.15 + rand() * 0.45);
    stampDroplet(x, y, rx, ry, 0.72 + rand() * 0.28);
  }

  // Gravity drip trails (a few elongated rivulets)
  for (let i = 0; i < 18; i++) {
    let x = rand() * size;
    let y = rand() * size;
    const steps = 16 + Math.floor(rand() * 28);
    const baseR = 2.0 + rand() * 2.4;
    for (let s = 0; s < steps; s++) {
      const progress = s / steps;
      const r = baseR * (0.45 + 0.75 * progress);
      stampDroplet(x, y, r, r * 1.4, 0.55 + 0.4 * progress);
      x += (rand() - 0.5) * 2.2;
      y += r * 1.15;
    }
  }

  // 2. Build Roughness Canvas (frosted glass ~0.34, glossy droplets ~0.04)
  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d');
  const rImg = rCtx.createImageData(size, size);

  // 3. Build Normal Canvas (tangent-space Sobel from heightfield)
  const normCanvas = document.createElement('canvas');
  normCanvas.width = size;
  normCanvas.height = size;
  const nCtx = normCanvas.getContext('2d');
  const nImg = nCtx.createImageData(size, size);

  const normalStrength = 4.2;

  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;

      const idx = y * size + x;
      const h = heightBuf[idx];

      // Roughness: high on mist, very low (shiny) on water droplets
      const dropletMask = Math.min(1, Math.max(0, (h - 0.08) * 3.5));
      const roughVal = Math.round((0.36 * (1 - dropletMask) + 0.04 * dropletMask) * 255);
      const p = idx * 4;
      rImg.data[p] = roughVal;
      rImg.data[p + 1] = roughVal;
      rImg.data[p + 2] = roughVal;
      rImg.data[p + 3] = 255;

      // Sobel gradients for normal map
      const tl = heightBuf[ym * size + xm];
      const t = heightBuf[ym * size + x];
      const tr = heightBuf[ym * size + xp];
      const l = heightBuf[y * size + xm];
      const r = heightBuf[y * size + xp];
      const bl = heightBuf[yp * size + xm];
      const b = heightBuf[yp * size + x];
      const br = heightBuf[yp * size + xp];

      const dX = (tr + 2 * r + br - (tl + 2 * l + bl)) * normalStrength;
      const dY = (bl + 2 * b + br - (tl + 2 * t + tr)) * normalStrength;
      const dZ = 1.0;
      const len = Math.sqrt(dX * dX + dY * dY + dZ * dZ);

      nImg.data[p] = Math.round(((-dX / len) * 0.5 + 0.5) * 255);
      nImg.data[p + 1] = Math.round(((-dY / len) * 0.5 + 0.5) * 255);
      nImg.data[p + 2] = Math.round(((dZ / len) * 0.5 + 0.5) * 255);
      nImg.data[p + 3] = 255;
    }
  }

  rCtx.putImageData(rImg, 0, 0);
  nCtx.putImageData(nImg, 0, 0);

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(2.5, 3.2);
  roughnessMap.needsUpdate = true;

  const normalMap = new THREE.CanvasTexture(normCanvas);
  normalMap.wrapS = THREE.RepeatWrapping;
  normalMap.wrapT = THREE.RepeatWrapping;
  normalMap.repeat.set(2.5, 3.2);
  normalMap.needsUpdate = true;

  cachedCondensationMaps = { roughnessMap, normalMap };
  return cachedCondensationMaps;
}

/**
 * Dynamically generates foil/emboss metalnessMap, roughnessMap, and bumpMap
 * from a label's luminance so bright/gold typography & logos catch metallic sheen.
 */
export function createLabelFoilMaps(image) {
  const w = 512;
  const h = 384;

  const srcCanvas = document.createElement('canvas');
  srcCanvas.width = w;
  srcCanvas.height = h;
  const sCtx = srcCanvas.getContext('2d');
  sCtx.drawImage(image, 0, 0, w, h);
  const srcData = sCtx.getImageData(0, 0, w, h).data;

  const metalCanvas = document.createElement('canvas');
  metalCanvas.width = w;
  metalCanvas.height = h;
  const mCtx = metalCanvas.getContext('2d');
  const mImg = mCtx.createImageData(w, h);

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = w;
  roughCanvas.height = h;
  const rCtx = roughCanvas.getContext('2d');
  const rImg = rCtx.createImageData(w, h);

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = w;
  bumpCanvas.height = h;
  const bCtx = bumpCanvas.getContext('2d');
  const bImg = bCtx.createImageData(w, h);

  for (let i = 0; i < srcData.length; i += 4) {
    const r = srcData[i] / 255;
    const g = srcData[i + 1] / 255;
    const b = srcData[i + 2] / 255;

    // Perceived luminance + warmth boost for gold/yellow accents
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    const maxC = Math.max(r, g, b);
    const minC = Math.min(r, g, b);
    const sat = maxC > 0 ? (maxC - minC) / maxC : 0;

    // Foil trigger: crisp bright text/logos or vivid saturated accent ink
    const foil = Math.min(1, Math.max(0, (lum - 0.36) * 1.9 + sat * 0.28));

    // Metalness: matte paper ~0.04, foil logo/highlights ~0.72
    const metalByte = Math.round((0.04 + foil * 0.68) * 255);
    // Roughness: matte paper ~0.74, glossy foil ~0.22
    const roughByte = Math.round((0.74 - foil * 0.52) * 255);
    // Subtle emboss relief
    const bumpByte = Math.round((0.25 + foil * 0.75) * 255);

    mImg.data[i] = metalByte;
    mImg.data[i + 1] = metalByte;
    mImg.data[i + 2] = metalByte;
    mImg.data[i + 3] = 255;

    rImg.data[i] = roughByte;
    rImg.data[i + 1] = roughByte;
    rImg.data[i + 2] = roughByte;
    rImg.data[i + 3] = 255;

    bImg.data[i] = bumpByte;
    bImg.data[i + 1] = bumpByte;
    bImg.data[i + 2] = bumpByte;
    bImg.data[i + 3] = 255;
  }

  mCtx.putImageData(mImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  bCtx.putImageData(bImg, 0, 0);

  const metalnessMap = new THREE.CanvasTexture(metalCanvas);
  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  const bumpMap = new THREE.CanvasTexture(bumpCanvas);

  metalnessMap.needsUpdate = true;
  roughnessMap.needsUpdate = true;
  bumpMap.needsUpdate = true;

  return { metalnessMap, roughnessMap, bumpMap };
}
