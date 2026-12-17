// Fabrica videos .y4m para la "cámara falsa" de Chromium: una etiqueta con QR o código de barras
// sobre un fondo con ruido, con un leve temblor de mano. No necesita archivos externos.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { prepareZXingModule, writeBarcode } from 'zxing-wasm/writer';

const require = createRequire(import.meta.url);
export const CAM_DIR = path.resolve('.e2e-cam');

export const VIDEOS = {
  qr: { text: 'SAM01', format: 'QRCode', module: 6 },
  'qr-chico': { text: 'KMHC04', format: 'QRCode', module: 3 },
  barras: { text: 'BOU04', format: 'Code128', module: 3, height: 70 },
};

export const videoPath = (name) => path.join(CAM_DIR, `${name}.y4m`);

export async function makeCameraVideos() {
  fs.mkdirSync(CAM_DIR, { recursive: true });
  prepareZXingModule({
    overrides: { wasmBinary: fs.readFileSync(require.resolve('zxing-wasm/writer/zxing_writer.wasm')) },
  });
  for (const [name, v] of Object.entries(VIDEOS)) {
    const file = videoPath(name);
    if (fs.existsSync(file)) continue;
    const { symbol, error } = await writeBarcode(v.text, { format: v.format });
    if (error) throw new Error(error);
    fs.writeFileSync(file, y4m(symbol, v));
  }
}

function y4m(symbol, { module, height }) {
  const W = 640, H = 480, FRAMES = 10;
  const sw = symbol.width * module;
  const sh = symbol.height === 1 || height ? height || 60 : symbol.height * module;
  // Margen blanco: 10 módulos en códigos de barras (lo que pide el estándar), 4 en QR.
  const quiet = (height ? 10 : 4) * module;
  const lw = sw + quiet * 2, lh = sh + quiet * 2;
  let seed = 7;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  const chunks = [Buffer.from(`YUV4MPEG2 W${W} H${H} F10:1 Ip A1:1 C420jpeg\n`)];
  for (let f = 0; f < FRAMES; f++) {
    const y = Buffer.alloc(W * H);
    const ox = Math.round((W - lw) / 2 + (rnd() - 0.5) * 6), oy = Math.round((H - lh) / 2 + (rnd() - 0.5) * 6);
    for (let j = 0; j < H; j++) {
      for (let i = 0; i < W; i++) {
        let v = 120 + Math.round(50 * Math.sin(i / 37) * Math.cos(j / 53)) + Math.round((rnd() - 0.5) * 16);
        const lx = i - ox, ly = j - oy;
        if (lx >= 0 && ly >= 0 && lx < lw && ly < lh) {
          v = 238 + Math.round((rnd() - 0.5) * 10);
          const sx = lx - quiet, sy = ly - quiet;
          if (sx >= 0 && sy >= 0 && sx < sw && sy < sh) {
            const col = Math.floor(sx / module);
            const row = symbol.height === 1 || height ? 0 : Math.floor(sy / module);
            if (symbol.data[row * symbol.width + col] === 0) v = 25 + Math.round((rnd() - 0.5) * 10);
          }
        }
        y[j * W + i] = Math.max(0, Math.min(255, v));
      }
    }
    const uv = Buffer.alloc((W / 2) * (H / 2), 128);
    chunks.push(Buffer.from('FRAME\n'), y, uv, uv);
  }
  return Buffer.concat(chunks);
}
