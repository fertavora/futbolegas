import { CALIDAD_AVATAR, LADO_AVATAR_PX } from '@/lib/avatarPerfil';

export type AreaRecorte = { x: number; y: number; width: number; height: number };

const LADO_MAXIMO = 4096;

function blobDe(canvas: HTMLCanvasElement, type: string, calidad: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob((blob) => resolve(blob), type, calidad));
}

async function esWebp(blob: Blob): Promise<boolean> {
  const cabecera = new Uint8Array(await blob.slice(0, 12).arrayBuffer());
  if (cabecera.length < 12) return false;
  const riff = String.fromCharCode(cabecera[0], cabecera[1], cabecera[2], cabecera[3]);
  const marca = String.fromCharCode(cabecera[8], cabecera[9], cabecera[10], cabecera[11]);
  return riff === 'RIFF' && marca === 'WEBP';
}

/** Decodifica el archivo y aplica la orientación EXIF antes del recorte. */
export async function orientarParaRecorte(archivo: Blob): Promise<Blob> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(archivo, { imageOrientation: 'from-image' });
  } catch {
    bitmap = await createImageBitmap(archivo);
  }
  try {
    if (bitmap.width < 1 || bitmap.height < 1) {
      throw new Error('vacio');
    }
    const escala = Math.min(1, LADO_MAXIMO / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * escala));
    const height = Math.max(1, Math.round(bitmap.height * escala));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('canvas');
    ctx.drawImage(bitmap, 0, 0, width, height);
    const blob = await blobDe(canvas, 'image/jpeg', 0.92);
    if (!blob) throw new Error('formato');
    return blob;
  } finally {
    bitmap.close();
  }
}

export async function exportarRecorte(origen: CanvasImageSource, area: AreaRecorte): Promise<Blob> {
  if (area.width < 1 || area.height < 1) {
    throw new Error('formato');
  }
  const canvas = document.createElement('canvas');
  canvas.width = LADO_AVATAR_PX;
  canvas.height = LADO_AVATAR_PX;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(origen, area.x, area.y, area.width, area.height, 0, 0, LADO_AVATAR_PX, LADO_AVATAR_PX);

  const webp = await blobDe(canvas, 'image/webp', CALIDAD_AVATAR);
  if (webp && await esWebp(webp)) {
    return webp.type === 'image/webp' ? webp : new Blob([await webp.arrayBuffer()], { type: 'image/webp' });
  }
  const jpeg = await blobDe(canvas, 'image/jpeg', CALIDAD_AVATAR);
  if (!jpeg) throw new Error('formato');
  return jpeg.type === 'image/jpeg' ? jpeg : new Blob([await jpeg.arrayBuffer()], { type: 'image/jpeg' });
}

export function cargarImagen(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const imagen = new Image();
    imagen.onload = () => resolve(imagen);
    imagen.onerror = () => reject(new Error('formato'));
    imagen.src = url;
  });
}
