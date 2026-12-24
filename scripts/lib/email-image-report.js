/**
 * How heavy the images of each pushed Kit email are, for scripts/kit-email-image-report.js.
 * Works from the outgoing HTML saved in scripts/kit-backups/ at each push, so it measures what
 * was last sent to Kit (or staged by a dry run), not what a conversion would produce now.
 */

import { formatKb, HEAVY_EMAIL_BYTES, imageSrcs, isHeavy, measureImages } from './email-image-links.js';
import { shareSlug } from './kit-post-index.js';

const BACKUP_NAME = /^(\d+)-(\d+)-(\d{4}-.+)-outgoing\.html$/;

/** The newest outgoing backup of each email: [{ id: "<seq>/<email>", stamp, name }]. */
export function newestBackups(names) {
  const newest = new Map();
  for (const name of names) {
    const match = name.match(BACKUP_NAME);
    if (!match) continue;
    const [, sequenceId, emailId, stamp] = match;
    const id = `${sequenceId}/${emailId}`;
    if (!newest.has(id) || stamp > newest.get(id).stamp) newest.set(id, { id, stamp, name });
  }
  return [...newest.values()];
}

// No scheme and no host: nothing in an email says what it is relative to.
const isRelative = (src) => !/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(src);

/**
 * One email's row: { id, slug, bytes, images, unresolved }. `slug` is the post its share link
 * names, null for a hand-written email. `unresolved` are the image links with no local file.
 */
export function measureEmail({ id, html }, sizeOf) {
  const { bytes, images, missing } = measureImages(html, sizeOf);
  return { id, slug: shareSlug(html), bytes, images, unresolved: [...missing, ...imageSrcs(html).filter(isRelative)] };
}

function median(sorted) {
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/** Rows heaviest first, with the average, median and number over the limit. */
export function summarize(rows) {
  const sorted = [...rows].sort((a, b) => b.bytes - a.bytes || a.id.localeCompare(b.id));
  const sizes = sorted.map((r) => r.bytes);
  return {
    rows: sorted,
    average: sizes.length ? sizes.reduce((a, b) => a + b, 0) / sizes.length : 0,
    median: sizes.length ? median(sizes) : 0,
    heavy: sizes.filter(isHeavy).length,
  };
}

const label = ({ id, slug }) => (slug ? `${slug} (${id})` : id);

/** The report as lines to print. */
export function describeReport({ rows, average, median: middle, heavy }) {
  if (rows.length === 0) return ['No outgoing email backups found.'];
  const unresolved = rows.flatMap((r) => r.unresolved.map((link) => `  ${label(r)}: ${link}`));
  return [
    ...rows.map((r) => `${formatKb(r.bytes).padStart(8)}  ${label(r)}`),
    '',
    `Emails: ${rows.length}, average ${formatKb(average)}, median ${formatKb(middle)}, ` +
      `over ${formatKb(HEAVY_EMAIL_BYTES)}: ${heavy}`,
    ...(unresolved.length > 0 ? [`\nImage links with no local file (${unresolved.length}, not counted):`, ...unresolved] : []),
  ];
}

/** The whole report. `names` are the backup files, `read(name)` gives one's HTML. */
export function buildReport({ names, read, sizeOf }) {
  return summarize(newestBackups(names).map(({ id, name }) => measureEmail({ id, html: read(name) }, sizeOf)));
}
