import { test } from "node:test";
import assert from "node:assert/strict";
import crypto from "crypto";
import fs from "fs";
import os from "os";
import path from "path";
import zlib from "zlib";
import sharp from "sharp";
import { copyBaseName, emailCopy, isAnimatedPng, linkEmailCopies } from "./email-image-copy.js";
import { mdxToEmailHtml } from "../kit-mdx-to-html.js";

const SITE = "https://www.rubick.com";
const COPY = /^(.+)-email-[0-9a-f]{8}\.(jpg|png)$/;

/** A post folder and an empty public folder, both temporary. */
function workspace(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "email-copy-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const sourceDir = path.join(root, "2026-11-01--post");
  const publicDir = path.join(root, "public");
  fs.mkdirSync(sourceDir);
  fs.mkdirSync(publicDir);
  const warnings = [];
  const out = path.join(publicDir, "post");
  return {
    sourceDir,
    publicDir,
    out,
    warnings,
    add: (name, bytes) => (fs.writeFileSync(path.join(sourceDir, name), bytes), path.join(sourceDir, name)),
    written: () => (fs.existsSync(out) ? fs.readdirSync(out).sort() : []),
    convert: (body) =>
      mdxToEmailHtml(`---\ntitle: x\n---\n${body}`, "post", sourceDir, { publicDir, warn: (m) => warnings.push(m) }),
  };
}

/** Deterministic noise (compresses badly), so sizes don't vary between runs. */
function noise(width, height, channels = 3) {
  const data = Buffer.alloc(width * height * channels);
  let x = 1;
  for (let i = 0; i < data.length; i++) {
    x = (Math.imul(x, 1103515245) + 12345) >>> 0;
    data[i] = x >>> 24;
  }
  return data;
}

const noiseImage = (width, height) => sharp(noise(width, height), { raw: { width, height, channels: 3 } });
const noiseJpeg = (width, height, quality = 95) => noiseImage(width, height).jpeg({ quality }).toBuffer();
const flat = (width, height, background = "#336699", channels = 3) => sharp({ create: { width, height, channels, background } });

/** A noise image with an alpha channel, whose first pixel's alpha is `alpha` and the rest 255. */
function withAlpha(width, height, alpha) {
  const data = noise(width, height, 4);
  for (let i = 3; i < data.length; i += 4) data[i] = 255;
  data[3] = alpha;
  return sharp(data, { raw: { width, height, channels: 4 } });
}

/** `png` padded to exactly `size` bytes with a text chunk before IEND. */
function padPng(png, size) {
  const body = Buffer.alloc(size - png.length - 12, 0x61);
  body.write("k\0", 0, "latin1");
  const typed = Buffer.concat([Buffer.from("tEXt"), body]);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(body.length);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(zlib.crc32(typed));
  return Buffer.concat([png.subarray(0, -12), length, typed, crc, png.subarray(-12)]);
}

const animated = (format) =>
  sharp(Buffer.concat([noise(1300, 100), Buffer.alloc(1300 * 100 * 3, 9)]), {
    raw: { width: 1300, height: 200, channels: 3, pageHeight: 100 },
  })
    [format]()
    .toBuffer();

test("a wide photo becomes a 1200 px JPEG copy, linked with the same alt and width", async (t) => {
  const w = workspace(t);
  const bytes = await noiseJpeg(2400, 400);
  assert.ok(bytes.length > 100_000);
  const source = w.add("photo.jpg", bytes);
  const html = await w.convert('import photo from "./photo.jpg"\n\n<Image src={photo} alt="A photo" width={400} class="x" />\n');
  const [name] = w.written();
  assert.deepEqual(w.written(), [`${copyBaseName("photo.jpg", bytes)}.jpg`]);
  assert.match(name, COPY);
  assert.ok(html.includes(`<img src="${SITE}/post/${name}" alt="A photo" width="400" />`), html);
  const meta = await sharp(path.join(w.out, name)).metadata();
  assert.deepEqual([meta.format, meta.width, meta.height], ["jpeg", 1200, 200]);
  assert.deepEqual(fs.readFileSync(source), bytes);
  assert.deepEqual(w.warnings, []);
});

