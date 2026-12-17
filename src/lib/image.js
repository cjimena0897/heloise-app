/** Achica una imagen (archivo o link) a JPEG cuadrado-recortado de `size` px → data URL liviano (~10–20 KB). */
export async function fileToThumb(file, size = 320, quality = 0.72) {
  const url = URL.createObjectURL(file);
  try {
    const img = await loadImage(url);
    return drawThumb(img, size, quality);
  } finally {
    URL.revokeObjectURL(url);
  }
}

const MAX_FULL_CHARS = 900_000; // límite de un documento de Firestore: 1 MB

/**
 * Foto de un archivo en dos tamaños: miniatura para listas y foto grande para verla en detalle.
 * La grande conserva la proporción original (sin bordes) y se ajusta para no pasar ~900 KB.
 */
export async function fileToPhoto(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await loadImage(url);
    const thumb = drawThumb(img, 320, 0.72);
    let full = null;
    for (const [max, q] of [[1600, 0.82], [1280, 0.8], [1024, 0.75], [800, 0.7]]) {
      full = drawScaled(img, max, q);
      if (full.length <= MAX_FULL_CHARS) break;
    }
    return { thumb, full };
  } finally {
    URL.revokeObjectURL(url);
  }
}

function drawScaled(img, max, quality) {
  const scale = Math.min(max / img.naturalWidth, max / img.naturalHeight, 1);
  const c = document.createElement('canvas');
  c.width = Math.round(img.naturalWidth * scale);
  c.height = Math.round(img.naturalHeight * scale);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', quality);
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('No se pudo leer la imagen'));
    img.src = src;
  });
}

function drawThumb(img, size, quality) {
  // Ajusta dentro del cuadrado sin recortar (fondo blanco), como foto de catálogo.
  const scale = Math.min(size / img.naturalWidth, size / img.naturalHeight, 1);
  const w = Math.round(img.naturalWidth * scale), h = Math.round(img.naturalHeight * scale);
  const side = Math.max(w, h);
  const c = document.createElement('canvas');
  c.width = side; c.height = side;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, side, side);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, (side - w) / 2, (side - h) / 2, w, h);
  return c.toDataURL('image/jpeg', quality);
}

export function imageSearchUrl(p) {
  return `https://www.google.com/search?tbm=isch&q=${encodeURIComponent(`${p.marca || ''} ${p.producto || ''}`.trim())}`;
}
