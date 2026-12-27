const HEIC_BRANDS = new Set(['heic', 'heix', 'heim', 'heis', 'hevc', 'hevx', 'mif1', 'msf1']);

/** iPhone photos (HEIC/HEIF), recognized by content because file names and content types are often wrong. */
export function isHeicImage(bytes: Buffer): boolean {
  return bytes.toString('latin1', 4, 8) === 'ftyp' && HEIC_BRANDS.has(bytes.toString('latin1', 8, 12));
}

/** Most browsers can't show HEIC. The converter is loaded only when a photo needs it. */
export async function convertHeicToJpeg(bytes: Buffer): Promise<Buffer> {
  const { default: convert } = await import('heic-convert');
  return Buffer.from(await convert({ buffer: bytes, format: 'JPEG', quality: 0.9 }));
}
