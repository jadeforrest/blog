import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "fs";
import path from "path";
import fc from "fast-check";
import { postToFeedHtml } from "./feed-html.js";
import { imageSrcs, localImage } from "./email-image-links.js";
import { absoluteImageSrcs, absoluteLinkHrefs, replaceImageComponents } from "./post-urls.js";

const BASE = "https://www.rubick.com/a-post";
const POSTS = "src/content/posts";
const IMPORTS = `import { Image } from 'astro:assets';\nimport cat from './cat.jpg';\n\n`;

test("an <Image> links the published file, whatever its attribute order", () => {
  const expected = `<img src="${BASE}/cat.jpg" alt="A cat" width="400" />`;
  for (const tag of [
    `<Image src={cat} alt="A cat" width={400} class="img-50" />`,
    `<Image\n  width={400}\n  alt='A cat'\n  src={cat}\n/>`,
    `<Image src={cat} alt="A cat" width="400"></Image>`,
  ]) {
    assert.equal(postToFeedHtml(`${IMPORTS}${tag}\n\nText`, "a-post").replace(/\n/g, ""), `${expected}<p>Text</p>`);
  }
});

test("alt text keeps apostrophes and escapes double quotes; missing alt and width are fine", () => {
  const convert = (tag) => replaceImageComponents(`${IMPORTS}${tag}`, "a-post").slice(IMPORTS.length);
  assert.equal(convert(`<Image src={cat} alt="Jade's cat" />`), `<img src="${BASE}/cat.jpg" alt="Jade's cat" />`);
  assert.equal(convert(`<Image src={cat} alt='A "cat"' />`), `<img src="${BASE}/cat.jpg" alt="A &quot;cat&quot;" />`);
  assert.equal(convert(`<Image src={cat} />`), `<img src="${BASE}/cat.jpg" alt="" />`);
});

test("an <Image> that names no imported file is dropped", () => {
  for (const src of ["dog", "Image", "constructor"]) {
    assert.equal(postToFeedHtml(`${IMPORTS}Before <Image src={${src}} alt="x" /> after`, "a-post"), "<p>Before  after</p>\n");
  }
  assert.equal(postToFeedHtml(`${IMPORTS}<Image alt="x" />`, "a-post"), "");
});

test("Markdown images get absolute URLs; external and root-relative ones are left alone", () => {
  assert.match(postToFeedHtml(`![x](cat.png "t")`, "a-post"), new RegExp(`src="${BASE}/cat.png"`));
  const kept = `<img src="https://imgs.xkcd.com/a.png"><img src="//x.com/b.png"><img src="/c/d.png"><img src="http://x.com/e.png">`;
  assert.equal(absoluteImageSrcs(kept, "a-post"), kept);
  assert.equal(absoluteImageSrcs(`<img src="a//b.png">`, "a-post"), `<img src="${BASE}/a//b.png">`);
  assert.match(postToFeedHtml(`Text\n\n<img src="https://imgs.xkcd.com/a.png" />`, "a-post"), /xkcd\.com\/a\.png/);
});

test("imports and other tags are removed, and their content stays", () => {
  const html = postToFeedHtml(`${IMPORTS}<Callout kind="x">Hello <span>there</span></Callout>`, "a-post");
  assert.equal(html, "<p>Hello there</p>\n");
});

test("imports are recognised with any spacing, quotes or semicolon, but not mid-sentence", () => {
  for (const line of [`import cat from "./cat.jpg"`, `import  cat  from  './cat.jpg';  `]) {
    assert.equal(
      postToFeedHtml(`${line}\n\n<Image src={cat} alt="" />`, "a-post").trim(),
      `<img src="${BASE}/cat.jpg" alt="" />`,
    );
  }
  assert.equal(postToFeedHtml("We import tea from 'China'", "a-post"), "<p>We import tea from &#39;China&#39;</p>\n");
});

