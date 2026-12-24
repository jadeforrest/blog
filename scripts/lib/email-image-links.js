/**
 * The images an email's HTML links to, and which files of this repository they are. Shared by
 * the converter (email-image-copy.js), the pre-push checks (kit-sync-run.js) and the size
 * report (email-image-report.js). Reads nothing but file sizes.
 */

import fs from 'fs';
import path from 'path';

export const SITE_URL = 'https://www.rubick.com';

/** An email whose own images total more than this gets a warning. 1 KB is 1000 bytes. */
export const HEAVY_EMAIL_BYTES = 500_000;

// `w+` tolerates typos like "wwww.", as kit-post-index.js does.
const SITE_HOST = /^(?:w+\.)?rubick\.com$/;
const IMG_SRC = /(<img\b[^>]*?\ssrc=)(?:"([^"]+)"|'([^']+)')/gi;

/** `html` with every <img> src passed through `fn` (which returns the src to use). */
export function mapImageSrcs(html, fn) {
  return html.replace(IMG_SRC, (match, before, double, single) => {
    const src = double ?? single;
    const next = fn(src);
    return next === src ? match : `${before}"${next}"`;
  });
}

/** The distinct <img> srcs in `html`, in order. */
export function imageSrcs(html) {
  return [...new Set([...html.matchAll(IMG_SRC)].map((m) => m[2] ?? m[3]))];
}

function decodeSegment(segment) {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment; // a stray % that isn't an escape: the name is what it says
  }
}

const isUnsafe = (segment) => segment === '' || segment === '..' || /[/\\\0]/.test(segment);

/**
 * The file an absolute rubick.com image URL names, or null for any other src:
 * { rel, slug, file }, where `rel` is its path under public/, `slug` that path's first folder
 * ('' for a file at the top) and `file` the rest. `./` and URL encoding are resolved.
 */
export function localImage(src) {
  const absolute = src.replace(/&(?:amp|#38|#x26);/gi, '&').replace(/^\/\//, 'https://');
  if (!/^https?:\/\//i.test(absolute) || !URL.canParse(absolute)) return null;
  const url = new URL(absolute);
  if (!SITE_HOST.test(url.hostname)) return null;
  const segments = url.pathname.slice(1).split('/').map(decodeSegment);
  if (segments.some(isUnsafe)) return null;
  const file = segments.length > 1 ? segments.slice(1).join('/') : segments[0];
  return { rel: segments.join('/'), slug: segments.length > 1 ? segments[0] : '', file };
}

/** The distinct local images `html` links to (two spellings of one file count once). */
export function localImages(html) {
  const byPath = new Map();
  for (const image of imageSrcs(html).map(localImage)) {
    if (image) byPath.set(image.rel, image);
  }
  return [...byPath.values()];
}

/**
 * Where an image of the post `slug` can be on disk, best first: the published file, then the
 * file in the post's own folder that copy-post-images.js publishes it from.
 */
export function imageFiles(image, { publicDir, slug, sourceDir }) {
  const published = path.join(publicDir, image.rel);
  return image.slug === slug && slug ? [published, path.join(sourceDir, image.file)] : [published];
}

/** The size in bytes of the first of `files` that exists, or null when none does. */
export function firstFileSize(files) {
  const file = files.find((f) => fs.existsSync(f));
  return file ? fs.statSync(file).size : null;
}

/**
 * The size of the local images one email links to, heaviest first: { bytes, images }, each
 * image { rel, bytes }. `sizeOf(image)` gives a file's bytes, or null when there is no such
 * file; those go in `missing`. External images are not counted.
 */
export function measureImages(html, sizeOf) {
  const sized = localImages(html).map((image) => ({ rel: image.rel, bytes: sizeOf(image) }));
  const images = sized.filter((i) => i.bytes !== null).sort((a, b) => b.bytes - a.bytes);
  return {
    bytes: images.reduce((sum, i) => sum + i.bytes, 0),
    images,
    missing: sized.filter((i) => i.bytes === null).map((i) => i.rel),
  };
}

export const isHeavy = (bytes) => bytes > HEAVY_EMAIL_BYTES;

/** Rounded up, so a total just over the limit never reads as exactly the limit. */
export const formatKb = (bytes) => `${Math.ceil(bytes / 1000)} KB`;

/** Lines warning that a post's email is heavy, naming its largest images; empty when it isn't. */
export function heavyEmailWarning({ bytes, images }, slug) {
  if (!isHeavy(bytes)) return [];
  return [
    `\n  ⚠ The images in the email for ${slug} total ${formatKb(bytes)} (over ${formatKb(HEAVY_EMAIL_BYTES)}). Largest:`,
    ...images.slice(0, 3).map((i) => `      ${formatKb(i.bytes)}  ${i.rel}`),
  ];
}
