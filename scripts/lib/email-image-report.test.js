import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "fs";
import os from "os";
import path from "path";
import { spawnSync } from "child_process";
import { fileURLToPath } from "url";
import { buildReport, describeReport, newestBackups, summarize } from "./email-image-report.js";

const SITE = "https://www.rubick.com";
const share = (slug) => `<p>Share this link: <a href="${SITE}/${slug}/">${SITE}/${slug}/</a></p>`;
const img = (src) => `<img src="${src}" />`;

const BACKUPS = {
  "1-10-2026-11-01T10-00-00-000Z-outgoing.html": share("old") + img(`${SITE}/old/huge.png`),
  "1-10-2026-12-01T10-00-00-000Z-outgoing.html": share("light") + img(`${SITE}/light/a.png`),
  "1-10-2026-12-02T10-00-00-000Z.json": "{}",
  "1-11-2026-11-05T10-00-00-000Z-outgoing.html":
    share("heavy") + img(`${SITE}/heavy/b.png`) + img(`${SITE}/heavy/gone.png`) + img("https://e.com/x.png") + img("rel.png"),
  "2-10-2026-11-05T10-00-00-000Z-outgoing.html": "<p>Hi</p>" + img(`${SITE}/kit-images/2/c.png`),
  "2-12-2026-11-05T10-00-00-000Z-outgoing.html": "<p>No images</p>",
  "notes.txt": "",
};
const SIZES = { "old/huge.png": 9_000_000, "light/a.png": 100_000, "heavy/b.png": 600_000, "kit-images/2/c.png": 500_000 };
const report = (names = Object.keys(BACKUPS)) =>
  buildReport({ names, read: (n) => BACKUPS[n], sizeOf: (image) => SIZES[image.rel] ?? null });

test("newestBackups keeps each email's newest outgoing file, whatever the order", () => {
  const names = Object.keys(BACKUPS);
  const expected = { id: "1/10", stamp: "2026-12-01T10-00-00-000Z", name: "1-10-2026-12-01T10-00-00-000Z-outgoing.html" };
  for (const list of [names, [...names].reverse()]) {
    const newest = newestBackups(list);
    assert.equal(newest.length, 4);
    assert.deepEqual(newest.find((b) => b.id === "1/10"), expected);
  }
});

test("buildReport: heaviest first, labelled, with the average, median and count over 500 KB", () => {
  const { rows, average, median, heavy } = report();
  assert.deepEqual(rows.map((r) => [r.id, r.slug, r.bytes]), [
    ["1/11", "heavy", 600_000],
    ["2/10", null, 500_000],
    ["1/10", "light", 100_000],
    ["2/12", null, 0],
  ]);
  assert.deepEqual([average, median, heavy], [300_000, 300_000, 1]);
  assert.deepEqual(rows[0].unresolved, ["heavy/gone.png", "rel.png"]);
});

test("summarize: the middle of an odd count, ties in id order, and nothing at all", () => {
  const row = (id, bytes) => ({ id, bytes });
  const odd = summarize([row("b", 1), row("a", 1), row("c", 7)]);
  assert.deepEqual([odd.rows.map((r) => r.id), odd.median, odd.average], [["c", "a", "b"], 1, 3]);
  assert.deepEqual(summarize([]), { rows: [], average: 0, median: 0, heavy: 0 });
});

test("describeReport prints rows, totals and unresolved links", () => {
  assert.deepEqual(describeReport(report()), [
    "  600 KB  heavy (1/11)",
    "  500 KB  2/10",
    "  100 KB  light (1/10)",
    "    0 KB  2/12",
    "",
    "Emails: 4, average 300 KB, median 300 KB, over 500 KB: 1",
    "\nImage links with no local file (2, not counted):",
    "  heavy (1/11): heavy/gone.png",
    "  heavy (1/11): rel.png",
  ]);
  assert.equal(describeReport(report(["2-12-2026-11-05T10-00-00-000Z-outgoing.html"])).length, 3);
  assert.deepEqual(describeReport(report([])), ["No outgoing email backups found."]);
});

test("CLI: reports on a backup folder and says when there is none [subprocess]", (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "email-report-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  for (const [name, html] of Object.entries(BACKUPS)) fs.writeFileSync(path.join(dir, name), html);
  const script = fileURLToPath(new URL("../kit-email-image-report.js", import.meta.url));
  const run = (backups) => spawnSync(process.execPath, [script, "--backups", backups], { encoding: "utf8" });
  const { status, stdout } = run(dir);
  assert.equal(status, 0);
  assert.match(stdout, /Emails: 4, average/);
  assert.match(stdout, /heavy \(1\/11\): heavy\/gone\.png/);
  assert.match(run(path.join(dir, "none")).stdout, /No outgoing email backups found/);
});
