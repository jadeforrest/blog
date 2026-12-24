import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import sharp from 'sharp';
import { mdxToEmailHtml } from './kit-mdx-to-html.js';

// Only the table test below has a table, and it passes a fake browser, so
// Playwright is never launched — these run fast and offline.
const FRONTMATTER = '---\ntitle: x\n---\n';
const html = (body) => mdxToEmailHtml(FRONTMATTER + body, 'span-of-control', '/tmp');

test('link rewrite: root-relative href → absolute rubick.com URL', async () => {
  // Regression: internal links like [x](/some-post/) leaked into the email as
  // the bare host "http://some-post/" because emails have no base URL.
  const out = await html('[org work](/organizational-work-second-job/)');
  assert.match(out, /<a href="https:\/\/www\.rubick\.com\/organizational-work-second-job\/">org work<\/a>/);
});

test('link rewrite: bare-relative href → domain + slug', async () => {
  // A markdown link to a sibling asset, e.g. [x](file.png "tip").
  const out = await html('[diagram](lines-of-communication.png)');
  assert.match(out, /href="https:\/\/www\.rubick\.com\/span-of-control\/lines-of-communication\.png"/);
});

test('link rewrite: absolute http(s) href is left untouched', async () => {
  const out = await html('[external](https://example.com/foo)');
  assert.match(out, /href="https:\/\/example\.com\/foo"/);
  assert.doesNotMatch(out, /rubick\.com\/span-of-control\/https/);
});

test('link rewrite: mailto and fragment hrefs are left untouched', async () => {
  const out = await html('[mail](mailto:a@b.com) and [top](#section)');
  assert.match(out, /href="mailto:a@b\.com"/);
  assert.match(out, /href="#section"/);
});

test('tables become images in the given public folder, and get no email copy', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kit-tables-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const [sourceDir, publicDir] = [path.join(root, 'source'), path.join(root, 'public')];
  fs.mkdirSync(sourceDir);
  // Wide enough to be copied if it weren't a table image; so is the photo inside the table.
  const png = await sharp({ create: { width: 2401, height: 10, channels: 3, background: '#fff' } }).png().toBuffer();
  fs.writeFileSync(path.join(sourceDir, 'photo.png'), png);
  const pages = [];
  let closed = 0;
  const launch = async () => ({
    newPage: async () => ({
      setContent: async (content) => pages.push(content),
      $: async () => ({ screenshot: async ({ path: file }) => fs.writeFileSync(file, png) }),
      close: async () => {},
    }),
    close: async () => closed++,
  });
  const table = (cell) => `<table><tr><td>${cell}</td></tr></table>`;
  const out = await mdxToEmailHtml(
    `${FRONTMATTER}${table('one')}\n\ntext\n\n${table('<img src="photo.png">')}`,
    'post',
    sourceDir,
    { publicDir, launch }
  );
  const image = (n) => `<img src="https://www.rubick.com/post/kit-table-${n}.png" alt="Table" width="1201" />`;
  assert.ok(out.includes(image(1)) && out.includes(image(2)), out);
  assert.doesNotMatch(out, /<table/);
  assert.match(pages[0], /<td style="border:1px solid #555;padding:12px 16px;">one<\/td>/);
  assert.equal(closed, 1);
  assert.deepEqual(fs.readdirSync(path.join(publicDir, 'post')), ['kit-table-1.png', 'kit-table-2.png']);
  assert.deepEqual(fs.readdirSync(sourceDir), ['kit-table-1.png', 'kit-table-2.png', 'photo.png']);
});

test('SpotifyEpisode becomes a link to the episode (emails cannot play an iframe)', async () => {
  const out = await html(
    'Listen:\n\n<SpotifyEpisode src="https://podcasters.spotify.com/pod/show/decodingleadership/embed/episodes/9--Jade-Rubick-on-removing-yourself-as-a-bottleneck-e2m49sf" />\n'
  );
  assert.match(
    out,
    /<a href="https:\/\/creators\.spotify\.com\/pod\/profile\/decodingleadership\/episodes\/9--Jade-Rubick-on-removing-yourself-as-a-bottleneck-e2m49sf">Listen on Spotify: #9 Jade Rubick on removing yourself as a bottleneck<\/a>/
  );
  assert.doesNotMatch(out, /SpotifyEpisode|iframe/);
});