test("the JPEG copy is encoded at quality 80", async (t) => {
  const w = workspace(t);
  const source = w.add("a.jpg", await noiseJpeg(800, 400));
  const name = await emailCopy(source, w.out);
  const expected = await sharp(source).jpeg({ quality: 80 }).toBuffer();
  assert.deepEqual(fs.readFileSync(path.join(w.out, name)), expected);
});

test("copy names hash the settings version and the original's bytes", () => {
  const hash = crypto.createHash("sha256").update("email-copy-v1\nabc").digest("hex").slice(0, 8);
  assert.equal(copyBaseName("my.photo.png", Buffer.from("abc")), `my.photo-email-${hash}`);
});

test("small, animated and incompressible originals keep their link", async (t) => {
  const w = workspace(t);
  w.add("small.png", await flat(1200, 50).png().toBuffer());
  w.add("moving.gif", await animated("gif"));
  w.add("moving.webp", await animated("webp"));
  w.add("squeezed.jpg", await noiseJpeg(1000, 1000, 20));
  assert.ok(fs.statSync(path.join(w.sourceDir, "squeezed.jpg")).size > 100_000);
  assert.ok(fs.statSync(path.join(w.sourceDir, "moving.gif")).size > 100_000);
  const names = ["small.png", "moving.gif", "moving.webp", "squeezed.jpg"];
  const html = await w.convert(names.map((n) => `![](${n})`).join("\n\n"));
  for (const n of names) assert.ok(html.includes(`src="${SITE}/post/${n}"`), n);
  assert.deepEqual([w.written(), w.warnings], [[], []]);
});

test("the size limit is 100,000 bytes and the width limit 1200 px; copies are never wider", async (t) => {
  const w = workspace(t);
  const png = await flat(600, 50).png().toBuffer();
  assert.equal(await emailCopy(w.add("at.png", padPng(png, 100_000)), w.out), null);
  const over = await emailCopy(w.add("over.png", padPng(png, 100_001)), w.out);
  assert.match(over, COPY);
  assert.equal((await sharp(path.join(w.out, over)).metadata()).width, 600);

  assert.equal(await emailCopy(w.add("w1200.jpg", await noiseJpeg(1200, 20)), w.out), null);
  const wide = await emailCopy(w.add("w1201.jpg", await noiseJpeg(1201, 20)), w.out);
  assert.equal((await sharp(path.join(w.out, wide)).metadata()).width, 1200);
});

test("real transparency gives a PNG; an opaque alpha channel counts as opaque", async (t) => {
  const w = workspace(t);
  const clear = await emailCopy(w.add("clear.png", await withAlpha(1500, 100, 0).png().toBuffer()), w.out);
  assert.match(clear, /\.png$/);
  assert.equal((await sharp(path.join(w.out, clear)).stats()).isOpaque, false);
  // Noise is far smaller as a JPEG, so only transparency can have kept the first one a PNG.
  const opaque = await emailCopy(w.add("opaque.png", await withAlpha(1500, 100, 255).png().toBuffer()), w.out);
  assert.match(opaque, /\.jpg$/);
});

test("an opaque PNG or still GIF gets the smaller of the two formats", async (t) => {
  const w = workspace(t);
  const diagram = padPng(await flat(1500, 400).png().toBuffer(), 110_000);
  assert.match(await emailCopy(w.add("diagram.png", diagram), w.out), /\.png$/);
  assert.match(await emailCopy(w.add("photo.png", await noiseImage(1500, 200).png().toBuffer()), w.out), /\.jpg$/);
  assert.match(await emailCopy(w.add("still.gif", await noiseImage(1500, 200).gif().toBuffer()), w.out), /\.jpg$/);
});

test("a still WebP always gets a copy, even a small one that grows", async (t) => {
  const w = workspace(t);
  const opaque = w.add("a.webp", await noiseImage(300, 300).webp({ quality: 5 }).toBuffer());
  const name = await emailCopy(opaque, w.out);
  assert.match(name, /\.jpg$/);
  assert.ok(fs.statSync(path.join(w.out, name)).size > fs.statSync(opaque).size);
  assert.match(await emailCopy(w.add("b.webp", await withAlpha(30, 30, 0).webp({ lossless: true }).toBuffer()), w.out), /\.png$/);
});

