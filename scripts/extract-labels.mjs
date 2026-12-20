import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const ROOT = path.resolve(process.cwd());
const MOCKUP_DIR = path.join(ROOT, 'MOCKUP');
const OUT_DIR = path.join(ROOT, 'public', 'textures', 'labels');

fs.mkdirSync(OUT_DIR, { recursive: true });

// Exact vertical label bounds and flank fill behavior per mockup
const LABEL_CONFIG = {
  'AdriaCosta.png': { yTop: 0.511, yBot: 0.831, xInset: 0.012, flankColor: [11, 11, 12] },
  'Blanche.png': { yTop: 0.511, yBot: 0.831, xInset: 0.012, flankColor: [25, 25, 27] },
  'Bubu.png': { yTop: 0.511, yBot: 0.831, xInset: 0.012, flankColor: [25, 25, 27] },
  'Nice.png': { yTop: 0.511, yBot: 0.831, xInset: 0.012, flankColor: [25, 25, 27] },
  'Offside.png': { yTop: 0.511, yBot: 0.831, xInset: 0.012, flankColor: [25, 25, 27] },
  'Pitch.png': { yTop: 0.511, yBot: 0.831, xInset: 0.012, flankColor: [25, 25, 27] },
  'Fuorigioco.png': { yTop: 0.517, yBot: 0.837, xInset: 0.015, flankColor: null }, // color blocks: edge extend works cleanly
  'Gose-Nostre.png': { yTop: 0.516, yBot: 0.837, xInset: 0.015, flankColor: null }, // horizontal stripes: edge extend works cleanly
  'Whirpool.png': { yTop: 0.529, yBot: 0.835, xInset: 0.012, flankColor: [11, 8, 52] },
};

const OUT_W = 1024;
const OUT_H = 768;
// Texture covers 236 deg around the cylinder; front 166 deg is the faithful un-warped mockup
const TOTAL_ARC_DEG = 236;
const FRONT_ARC_DEG = 166; // +/- 83 deg

function bilinearSample(data, w, h, fx, fy) {
  const x0 = Math.max(0, Math.min(w - 1, Math.floor(fx)));
  const y0 = Math.max(0, Math.min(h - 1, Math.floor(fy)));
  const x1 = Math.min(w - 1, x0 + 1);
  const y1 = Math.min(h - 1, y0 + 1);
  const dx = fx - x0;
  const dy = fy - y0;

  const i00 = (y0 * w + x0) * 4;
  const i10 = (y0 * w + x1) * 4;
  const i01 = (y1 * w + x0) * 4;
  const i11 = (y1 * w + x1) * 4;

  const out = [0, 0, 0, 255];
  for (let c = 0; c < 3; c++) {
    const top = data[i00 + c] * (1 - dx) + data[i10 + c] * dx;
    const bot = data[i01 + c] * (1 - dx) + data[i11 + c] * dx;
    out[c] = Math.round(top * (1 - dy) + bot * dy);
  }
  return out;
}

async function processMockup(filename) {
  const inputPath = path.join(MOCKUP_DIR, filename);
  const outputPath = path.join(OUT_DIR, filename);
  const cfg = LABEL_CONFIG[filename];
  if (!cfg) return;

  const { data, info } = await sharp(inputPath)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const { width, height } = info;
  const midY = Math.floor(height * ((cfg.yTop + cfg.yBot) * 0.5));

  let left = 0;
  let right = width - 1;
  for (let x = 0; x < width; x++) {
    if (data[(midY * width + x) * 4 + 3] > 210) {
      left = x;
      break;
    }
  }
  for (let x = width - 1; x >= 0; x--) {
    if (data[(midY * width + x) * 4 + 3] > 210) {
      right = x;
      break;
    }
  }

  const rawW = right - left;
  const insetPx = Math.round(rawW * cfg.xInset);
  const cropLeft = left + insetPx;
  const cropRight = right - insetPx;
  const cropW = cropRight - cropLeft;

  const cropTop = Math.round(height * cfg.yTop);
  const cropBot = Math.round(height * cfg.yBot);
  const cropH = cropBot - cropTop;

  const outBuf = Buffer.alloc(OUT_W * OUT_H * 4);
  const halfTotalRad = ((TOTAL_ARC_DEG / 2) * Math.PI) / 180;
  const halfFrontRad = ((FRONT_ARC_DEG / 2) * Math.PI) / 180;
  const sinMax = Math.sin(halfFrontRad);

  for (let oy = 0; oy < OUT_H; oy++) {
    const v = oy / (OUT_H - 1);
    for (let ox = 0; ox < OUT_W; ox++) {
      const u = ox / (OUT_W - 1);
      const theta = (u - 0.5) * 2 * halfTotalRad;
      const absTheta = Math.abs(theta);

      const cosFactor = Math.cos(Math.min(absTheta, halfFrontRad));
      const smileOffset = (1 - cosFactor) * 0.01 * (1 - 2 * v);
      const adjV = Math.max(0, Math.min(1, v + smileOffset));
      const fy = cropTop + adjV * (cropH - 1);

      let r, g, b;

      if (absTheta <= halfFrontRad) {
        const s = Math.sin(theta) / sinMax;
        const srcU = 0.5 + 0.5 * s;
        const fx = cropLeft + srcU * (cropW - 1);
        [r, g, b] = bilinearSample(data, width, height, fx, fy);

        // If flankColor is set, softly feather the outermost 3 degrees into the solid base color
        if (cfg.flankColor && absTheta > halfFrontRad - 0.055) {
          const t = (absTheta - (halfFrontRad - 0.055)) / 0.055;
          const smooth = t * t * (3 - 2 * t);
          r = Math.round(r * (1 - smooth) + cfg.flankColor[0] * smooth);
          g = Math.round(g * (1 - smooth) + cfg.flankColor[1] * smooth);
          b = Math.round(b * (1 - smooth) + cfg.flankColor[2] * smooth);
        }
      } else if (cfg.flankColor) {
        [r, g, b] = cfg.flankColor;
      } else {
        // For full-bleed color-block / striped labels, gently sample edge color
        const srcU = theta < 0 ? 0.015 : 0.985;
        const fx = cropLeft + srcU * (cropW - 1);
        [r, g, b] = bilinearSample(data, width, height, fx, fy);
      }

      const idx = (oy * OUT_W + ox) * 4;
      outBuf[idx] = r;
      outBuf[idx + 1] = g;
      outBuf[idx + 2] = b;
      outBuf[idx + 3] = 255;
    }
  }

  await sharp(outBuf, { raw: { width: OUT_W, height: OUT_H, channels: 4 } })
    .png({ compressionLevel: 8 })
    .toFile(outputPath);

  console.log(`✓ Extracted ${filename}`);
}

const files = fs
  .readdirSync(MOCKUP_DIR)
  .filter((f) => f.endsWith('.png') && !f.startsWith('._'));

for (const file of files) {
  await processMockup(file);
}
console.log('All 9 label textures regenerated cleanly.');
