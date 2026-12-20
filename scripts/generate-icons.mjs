import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const ROOT = path.resolve(process.cwd());
const LOGO_PATH = path.join(ROOT, 'logo-blond-brothers.svg');
const PUBLIC_DIR = path.join(ROOT, 'public');

const rawSvg = fs.readFileSync(LOGO_PATH, 'utf8');

// Extract inner <defs> and <path>/<g> content from logo-blond-brothers.svg (viewBox 0 0 1206.35 1206.35)
// Note: logo artwork sits roughly inside x:[145..1060], y:[375..835], center ~(603, 605)
const innerMatch = rawSvg.match(/<defs>[\s\S]*<\/g>/);
if (!innerMatch) {
  throw new Error('Could not parse logo-blond-brothers.svg');
}
// Ensure .st2 explicitly has fill:#000 so every renderer draws the black letters on the yellow banner
const innerContent = innerMatch[0].replace(
  '.st1, .st2, .st3 {',
  '.st2 { fill: #000; }\n      .st1, .st2, .st3 {'
);

// 1. Vector favicon.svg with rounded dark luxury tile (#09090c) and zoomed logo for legibility at 16-32px
const faviconSvg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <rect width="512" height="512" rx="112" fill="#09090c"/>
  <rect x="10" y="10" width="492" height="492" rx="104" fill="none" stroke="#facc15" stroke-opacity="0.22" stroke-width="6"/>
  <svg x="24" y="24" width="464" height="464" viewBox="115 170 976 870">
    ${innerContent}
  </svg>
</svg>
`;

// 2. Full-bleed square app icon SVG (for iOS apple-touch-icon & Android/PWA 192/512 icons)
const appIconSvg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <defs>
    <radialGradient id="bgGlow" cx="50%" cy="42%" r="65%">
      <stop offset="0%" stop-color="#1c1912"/>
      <stop offset="100%" stop-color="#09090c"/>
    </radialGradient>
  </defs>
  <rect width="512" height="512" fill="url(#bgGlow)"/>
  <svg x="36" y="36" width="440" height="440" viewBox="115 170 976 870">
    ${innerContent}
  </svg>
</svg>
`;

fs.writeFileSync(path.join(PUBLIC_DIR, 'favicon.svg'), faviconSvg, 'utf8');

const favBuf = Buffer.from(faviconSvg);
const appBuf = Buffer.from(appIconSvg);

await sharp(favBuf).resize(32, 32).png().toFile(path.join(PUBLIC_DIR, 'favicon-32x32.png'));
await sharp(favBuf).resize(16, 16).png().toFile(path.join(PUBLIC_DIR, 'favicon-16x16.png'));
await sharp(appBuf).resize(180, 180).png().toFile(path.join(PUBLIC_DIR, 'apple-touch-icon.png'));
await sharp(appBuf).resize(192, 192).png().toFile(path.join(PUBLIC_DIR, 'icon-192.png'));
await sharp(appBuf).resize(512, 512).png().toFile(path.join(PUBLIC_DIR, 'icon-512.png'));

const manifest = {
  name: 'Blond Brothers — Birrificio Artigianale',
  short_name: 'Blond Brothers',
  description: 'Esperienza 3D interattiva della collezione birre artigianali Blond Brothers.',
  start_url: './',
  scope: './',
  display: 'standalone',
  background_color: '#09090c',
  theme_color: '#09090c',
  icons: [
    {
      src: './icon-192.png',
      sizes: '192x192',
      type: 'image/png',
      purpose: 'any maskable',
    },
    {
      src: './icon-512.png',
      sizes: '512x512',
      type: 'image/png',
      purpose: 'any maskable',
    },
  ],
};

fs.writeFileSync(
  path.join(PUBLIC_DIR, 'site.webmanifest'),
  JSON.stringify(manifest, null, 2) + '\n',
  'utf8'
);

console.log('✓ Generated favicon.svg, PNG favicons, apple-touch-icon, PWA icons, and site.webmanifest');
