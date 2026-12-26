import { randomBytes, scrypt as rawScrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
const scrypt = promisify(rawScrypt);
export function clean(value, limit) {
  return typeof value === 'string' ? value.trim().slice(0, limit) : '';
}
export async function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  const key = await scrypt(password, salt, 64);
  return salt + ':' + key.toString('hex');
}
export async function verifyPassword(password, encoded) {
  try {
    const [salt, hex] = encoded.split(':');
    const actual = Buffer.from(hex, 'hex');
    const expected = await scrypt(password, salt, 64);
    return actual.length === expected.length && timingSafeEqual(actual, expected);
  } catch { return false; }
}
export function validEmail(value) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value); }
export const MAX_IMAGE_BYTES = 1_500_000;
export function validateImage(image) {
  if (!image) return null;
  if (typeof image !== 'string') throw Object.assign(new Error('Choose a PNG, JPEG or WebP image.'), { status: 400 });
  const match = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(image);
  if (!match) throw Object.assign(new Error('Choose a PNG, JPEG or WebP image.'), { status: 400 });
  const bytes = Buffer.from(match[2], 'base64');
  if (!bytes.length || bytes.length > MAX_IMAGE_BYTES) throw Object.assign(new Error('Image must be no larger than 1.5 MB.'), { status: 400 });
  const ok = match[1] === 'png' ? bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])) :
    match[1] === 'jpeg' ? bytes[0]===255 && bytes[1]===216 && bytes[2]===255 :
    bytes.subarray(0,4).toString()==='RIFF' && bytes.subarray(8,12).toString()==='WEBP';
  if (!ok) throw Object.assign(new Error('Image format does not match its contents.'), { status: 400 });
  return image;
}
