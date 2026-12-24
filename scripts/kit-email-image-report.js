#!/usr/bin/env node

/**
 * How heavy the images in each Kit email are, heaviest first, with the average, the median, the
 * number of emails over 500 KB and any rubick.com image links with no local file.
 *
 * Reads local files only: the newest outgoing HTML saved for each email in scripts/kit-backups/
 * (gitignored, so run it in the checkout you push from), and the images in public/. It measures
 * what was last sent to Kit, or staged by a dry run, not what a conversion would produce now.
 *
 * Usage: node scripts/kit-email-image-report.js [--backups <dir>]
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { firstFileSize, imageFiles } from './lib/email-image-links.js';
import { buildReport, describeReport } from './lib/email-image-report.js';
import { readSyncPosts } from './lib/kit-sync-run.js';

const REPO_ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC_DIR = path.join(REPO_ROOT, 'public');
const POSTS_DIR = path.join(REPO_ROOT, 'src', 'content', 'posts');

const args = process.argv.slice(2);
const backupDir = args.includes('--backups') ? args[args.indexOf('--backups') + 1] : path.join(REPO_ROOT, 'scripts', 'kit-backups');

// An image not published to public/ yet is measured in its post's folder.
const sourceDirs = new Map(readSyncPosts(POSTS_DIR).map((p) => [p.slug, path.dirname(p.file)]));
const filesFor = (image) =>
  imageFiles(image, {
    publicDir: PUBLIC_DIR,
    slug: sourceDirs.has(image.slug) ? image.slug : null,
    sourceDir: sourceDirs.get(image.slug),
  });

const report = buildReport({
  names: fs.existsSync(backupDir) ? fs.readdirSync(backupDir) : [],
  read: (name) => fs.readFileSync(path.join(backupDir, name), 'utf8'),
  sizeOf: (image) => firstFileSize(filesFor(image)),
});
describeReport(report).forEach((line) => console.log(line));