test("EXIF orientation is applied, and the width limit is on the upright width", async (t) => {
  const w = workspace(t);
  const sideways = await noiseImage(1600, 800).jpeg({ quality: 95 }).withMetadata({ orientation: 6 }).toBuffer();
  const name = await emailCopy(w.add("phone.jpg", sideways), w.out);
  const meta = await sharp(path.join(w.out, name)).metadata();
  assert.deepEqual([meta.width, meta.height, meta.orientation], [800, 1600, undefined]);
  // 1300 px wide as stored but 20 px wide upright: small enough as it is.
  const strip = await noiseImage(1300, 20).jpeg().withMetadata({ orientation: 6 }).toBuffer();
  assert.equal(await emailCopy(w.add("strip.jpg", strip), w.out), null);
});

test("a second run reuses the copy; a changed original gets a new one and the old stays", async (t) => {
  const w = workspace(t);
  const first = await noiseJpeg(1500, 200);
  w.add("a.jpg", first);
  fs.mkdirSync(w.out);
  fs.writeFileSync(path.join(w.out, "a.jpg"), first);
  const html = await w.convert("![](a.jpg)");
  const copy = w.written().find((n) => COPY.test(n));
  // Different contents under the same name prove the second run doesn't write it again.
  fs.writeFileSync(path.join(w.out, copy), "marker");
  assert.equal(await w.convert("![](a.jpg)"), html);
  assert.equal(fs.readFileSync(path.join(w.out, copy), "utf8"), "marker");

  const second = await noiseJpeg(1600, 200);
  w.add("a.jpg", second);
  const changed = await w.convert("![](a.jpg)");
  assert.notEqual(changed, html);
  assert.equal(w.written().length, 3);
  assert.equal(fs.readFileSync(path.join(w.out, copy), "utf8"), "marker");
  assert.deepEqual(fs.readFileSync(path.join(w.sourceDir, "a.jpg")), second);
  assert.deepEqual(fs.readFileSync(path.join(w.out, "a.jpg")), first);
});

test("an existing copy with the other extension is reused", async (t) => {
  const w = workspace(t);
  const bytes = await noiseJpeg(1500, 100);
  const png = `${copyBaseName("a.jpg", bytes)}.png`;
  fs.mkdirSync(w.out);
  fs.writeFileSync(path.join(w.out, png), "marker");
  assert.equal(await emailCopy(w.add("a.jpg", bytes), w.out), png);
  assert.deepEqual(w.written(), [png]);
});

