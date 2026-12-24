/**
 * Email-sized copies of post images, for kit-mdx-to-html.js. The website serves resized images
 * through Astro, but an email links a file as it is, so a copy is written next to the published
 * original as `<name>-email-<hash8>.jpg` or `.png` and the email links that.
 *
 * Originals and existing copies are never changed or removed: emails already sent link to them.
 * The hash covers the original's bytes and COPY_VERSION, so a changed image gets a new name.
 */

import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import sharp from 'sharp';
import { imageFiles, imageSrcs, localImage, mapImageSrcs, SITE_URL } from './email-image-links.js';

export const MAX_WIDTH = 1200;
/** An original up to this size (and MAX_WIDTH) is linked as it is. 1 KB is 1000 bytes. */
export const SMALL_BYTES = 100_000;
const JPEG_QUALITY = 80;

/** Bump when the settings above or the encoding below change, so copies get new names. */
const COPY_VERSION = 'email-copy-v1';

// SVGs aren't bitmaps, and table images are already rendered for email.
const LEFT_ALONE = /\.svg$|(?:^|\/)kit-table-\d+\.png$/i;

/** `<name>-email-<hash8>`, without the extension, for an original's file name and bytes. */
export function copyBaseName(file, bytes) {
  const hash = crypto.createHash('sha256').update(`${COPY_VERSION}\n`).update(bytes).digest('hex');
  return `${path.parse(file).name}-email-${hash.slice(0, 8)}`;
}

/** Whether a PNG is animated (APNG): it has an acTL chunk before its image data. sharp can't tell. */
export function isAnimatedPng(bytes) {
  let at = 8; // after the signature
  while (at + 8 <= bytes.length) {
    const type = bytes.toString('latin1', at + 4, at + 8);
    if (type === 'acTL') return true;
    if (type === 'IDAT') return false;
    at += 12 + bytes.readUInt32BE(at); // length, type, data, checksum
  }
  return false;
}

const isAnimated = (bytes, meta) => (meta.pages ?? 1) > 1 || (meta.format === 'png' && isAnimatedPng(bytes));

/** The copy's bytes and extension: PNG if transparent, JPEG for a photo, else the smaller. */
async function encode(bytes, format) {
  const { isOpaque } = await sharp(bytes).stats();
  const resized = sharp(bytes).autoOrient().resize({ width: MAX_WIDTH, withoutEnlargement: true });
  const png = (image) => image.png({ compressionLevel: 9 }).toBuffer();
  if (!isOpaque) return { ext: '.png', data: await png(resized) };

  const opaque = resized.removeAlpha();
  const jpeg = { ext: '.jpg', data: await opaque.clone().jpeg({ quality: JPEG_QUALITY }).toBuffer() };
  if (format === 'jpeg' || format === 'webp') return jpeg;
  const lossless = { ext: '.png', data: await png(opaque.clone()) };
  return lossless.data.length <= jpeg.data.length ? lossless : jpeg;
}

/** Write a new file whole or not at all: a half-written copy would be reused forever. */
function writeNew(file, data) {
  const partial = `${file}.${process.pid}.tmp`;
  try {
    fs.writeFileSync(partial, data);
    fs.renameSync(partial, file);
  } finally {
    fs.rmSync(partial, { force: true });
  }
}

/**
 * The name of the email copy of `original` in `outDir`, writing it if it isn't there yet. Null
 * means link the original: it is small already, animated, or a copy would not be smaller. A
 * still WebP always gets a copy, since some email clients can't show WebP. Throws when the
 * image can't be read.
 */
export async function emailCopy(original, outDir) {
  const bytes = fs.readFileSync(original);
  const base = copyBaseName(original, bytes);
  const existing = ['.jpg', '.png'].map((ext) => base + ext).find((name) => fs.existsSync(path.join(outDir, name)));
  if (existing) return existing;

  const meta = await sharp(bytes).metadata();
  if (isAnimated(bytes, meta)) return null;
  const always = meta.format === 'webp';
  if (!always && bytes.length <= SMALL_BYTES && meta.autoOrient.width <= MAX_WIDTH) return null;
  const { ext, data } = await encode(bytes, meta.format);
  if (!always && data.length >= bytes.length) return null;

  fs.mkdirSync(outDir, { recursive: true });
  writeNew(path.join(outDir, base + ext), data);
  return base + ext;
}

/** The URL of a copy called `name`, in the same folder as `image`. */
function copyUrl(image, name) {
  const segments = [...image.rel.split('/').slice(0, -1), name];
  return `${SITE_URL}/${segments.map(encodeURIComponent).join('/')}`;
}

/** The src to use for one image: its copy's, or the same one when it has none. */
async function copySrc(src, { slug, sourceDir, publicDir, warn }) {
  const image = localImage(src);
  if (!image || LEFT_ALONE.test(image.file)) return src;
  // The post's own file first: copy-post-images.js doesn't republish one that has changed.
  const files = imageFiles(image, { publicDir, slug, sourceDir }).reverse();
  const original = files.find((f) => fs.existsSync(f));
  try {
    if (!original) throw new Error('no such file');
    const name = await emailCopy(original, path.dirname(path.join(publicDir, image.rel)));
    return name ? copyUrl(image, name) : src;
  } catch (err) {
    warn(`  ⚠ No email-sized copy of ${image.rel}, so the email links the original: ${err.message}`);
    return src;
  }
}

/**
 * `html` with each local image linked to its email-sized copy, which is written if needed.
 * `sourceDir` is the folder of the post `slug`; `warn` gets a line for each image that can't
 * be read, which keeps its link.
 */
export async function linkEmailCopies(html, options) {
  const links = new Map();
  for (const src of imageSrcs(html)) links.set(src, await copySrc(src, options));
  return mapImageSrcs(html, (src) => links.get(src));
}
