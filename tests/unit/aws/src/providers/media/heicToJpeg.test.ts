import test from 'node:test';
import assert from 'node:assert/strict';
import { convertHeicToJpeg, isHeicImage } from '../../../../../../aws/src/providers/media/heicToJpeg.js';
import { detectSupportedImageMimeType } from '../../../../../../aws/src/shared/imageFormat.js';

// A plain 64 x 48 red square saved as HEIC.
const HEIC = Buffer.from([
  'AAAAJGZ0eXBoZWljAAAAAG1pZjFNaVBybWlhZk1pSEJoZWljAAABw21ldGEAAAAAAAAAIWhkbHIAAAAAAAAAAHBpY3QAAAAAAAAAAAAAAAAAAAAAJGRpbmYAAAAcZHJlZgAAAAAAAAAB',
  'AAAADHVybCAAAAABAAAADnBpdG0AAAAAAAEAAAA4aWluZgAAAAAAAgAAABVpbmZlAgAAAAABAABodmMxAAAAABVpbmZlAgAAAQACAABFeGlmAAAAABppcmVmAAAAAAAAAA5jZHNjAAIA',
  'AQABAAAA5mlwcnAAAADFaXBjbwAAABNjb2xybmNseAACAAIABoAAAAAMY2xsaQDLAEAAAAAUaXNwZQAAAAAAAABAAAAAMAAAAAlpcm90AAAAABBwaXhpAAAAAAMICAgAAABxaHZjQwED',
  'cAAAALAAAAAAAB7wAPz9+PgAAAsDoAABABdAAQwB//8DcAAAAwCwAAADAAADAB5wJKEAAQAjQgEBA3AAAAMAsAAAAwAAAwAeoBQgQcGMTiHuRZVNwICBgCCiAAEACUQBwGFyyEBTJAAA',
  'ABlpcG1hAAAAAAAAAAEAAQaBAgMFhoQAAAAsaWxvYwAAAABEAAACAAEAAAABAAACQwAAADAAAgAAAAEAAAH3AAAATAAAAAFtZGF0AAAAAAAAAIwAAAAGRXhpZgAATU0AKgAAAAgAAwEa',
  'AAUAAAABAAAAMgEbAAUAAAABAAAAOgEoAAMAAAABAAIAAAAAAAAAAAAZAAAAAQAAABkAAAABAAAALCgBr6L6RoF8//0Gv//za+y+zKk+w2tE9mdr71u7/9wUT+n/0D5uBwmam1R+',
].join(''), 'base64');

test('HEIC photos are recognized by content and converted to JPEG', async () => {
  assert.equal(isHeicImage(HEIC), true);
  const jpeg = await convertHeicToJpeg(HEIC);
  assert.equal(detectSupportedImageMimeType(jpeg), 'image/jpeg');
  assert.equal(isHeicImage(jpeg), false);
});

test('other files are left alone', () => {
  assert.equal(isHeicImage(Buffer.from([0xff, 0xd8, 0xff, 0xe0])), false);
  assert.equal(isHeicImage(Buffer.from('0000ftypmp42')), false);
  assert.equal(isHeicImage(Buffer.alloc(0)), false);
});
