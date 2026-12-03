// [RULE: media.upload-validation]
// Validate user media before it is written to the uploads directory.
const path = require('path');

const DEFAULT_MAX_VIDEO_MB = 150;
const MAX_VIDEO_MB = Math.min(1024, Math.max(1, Number.parseInt(process.env.PUBLISHER_MAX_VIDEO_MB || DEFAULT_MAX_VIDEO_MB, 10) || DEFAULT_MAX_VIDEO_MB));
const MAX_VIDEO_BYTES = MAX_VIDEO_MB * 1024 * 1024;
const MAX_MEDIA_BYTES = 20 * 1024 * 1024;
const EXTENSION_KIND = {
  '.png': 'png', '.jpg': 'jpeg', '.jpeg': 'jpeg', '.webp': 'webp', '.gif': 'gif',
  '.mp4': 'video', '.m4v': 'video', '.mov': 'video', '.webm': 'webm', '.mkv': 'webm', '.avi': 'avi'
};

function mediaError(message, code = 'invalid_media') {
  return Object.assign(new Error(message), { code });
}

function detectMediaKind(buffer) {
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buffer.length >= 3 && buffer.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return 'jpeg';
  if (buffer.length >= 6 && /^GIF8[79]a$/.test(buffer.subarray(0, 6).toString('ascii'))) return 'gif';
  if (buffer.length >= 12 && buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.subarray(8, 12).toString('ascii') === 'WEBP') return 'webp';
  if (buffer.length >= 12 && buffer.subarray(4, 8).toString('ascii') === 'ftyp') return 'video';
  if (buffer.length >= 12 && buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.subarray(8, 12).toString('ascii') === 'AVI ') return 'avi';
  if (buffer.length >= 4 && buffer.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]))) return 'webm';
  return '';
}

function decodeBase64(value, maxBytes, tooLargeMessage) {
  const raw = String(value || '').trim();
  const match = raw.match(/^data:[^;,]+;base64,(.*)$/is);
  const encoded = match ? match[1] : raw;
  if (!encoded || encoded.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(encoded)) throw mediaError('Invalid base64 media payload');
  const buffer = Buffer.from(encoded, 'base64');
  if (!buffer.length) throw mediaError('Media payload is empty');
  if (buffer.length > maxBytes) throw mediaError(tooLargeMessage, 'media_too_large');
  return buffer;
}

function validateMediaUpload(name, dataBase64) {
  const originalName = String(name || '').trim();
  const extension = path.extname(originalName).toLowerCase();
  const expectedKind = EXTENSION_KIND[extension];
  if (!expectedKind) throw mediaError('Unsupported media extension', 'unsupported_media_type');
  const videoUpload = ['video', 'webm', 'avi'].includes(expectedKind);
  const maxBytes = videoUpload ? MAX_VIDEO_BYTES : MAX_MEDIA_BYTES;
  const tooLargeMessage = videoUpload
    ? `Video file exceeds the ${MAX_VIDEO_MB} MB limit`
    : 'Media file exceeds the 20 MB limit';
  const buffer = decodeBase64(dataBase64, maxBytes, tooLargeMessage);
  const actualKind = detectMediaKind(buffer);
  const imageKind = ['png', 'jpeg', 'gif', 'webp'].includes(actualKind);
  const validSignature = imageKind || expectedKind === actualKind || (expectedKind === 'video' && actualKind === 'video');
  if (!actualKind || !validSignature) {
    throw mediaError('Media content does not match its file extension', 'media_signature_mismatch');
  }
  const sanitizedName = originalName.replace(/[^a-zA-Z0-9._-]/g, '_');
  const normalizedExtension = {
    png: '.png', jpeg: '.jpg', gif: '.gif', webp: '.webp',
  }[actualKind] || extension;
  const safeName = imageKind
    ? sanitizedName.slice(0, -extension.length) + normalizedExtension
    : sanitizedName;
  return { buffer, extension: normalizedExtension, safeName };
}

module.exports = { MAX_MEDIA_BYTES, MAX_VIDEO_MB, MAX_VIDEO_BYTES, detectMediaKind, validateMediaUpload };