test("links get the domain, or the post's folder; absolute, mail, phone and anchor links stay", () => {
  const html = postToFeedHtml("[a](/b/) [c](d.pdf)", "a-post");
  assert.equal(html, `<p><a href="https://www.rubick.com/b/">a</a> <a href="${BASE}/d.pdf">c</a></p>\n`);
  assert.equal(absoluteLinkHrefs(`<a class="x" href="/b/">`, "a-post"), `<a class="x" href="https://www.rubick.com/b/">`);
  assert.equal(absoluteLinkHrefs(`<a href="/b/#c">`, "a-post"), `<a href="https://www.rubick.com/b/#c">`);
  assert.equal(absoluteLinkHrefs(`<a href="a//b#c">`, "a-post"), `<a href="${BASE}/a//b#c">`);
  for (const href of ["https://x.com/", "http://x.com/", "//x.com/", "mailto:a@example.com", "tel:+15035550100", "#fn1"]) {
    assert.equal(absoluteLinkHrefs(`<a href="${href}">`, "a-post"), `<a href="${href}">`);
  }
});

test("property: every imported image ends up in the feed, in order, with an absolute URL", () => {
  const name = fc.stringMatching(/^[a-z][a-zA-Z0-9]{0,8}$/);
  const alt = fc.stringMatching(/^[a-zA-Z0-9 ',.-]{0,20}$/);
  const images = fc.uniqueArray(fc.record({ name, alt }), { selector: (i) => i.name, minLength: 1, maxLength: 8 });
  fc.assert(
    fc.property(images, (list) => {
      const imports = list.map((i) => `import ${i.name} from './${i.name}.png';`).join("\n");
      const body = list.map((i) => `Some text.\n\n<Image src={${i.name}} alt="${i.alt}" width={800} />`).join("\n\n");
      assert.deepEqual(
        imageSrcs(postToFeedHtml(`${imports}\n\n${body}`, "a-post")),
        list.map((i) => `${BASE}/${i.name}.png`),
      );
    }),
  );
});

const posts = fs.readdirSync(POSTS).flatMap((dir) => {
  const file = path.join(POSTS, dir, "index.mdx");
  const slug = dir.match(/^\d{4}-\d{2}-\d{2}--(.+)$/)?.[1];
  if (!slug || !fs.existsSync(file)) return [];
  return [{ dir, slug, body: fs.readFileSync(file, "utf8").replace(/^---\n[\s\S]*?\n---\n/, "") }];
});

test("every image in every real post reaches the feed with an absolute URL, and so does every link", () => {
  assert.ok(posts.length > 100);
  for (const { slug, body } of posts) {
    const written = body.match(/<Image\s|<img\s|!\[[^\]]*\]\(/g) ?? [];
    const html = postToFeedHtml(body, slug);
    assert.equal((html.match(/<img\b/g) ?? []).length, written.length, `${slug}: an image was lost`);
    for (const src of imageSrcs(html)) assert.match(src, /^https:\/\//, slug);
    for (const [, href] of html.matchAll(/<a\b[^>]*?\shref="([^"]*)"/g)) {
      assert.match(href, /^(https?:\/\/|mailto:|tel:|#)/, slug);
    }
  }
});

// The mutation sandbox leaves the images out (ignorePatterns in stryker.conf.json).
const PUBLISHED = /\.(jpg|jpeg|png|gif|webp)$/i; // what copy-post-images.js copies
const haveImages = posts.some(({ dir }) => fs.readdirSync(path.join(POSTS, dir)).some((f) => PUBLISHED.test(f)));

test("every site image the feed links is a file that gets published", { skip: !haveImages }, () => {
  for (const { dir, slug, body } of posts) {
    for (const image of imageSrcs(postToFeedHtml(body, slug)).map(localImage).filter(Boolean)) {
      assert.equal(image.slug, slug);
      assert.match(image.file, PUBLISHED);
      assert.ok(fs.existsSync(path.join(POSTS, dir, image.file)), `${slug}: no ${image.file}`);
    }
  }
});
