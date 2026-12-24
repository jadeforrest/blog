import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "fs";
import os from "os";
import path from "path";
import fc from "fast-check";
import {
  firstFileSize,
  formatKb,
  heavyEmailWarning,
  imageFiles,
  imageSrcs,
  localImage,
  localImages,
  mapImageSrcs,
  measureImages,
} from "./email-image-links.js";

const SITE = "https://www.rubick.com";
const img = (...srcs) => srcs.map((s) => `<img src="${s}">`).join("");

test("mapImageSrcs changes only the src it is told to, in either quote style", () => {
  const html = `<img alt="a" src="1.png" width="5"><IMG src='2.png'><img data-src="3.png"><a src="4.png">`;
  assert.deepEqual(imageSrcs(html + html), ["1.png", "2.png"]);
  assert.equal(mapImageSrcs(html, (s) => s), html);
  assert.equal(
    mapImageSrcs(html, (s) => `$&/${s}`),
    `<img alt="a" src="$&/1.png" width="5"><IMG src="$&/2.png"><img data-src="3.png"><a src="4.png">`
  );
});

test("localImage: rubick.com images, with ./ and encoding resolved", () => {
  const xy = { rel: "x/y.png", slug: "x", file: "y.png" };
  for (const src of [`${SITE}/x/y.png`, "http://rubick.com/x/y.png", "//www.rubick.com/x/./y.png", "https://WWW.rubick.com/x/y.png?v=1#z"]) {
    assert.deepEqual(localImage(src), xy, src);
  }
  assert.equal(localImage(`${SITE}/x/my%20pic.png`).file, "my pic.png");
  assert.equal(localImage(`${SITE}/x/my pic.png`).file, "my pic.png");
  assert.equal(localImage(`${SITE}/x/100%.png`).file, "100%.png");
  for (const amp of ["&amp;", "&#x26;", "&#38;"]) assert.equal(localImage(`${SITE}/x/a${amp}b.png`).file, "a&b.png");
  assert.deepEqual(localImage(`${SITE}/x/sub/y.png`), { rel: "x/sub/y.png", slug: "x", file: "sub/y.png" });
  assert.deepEqual(localImage(`${SITE}/top.png`), { rel: "top.png", slug: "", file: "top.png" });
});

test("localImage: null for external, relative and unusable links", () => {
  const others = [
    "https://imgs.xkcd.com/a.png", "https://notrubick.com/x/a.png", "https://rubick.com.evil.com/x/a.png",
    "x/a.png", "/x/a.png", "data:image/png;base64,AA", "https://", `${SITE}/x/`, SITE,
    `${SITE}/x/%2e%2e%2f%2e%2e%2fa.png`, `${SITE}/x/a%5Cb.png`, `${SITE}/x/a%00.png`,
  ];
  for (const src of others) assert.equal(localImage(src), null, src);
});

test("property: an encoded file name comes back, and no URL leads outside public/", () => {
  const name = fc.string({ minLength: 1, maxLength: 20, unit: "grapheme" }).filter((s) => !/[/\\\0]/.test(s) && !/^\.\.?$/.test(s));
  fc.assert(
    fc.property(name, (n) => assert.equal(localImage(`${SITE}/post/${encodeURIComponent(n)}`).file, n))
  );
  fc.assert(
    fc.property(fc.array(fc.constantFrom("..", ".", "%2e%2e", "%2f", "%5c", "a", "/", "//", "%", "&amp;")), (parts) => {
      const image = localImage(`${SITE}/${parts.join("")}`);
      return image === null || path.resolve("/public", image.rel).startsWith("/public/");
    })
  );
});

test("imageFiles: the published file, then the post's own for that post only", () => {
  const where = { publicDir: "pub", slug: "x", sourceDir: "src/x" };
  assert.deepEqual(imageFiles(localImage(`${SITE}/x/a.png`), where), ["pub/x/a.png", "src/x/a.png"]);
  assert.deepEqual(imageFiles(localImage(`${SITE}/y/a.png`), where), ["pub/y/a.png"]);
  assert.deepEqual(imageFiles(localImage(`${SITE}/a.png`), { ...where, slug: "" }), ["pub/a.png"]);
});

test("firstFileSize: the first file that exists, or null", (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "email-links-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const [none, a, b] = ["none", "a", "b"].map((n) => path.join(dir, n));
  fs.writeFileSync(a, "12345");
  fs.writeFileSync(b, "1");
  assert.equal(firstFileSize([none, a, b]), 5);
  assert.equal(firstFileSize([none]), null);
});

test("measureImages: distinct local files heaviest first; external ones aren't counted", () => {
  const sizes = { "x/a.png": 10, "x/b.png": 30, "x/empty.png": 0 };
  const html = img(`${SITE}/x/a.png`, `${SITE}/x/./a.png`, `${SITE}/x/b.png`, `${SITE}/x/gone.png`, `${SITE}/x/empty.png`, "https://e.com/big.png");
  assert.equal(localImages(html).length, 4);
  assert.deepEqual(measureImages(html, (i) => sizes[i.rel] ?? null), {
    bytes: 40,
    images: [{ rel: "x/b.png", bytes: 30 }, { rel: "x/a.png", bytes: 10 }, { rel: "x/empty.png", bytes: 0 }],
    missing: ["x/gone.png"],
  });
});

test("heavyEmailWarning: over 500,000 bytes only, naming the post and the three largest", () => {
  const images = [400_000, 90_000, 10_000, 1].map((bytes, i) => ({ rel: `x/${i}.png`, bytes }));
  assert.deepEqual(heavyEmailWarning({ bytes: 500_000, images }, "my-post"), []);
  assert.deepEqual(heavyEmailWarning({ bytes: 500_001, images }, "my-post"), [
    "\n  ⚠ The images in the email for my-post total 501 KB (over 500 KB). Largest:",
    "      400 KB  x/0.png",
    "      90 KB  x/1.png",
    "      10 KB  x/2.png",
  ]);
  assert.equal(formatKb(1), "1 KB");
});