test("every way of writing an image resolves to its copy", async (t) => {
  const w = workspace(t);
  const bytes = await noiseJpeg(1300, 100);
  for (const n of ["a.jpg", "b.jpg", "c.jpg", "d.jpg", "my photo.jpg", "x&y.jpg"]) w.add(n, bytes);
  const html = await w.convert(
    [
      "import a from './a.jpg'",
      '<Image src={a} alt="1" />',
      '![2](b.jpg "title")',
      '<img src="c.jpg" alt="3" />',
      "<img alt='4' src='d.jpg' />",
      "![5](./b.jpg)",
      "![6](my%20photo.jpg)",
      "![7](x&y.jpg)",
    ].join("\n\n")
  );
  const hash = copyBaseName("a", bytes).slice(2);
  const srcs = [...html.matchAll(/<img[^>]*?src="([^"]*)"/g)].map((m) => m[1]);
  assert.deepEqual(srcs, ["a", "b", "c", "d", "b", "my%20photo", "x%26y"].map((n) => `${SITE}/post/${n}-${hash}.jpg`));
  assert.match(html, /<img alt='4' src="/);
  assert.equal(w.written().length, 6);
  assert.deepEqual(w.warnings, []);
});

test("an image only in public/, or another post's, gets its copy beside the original", async (t) => {
  const w = workspace(t);
  const other = path.join(w.publicDir, "other");
  fs.mkdirSync(other);
  fs.writeFileSync(path.join(other, "a.jpg"), await noiseJpeg(1300, 100));
  const html = await w.convert(`<img src="${SITE}/other/a.jpg" />`);
  assert.match(html, /src="https:\/\/www\.rubick\.com\/other\/a-email-[0-9a-f]{8}\.jpg"/);
  assert.equal(fs.readdirSync(other).length, 2);
  assert.deepEqual(w.written(), []);
});

test("SVG, remote and table images are left alone, without a warning", async (t) => {
  const w = workspace(t);
  const big = await noiseImage(1300, 100).png().toBuffer();
  w.add("kit-table-1.png", big);
  w.add("drawing.svg", '<svg xmlns="http://www.w3.org/2000/svg" width="2000" height="9"/>');
  const srcs = [`${SITE}/post/kit-table-1.png`, `${SITE}/post/drawing.svg`, "https://imgs.xkcd.com/comics/a.png"];
  const html = await w.convert(srcs.map((s) => `<img src="${s}" />`).join("\n"));
  for (const s of srcs) assert.ok(html.includes(`<img src="${s}" />`), s);
  assert.deepEqual([w.written(), w.warnings], [[], []]);
});

test("a missing or unreadable image keeps its link and prints a warning", async (t) => {
  const w = workspace(t);
  w.add("broken.jpg", "not an image");
  w.add("cut.jpg", (await noiseJpeg(1500, 300)).subarray(0, 120_000));
  const html = await w.convert("![](gone.png)\n\n![](broken.jpg)\n\n![](cut.jpg)");
  for (const n of ["gone.png", "broken.jpg", "cut.jpg"]) assert.ok(html.includes(`src="${SITE}/post/${n}"`), n);
  assert.equal(w.warnings.length, 3);
  assert.match(w.warnings[0], /No email-sized copy of post\/gone\.png, so the email links the original: no such file/);
  assert.match(w.warnings[1], /post\/broken\.jpg/);
  assert.match(w.warnings[2], /post\/cut\.jpg/);
  assert.deepEqual(w.written(), []);
});

test("a failed write leaves no partial file behind", async (t) => {
  const w = workspace(t);
  const bytes = await noiseJpeg(1500, 100);
  t.mock.method(fs, "renameSync", () => {
    throw new Error("disk full");
  });
  await assert.rejects(emailCopy(w.add("a.jpg", bytes), w.out), /disk full/);
  assert.deepEqual(w.written(), []);
});

test("isAnimatedPng: only an acTL chunk before the image data counts", () => {
  const chunk = (type, size = 0) => {
    const b = Buffer.alloc(12 + size);
    b.writeUInt32BE(size);
    b.write(type, 4, "latin1");
    return b;
  };
  const png = (...chunks) => Buffer.concat([Buffer.alloc(8), ...chunks]);
  assert.equal(isAnimatedPng(png(chunk("IHDR", 13), chunk("acTL", 8), chunk("IDAT"))), true);
  assert.equal(isAnimatedPng(png(chunk("IHDR", 13), chunk("IDAT"), chunk("acTL", 8))), false);
  assert.equal(isAnimatedPng(png(chunk("IHDR", 13))), false);
  assert.equal(isAnimatedPng(Buffer.alloc(0)), false);
});

test("an animated PNG keeps its link", async (t) => {
  const w = workspace(t);
  const png = await noiseImage(1300, 100).png().toBuffer();
  const data = Buffer.from("acTL\0\0\0\x01\0\0\0\0", "latin1");
  const length = Buffer.from([0, 0, 0, 8]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(zlib.crc32(data));
  const apng = Buffer.concat([png.subarray(0, 33), length, data, crc, png.subarray(33)]);
  assert.equal(await emailCopy(w.add("a.png", apng), w.out), null);
  assert.match(await emailCopy(w.add("b.png", png), w.out), COPY);
});

test("linkEmailCopies leaves HTML without images as it is", async () => {
  assert.equal(await linkEmailCopies("<p>hi</p>", {}), "<p>hi</p>");
});
