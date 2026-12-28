# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

This repository is an Astro blog for https://www.rubick.com, deployed on Netlify
(Node 22; `package.json` engines requires `>=22.12.0`). It was migrated from Gatsby, which
has been removed; legacy Gatsby URLs are handled by 301s in `public/_redirects`.

## Build and Development

- **Dev server**: `npm run dev` (runs at `localhost:4321`)
  - Automatically copies post images from `src/content/posts/` to `public/` before starting
- **Build**: `npm run build`
  - Copies images, builds the site to `dist/`, generates search index with Pagefind, then
    checks size budgets (see "Size and performance budgets"); over budget fails the build
- **Preview**: `npm run preview` (preview production build)
- **Duplication check**: `npm run dupes` runs jscpd (`.jscpd.json`: `scripts/`, `src/`,
  `netlify/` code incl. `.astro`; post/email content excluded) and fails only on clones missing
  from `.jscpd-baseline.json`, marked `[NEW]` in the output (56 pre-existing clones are
  baselined, Nov 2026). Fix a new clone, or accept it with `npm run dupes:update` and say why in
  the commit; removing clones and updating also shrinks the baseline.

#### Image Processing Scripts
- **Incremental build** (default): `npm run copy-images`
  - Skips existing images for faster builds (generated WebP files are checked in)
- **Force regeneration**: `npm run copy-images:force`
  - Regenerates all images even if they exist
- **Clean old images**: `npm run images:clean` or `npm run copy-images:clean`
  - Removes directories for deleted posts (safely checks for WebP files)
  - `public/kit-images/` is a protected directory (see Kit Email Sync) and is never treated as a stale post directory

#### Kit Email Sync (`scripts/kit-fetch-sequence.js`)
Pulls emails from a Kit (kit.com) sequence via the v4 API into per-email Markdown
under `src/content/kit-sequence-<id>/`. The inverse push is `scripts/kit-push-email.js` (one
file) or `scripts/kit-push-sequence.js <folder> [--dry-run] [--force] [--yes]` (every changed
or never-pushed file in a sequence folder, with progress, one confirmation, and a per-email
summary of subject/content/schedule changes). Both send subject, preview text, content and
the schedule (`delayValue`/`delayUnit`/`sendDays` → `delay_value`/`delay_unit`/`send_days`),
never position; they back up each remote email to `scripts/kit-backups/` first. Shared steps
live in `scripts/lib/kit-push-run.js`.
- **Fetch a whole sequence**: `source .env && node scripts/kit-fetch-sequence.js [sequenceId]`
- **Refresh one email in place**: `node scripts/kit-fetch-sequence.js <path/to/index.md>`
  (sequence + email id come from the file's own frontmatter; the folder is not renamed)
- **Flags**: `--dry-run` (no writes), `--prune` (remove orphan folders), `--expand-snippets`
  (inline `{{ snippet.* }}` Liquid tags — one-way), `--no-mirror-images` (leave external images remote)
- **Frontmatter**: fetch preserves the push-side keys `kitSyncHash` / `kitSyncedAt`; all other
  fields are rebuilt from the Kit API on each fetch
- **Mirrored images**: external (non-rubick.com) images are downloaded into
  `public/kit-images/<seq>/` (checked in, served at `https://www.rubick.com/kit-images/<seq>/...`)
  and the Markdown refs rewritten. SVGs are left remote (same-origin script risk).
  This directory is append-only — orphaned images are **not** auto-pruned; clean it manually if needed.

#### Blog posts to Kit (`scripts/kit-sync.js`)
Pushes blog posts to their Kit sequence emails through the v4 API (it used to copy HTML to the
clipboard for pasting). `node scripts/kit-sync.js [--dry-run] [--publish] [--force] [--post <slug>] [--yes]`.
- **Mapping**: `kitEmails: "<sequenceId>/<emailId>[, ...]"` in post frontmatter (replaces
  `kitEditUrls`). Each run indexes Kit and adds ids it finds: an email belongs to the post its
  first paragraph's share link names (`scripts/lib/kit-post-index.js`). Slugs are cached per
  email id in `scripts/.kit-email-index.json` (gitignored; delete it to rescan). Sequences with
  a local `kit-sequence-<id>/` folder (hand-written, pushed by `kit-push-sequence.js`) and
  test/ZZ sequences aren't scanned.
- **What it does**: records found ids (one confirmation), then pushes posts whose `kitSyncHash`
  is out of date: backs up each email to `scripts/kit-backups/`, shows the change, and after
  one confirmation PUTs **content only** (subject, preview text and schedule stay as Kit has
  them). Then it offers each post with no email as a new draft at the end of "Engineering
  leadership weekly" (sequence 1031459), scheduled like its last email: `[y]es`, `[n]o` (holds
  back later new posts, which would land ahead of it), `[x]` sets `kitExclude: true`.
- **Publishing**: Kit keeps a content change to a published email as an unpublished change
  until `--publish` sends `published: true`. To publish a change already pushed:
  `--publish --force --post <slug>`. `--publish` is refused while any local image the email links
  to (table PNG, email copy or kept original) is uncommitted or unpushed; without it that only
  warns. The check asks git, not the site: after pushing, wait for the deploy before publishing.
- **Email image copies**: conversion (dry runs too) links large images as
  `public/<slug>/<name>-email-<hash8>.jpg|png`, at most 1200 px wide, and writes the ones that
  don't exist yet; commit and push them. Kept as they are: images up to 100 KB and 1200 px wide,
  animations, SVGs, remote images, table PNGs, and any whose copy wouldn't be smaller. A changed
  original gets a new copy name. Never delete, rename or overwrite an original or an old copy:
  sent emails link to them. Logic: `scripts/lib/email-image-copy.js`.
- **Heavy emails**: a conversion warns, without blocking, when the local images one email links
  to total over 500 KB. `node scripts/kit-email-image-report.js [--backups <dir>]` lists every
  email's image total from the newest `*-outgoing.html` in `scripts/kit-backups/` (what was last
  sent to Kit or staged by a dry run, not what a conversion would give now). 1 KB is 1000 bytes.
- **Redoing one post**: emails pushed before the copies existed keep their original links until the
  post is edited or forced with `node scripts/kit-sync.js --post <slug> --force`. `--post` matches
  any slug containing the text, so add `--dry-run` first and check which posts it selects.
- **Hash**: md5 of the file without the Kit bookkeeping lines, prefixed with `SYNC_FORMAT` in
  `scripts/lib/kit-sync-run.js`; bump that when `kit-mdx-to-html.js` output changes and every
  post should become due (the email image copies deliberately didn't). Hashes the clipboard version wrote still count as in sync.

#### Agent readiness (Markdown, llms.txt, robots.txt, JSON-LD)
- **Markdown twins**: `scripts/build-agent-files.js` runs after `astro build` and writes
  `dist/<page>/index.md` next to every page (HTML -> Markdown via turndown), adds a
  `<link rel="alternate" type="text/markdown">` to each page, and generates `dist/llms.txt`
  and `dist/404.md`. Nothing is checked in; it is all regenerated per build.
- **Content negotiation**: `netlify/edge-functions/agent-negotiation.js` serves the twin for
  `Accept: text/markdown` (with `Vary: Accept`) and a Markdown 404 for missing pages. Logic
  lives in `scripts/lib/agent-edge.js` + `scripts/lib/accept.js` (unit-tested). The edge bundle
  must stay dependency-free: import only `accept.js` and `agent-paths.js` from it, never
  `agent-markdown.js` (pulls in turndown).
  - **Routing is in `netlify.toml`, not inline**, and is gated so ordinary page views never
    invoke the function (it ran on every page view until Oct 2026 and inflated edge-function
    usage and bandwidth). It runs only when `Accept` names `text/markdown`, plus for direct
    `*.md` requests. HTML pages therefore carry no `Vary: Accept`. Do not add an inline
    `config` export: Netlify merges it over the TOML declarations.
    `scripts/lib/edge-config.test.js` checks the routing.
- **robots.txt** is static in `public/robots.txt`; **JSON-LD** comes from `scripts/lib/json-ld.js`
  via BaseLayout's `jsonLd` prop (homepage: Person/Organization/WebSite; posts: BlogPosting).
- Check locally: `curl -s -H "Accept: text/markdown" https://www.rubick.com/<slug>/`

## Mutation testing (runs nightly)

`npm run test:mutation` runs StrykerJS (`stryker.conf.json`) over the pure logic in `scripts/lib`
(the Astro site is out of scope). Reports go to gitignored `reports/mutation/` (work from
`mutation.json`); the sandbox is `.stryker-tmp/`. ~16½ min cold; `incremental` makes a re-run
after a small change cheap, so prefer a plain run over `--mutate <file>` (which overwrites
`mutation.json` with a partial score). Delete `reports/stryker-incremental.json` for a cold run
before quoting a number. Runs nightly on main (`klod nightly`), never before a commit or merge.
- **Runner**: `@stryker-mutator/tap-runner`. node:test files run directly emit TAP, and the tap
  runner keeps per-test coverage at test-*file* granularity, so a mutant re-runs only the files
  that reach it. (The `command` runner can't do per-test coverage and would run the whole suite
  per mutant.)
- **Subprocess tests** (git repos for the commit hook, CLI smoke tests, a fake `claude`) carry
  `[subprocess]` in their test name and are skipped via `--test-skip-pattern`. Tag any new test
  that spawns a process the same way. `npm test` still runs them.
- **Never reaches the outside world**: always run through `scripts/mutation/run.sh` (the npm
  script), not `npx stryker`. It runs with `env -i` (no Kit/Netlify/Bluesky/LinkedIn tokens), a
  throwaway `HOME`, and `scripts/mutation/net-guard.mjs` preloaded via `NODE_OPTIONS` (also into
  spawned CLIs) so any non-loopback fetch/http/https request throws. `.env`, Kit session/backup
  files, build output and images are kept out of the sandbox. Nothing in it pushes or deploys.
- **Excluded from `mutate`** (see the config comment): `kit-api.js`, `report-error.js`,
  `json-state.js`, `ask-yes-no.js` (I/O adapters) and every top-level `scripts/*.js` (CLI entry
  points calling Kit, Bluesky, LinkedIn, Netlify, Lighthouse, Playwright).

**Baseline (cold run, 2026-11-30, 25 files, 3,595 mutants: 81.21% total).** Compare per file,
never the total across a changed list. Survivors = survived + no coverage.

| File | Score | Survivors | | File | Score | Survivors |
|---|---|---|---|---|---|---|
| accept.js | 97.50 | 3 | | kit-push-lib.js | 86.02 | 13 |
| agent-edge.js | 99.23 | 1 | | kit-push-run.js | 79.53 | 52 |
| agent-markdown.js | 76.11 | 70 | | kit-schedule-guard.js | 100.00 | 0 |
| agent-paths.js | 100.00 | 0 | | kit-sync-run.js | 78.34 | 115 |
| availability.js | 92.31 | 1 | | perf-budget.js | 85.53 | 23 |
| blog-post-day.js | 87.50 | 9 | | podcast-day.js | 100.00 | 0 |
| budgets.js | 79.00 | 42 | | podcast-feed.js | 88.89 | 2 |
| cost-gate.js | 62.69 | 100 | | publish-dates.js | 95.38 | 3 |
| extract-content-lib.js | 83.92 | 41 | | remark-lcp-image.js | 66.37 | 38 |
| frontmatter.js | 100.00 | 0 | | spotify-embed.js | 89.61 | 8 |
| json-ld.js | 100.00 | 0 | | text-limits.js | 53.91 | 59 |
| kit-fetch-lib.js | 79.91 | 44 | | usage-watch.js | 87.70 | 30 |
| kit-post-index.js | 84.17 | 22 | | | | |

lazy-scripts.js (added Dec 2026) measured 2026-12-05, incremental run: 100.00, 44 mutants, 0
survivors.

feed-html.js (81.82, 4 survivors, three of them variants of the import-stripping regex) and
post-urls.js (98.48, 1 survivor: the import regex's `^`) added and measured 2026-12-25.

perf-budget.js and usage-watch.js re-measured 2026-11-30 after `planPerfRun`/`sameLocalDay`
(both fully killed); perf-budget's survivors are in `summarize`, `median`, `assessPerf` and the
`staleAlerts` date slice.

11 timeouts (agent-markdown 2, extract-content-lib 3, kit-post-index 4, text-limits 2) count as
kills. 2 errors in text-limits.js: emptying `new Intl.Segmenter('en', ...)` throws at module load.

Notable survivors, not yet fixed:
- **cost-gate.js**: most `PATH_RULES` regexes (lines 13-23) and the `CODE`/`STYLE`/`PAGES`
  extension patterns survive anchor/char-class mutations; 13 no-coverage mutants are reached only
  by the `[subprocess]` hook tests.
- **text-limits.js**: the abbreviation list (lines 21-25) is barely exercised, and the
  sentence-boundary regex and abbreviation check (lines 60-70) and the Bluesky limit checks
  (lines 48, 89) survive boundary mutations.
- **remark-lcp-image.js**: the guard on line 94 and the `NON_RENDERING` node types survive.
- **kit-sync-run.js**: 115 survivors, incl. the `STATE_LINE`/`kitSyncHash` regexes (lines 34,
  49) and the frontmatter guard on line 67.
- **usage-watch.js**: the bandwidth projection check (`latest.included > 0`, `>` vs `>=`).

## Scheduled posts

A post whose directory date (`YYYY-MM-DD--slug`) is after today in Portland is left out of the
production build: no page, listing, tag, RSS item, sitemap entry, Markdown twin or search entry.
`npm run dev` still shows it. All pages get posts from `getPublishedPosts()` in
`src/utils/posts.ts` (never `getCollection("posts")` directly); the date rules are in
`scripts/lib/publish-dates.js`. Create one with `node scripts/new-post.js <slug> 2026-12-01`, and
push it to master before its date.
- **Social queues**: `extract-to-bluesky.js` / `extract-to-linkedin.js` skip extracts whose file
  date is in the future (`liveQueue`), so running `extract-content.js` early is safe.
- **Go-live job**: `scripts/blog-post-day.js` runs daily at 6:00 AM via launchd
  (`com.jade.blog-post-day`; plist in `scripts/`, under job-wrapper). When a post's date has
  arrived since its last run (catching up days the Mac was off), it POSTs `NETLIFY_BUILD_HOOK`
  (`.env`; the hook is "scheduled-posts" in Netlify), waits up to 25 min for the page to return
  200, then posts "New post: <title>" to Bluesky and LinkedIn. Every post dated on or after the
  job's first run (Nov 14 2026) is announced once per platform, scheduled or not; a failed
  platform is retried daily. It fails if a post is scheduled and the hook is unset, or a due
  page never goes live (not pushed?). State: `~/Library/Application Support/blog-post-day/`;
  log: `~/Library/Logs/blog-post-day.log`. `--dry-run`, `--today YYYY-MM-DD`, `--no-announce`.
- **Podcast episodes**: `/decoding-leadership/` reads the Anchor/Spotify RSS feed at build time,
  and Spotify keeps a scheduled episode out of the feed until release. `scripts/podcast-day.js`
  runs hourly via launchd (`com.jade.podcast-day`, plist in `ops`, under job-wrapper): when a feed
  episode's link isn't on the live page, it POSTs `NETLIFY_BUILD_HOOK`. Nothing to schedule by
  hand. A build that doesn't bring the episode in is retried hourly (max 3 builds) and reported.
  Logic: `scripts/lib/podcast-day.js`. State: `~/Library/Application Support/podcast-day/`; log:
  `~/Library/Logs/podcast-day.log`. `--dry-run`.
- **Not hidden**: images copied to `public/<slug>/` (served at guessable URLs once pushed), and
  Kit emails, which are pushed by hand.
- **Kit guard**: Kit can send an email as soon as it's in a sequence, and a post goes live only
  at some point on its date, so `kit-sync.js` refuses a post, and `kit-sync.js` / `kit-push-*.js`
  refuse anything linking to a post, until the day after the post's date in Portland (`--force`
  doesn't override). `kit-sync.js` also refuses a new post while an earlier post in the same Kit
  sequence is unsynced, since it would land ahead of it. Rules: `scripts/lib/kit-schedule-guard.js`
  and `syncPlan` in `scripts/lib/kit-sync-run.js`.
- Multi-post scheduling (build/RSS, social queues, go-live job) is covered end to end by
  `scripts/lib/scheduled-posts.test.js`.

## Cost gate (commit-msg hook)

`.githooks/commit-msg` (installed by `npm install` via the `prepare` script, which sets
`core.hooksPath`; a test fails if it isn't) blocks commits that may add cost (bandwidth,
function invocations, load time) unless the message has a `Cost:` line of at least three words
saying what it costs and whether that is accepted or fixed, e.g. `Cost: none; comment-only
change`. Rules live in `scripts/lib/cost-gate.js`:
- **Paths**: `netlify/edge-functions/`, `netlify/functions/`, the edge logic
  (`scripts/lib/agent-edge.js`, `agent-paths.js`, `accept.js`), `src/middleware*`,
  `netlify.toml`, `public/_headers`, `public/robots.txt`, `astro.config.*`,
  `scripts/build-agent-files.js`, and the gate itself.
- **Added lines**: third-party `<script src>`, `<link href>`/`@import url()`, `<iframe>` (posts
  included), `client:*` islands, `prerender = false`, 200 rewrites in `public/_redirects`.
  Caching headers (`Vary`/`Cache-Control` assignments in code) count when added or removed.
- **Size and deps**: files over 1 MB or over 5 MB in total under `public/`/`src/`; runtime
  `dependencies` changes in `package.json` (not devDependencies).
- Replayed over the 100 commits before it, about 12 would have needed a `Cost:` line.
- Gaps: merges are skipped; `--amend`, reword and squash see only newly staged changes, so a
  risky change committed with a throwaway message and amended later is never gated.
  `git commit --no-verify` bypasses.

## Size and performance budgets

`budgets.json` holds the limits; changing it trips the cost gate, so raising a budget needs a
`Cost:` line.
- **Size (every build, incl. Netlify)**: `scripts/check-budgets.js` measures key pages (`/`,
  `/about/`, `/posts/`, `/newsletter/`, `/completed-staff-work/`; `KEY_PAGES` in
  `scripts/lib/budgets.js`): HTML, CSS, JS, eager-image bytes and third-party origins; plus files
  and non-image bytes per HTML page site-wide (a Markdown twin per page, as on Oct 2 2026, breaks
  both). Raw bytes from regex parsing: a regression tripwire, not a performance measurement.
  Budgets are measured +10% with absolute floors (HTML 8 KB, CSS/JS 2 KB, eager images 150 KB)
  so a new post's cover or blurb on a listing page doesn't fail a deploy; third-party origins are
  exact. Every build prints measured/budget per metric. Over budget fails the build and prints
  how to fix, accept (`npm run budgets:update` after the build, commit with a `Cost:` line) or
  deploy anyway (`BUDGETS_WARN_ONLY=1` in Netlify's environment; the daily watch alerts while it
  stays set).
- **Lighthouse (local, daily)**: `scripts/perf-check.js` runs `lighthouse@13.5.0` via npx
  (needs Chrome; not a site dependency) 3 times each on `/` and `/completed-staff-work/` in
  production and compares medians with the `lighthouse` section. Laptop runs are noisy (the
  homepage measured 0.96 and 0.87 an hour apart), so score/LCP/TBT/CLS budgets are wide (score
  -0.1, LCP x1.4, TBT x1.5+200 ms, CLS +0.1) and must breach two runs in a row; page weight (+10%)
  alerts at once. Failed runs are dropped (the log says why); a page with none makes the check
  incomplete (usually an overloaded Mac, Dec 22 2026): the job's next run that day tries again,
  its timings are ignored, and it alerts as unavailable only on a second incomplete run in a row
  (`finishPerfRun`). A run in a
  Power Nap dark wake (lid shut; `pmset -g systemstate` lacks Graphics) skips Lighthouse: it timed
  out there (Oct 23 2026). The job fires hourly from 08:30 to 21:30 so one run lands in full wake, and
  Lighthouse runs until one of those has measured every page that local day (`planPerfRun`). It alerts only after 3
  days with no complete run (`lastRun` in `perf-state.json`). The daily job
  below runs it, so it happens without anyone remembering. On demand: `npm run perf`
  (`-- --base http://localhost:4321` for a preview). Budgets are a ratchet and never tighten by
  themselves: after a deliberate speed-up, run `npm run perf:update` (and `npm run
  budgets:update`) to lock it in.
- Not covered: client memory use (Lighthouse doesn't measure it; JS bytes are the proxy).

## Production cost watch (daily)

`scripts/usage-watch.sh` runs hourly from 08:30 to 21:30 via launchd
(`com.jade.rubick-usage-watch`; the plist is in Jade's private `ops` repo, like the other launchd
jobs) under job-wrapper. It runs `scripts/usage-watch.js` and the Lighthouse check above, each of
which does its work once a local day (`lastCheck`/`lastRun` in state) and exits early on later
runs, so a flapping alert isn't re-notified within the day. It notifies on:
- **Headers (the real detector for per-request function overhead)**: probes `/`, `/about/`,
  `/posts/`, `/tags/`, `/wiki/`, `/newsletter/` and the newest post. Alerts on `Vary: Accept` on
  a page view (the Oct 2026 signature), a missing Netlify `cache-status` (a function generated
  the page; a pass-through function keeps it, so only the Vary check sees that kind), broken
  Markdown negotiation, non-200s (a Cloudflare bot challenge would show here) or failed requests.
  Also alerts while `BUDGETS_WARN_ONLY` is set in Netlify's environment.
- **Bandwidth (crawler surges, heavier pages)**: Netlify's API exposes only cumulative account
  bandwidth per billing period (`NETLIFY_AUTH_TOKEN` in `.env`), not function invocations. Daily
  rates over windows of 20h+; alerts when a day exceeds 2x the 14-day median (needs 3 prior
  days, and over 0.5 GB/day), when the last week's median rate projects past 80% of the
  allowance, or when Netlify's data is over 3 days old. A sustained jump stops counting as a
  spike once it becomes the median (about a week); the projection alert carries it from there.
- Standing alerts repeat every 3 days. State: `~/Library/Application Support/rubick-usage-watch/`
  (a corrupt file is moved aside and reported); log: `~/Library/Logs/rubick-usage-watch.log`.
  Logic and thresholds: `scripts/lib/usage-watch.js`.

## Architecture

### Content Management
- **Blog posts**: Located in `src/content/posts/`
  - Directory naming: `YYYY-MM-DD--slug-name/index.mdx` (date prefix required)
  - Images stored alongside post content files
  - All images use Astro's native Image component for optimization
  - Content schema defined in `src/content/config.ts` (title, tags, cover, description, etc.)

- **Wiki pages**: Located in `src/content/wiki/`
  - Separate content collection with icon and description fields

### Routing
- **Dynamic post routes**: `src/pages/[...slug].astro` handles individual post pages
- **Paginated index**: `src/pages/[...page].astro` handles homepage pagination
- **Tag pages**: `src/pages/tags/` for tag-based filtering
- **Wiki routes**: `src/pages/wiki/` for wiki content

### Key Features
- **Search**: Pagefind integration (`npx pagefind --site dist` during build)
- **RSS**: Generated at `src/pages/rss.xml.ts` (newest 20 posts, full text); post bodies go through `scripts/lib/feed-html.js`.
  Images link the originals at `/<slug>/<file>` and links get the domain (`scripts/lib/post-urls.js`,
  shared with the Kit email converter), and a test over every real post fails if an image is lost or
  has no published file, or a link is relative.
- **Sitemap**: Automatic via `@astrojs/sitemap`
- **MDX support**: Uses `remarkSmartypants` for typography
- **Images**: Astro's native Image component for optimization and responsive images

### Styling
- **Fonts** are self-hosted from `src/assets/fonts/` (local provider in `astro.config.mjs`):
  fontsource's latin variable files trimmed by `scripts/build-fonts.py` (fontTools; run by hand,
  not by the build) to weights 400-700, Open Sans width pinned, and Newsreader split into
  `--font-family-display` (optical size 28-56, for 28 px and up; weight pinned at 500, the only
  weight it is drawn at). Quotes and leads use `--font-family-serif-text`, a system serif stack
  (Iowan Old Style, Palatino, Georgia), so posts download no serif (Dec 2026). That cut font bytes per page by about two thirds (Nov
  2026). A new weight, width or Newsreader size range means rerunning the script; compare
  before/after screenshots when you do.
- PostCSS with plugins: nested, preset-env
- Configuration in `postcss.config.cjs`
- Theme configuration in `src/theme/`

### Components
- **Spotify episodes**: use `<SpotifyEpisode src="<embed URL>" />` in MDX (no import;
  registered in `src/components/MDXComponents.jsx`), never a raw `<iframe>`. It renders a
  same-size placeholder with a link and mounts the player after `load`, once it is near the
  viewport, so the player's ~2.4 MB stays out of the LCP window. Old `podcasters.spotify.com`
  URLs are normalised to the final `creators.spotify.com/pod/profile/...` form (two redirects
  saved). Optional `title` and `height` (102 compact, 152 standard). URL logic and the email
  fallback (a link) are in `scripts/lib/spotify-embed.js`.
- **Third-party widget scripts** (Kit's `ck.5.js` on newsletter forms, Talkyard comments) are
  never `<script src>` tags: put `data-lazy-script="<url>"` on the widget's container and
  `scripts/lib/lazy-scripts.js` (wired in BaseLayout) adds the script after `load`, once the
  container is within 600px of the viewport or anything in it is focused or pressed. This keeps
  them out of the LCP window (Dec 2026). A Kit form without its script still submits as a POST.
- React components used via `@astrojs/react`
- Located in `src/components/`
- Astro layouts in `src/layouts/`

## Code Style Guidelines

- **Formatting**: 100 char line length, double quotes for strings (Prettier)
- **Linting**: ESLint with Google, Prettier, React recommended configs
- **Naming conventions**:
  - camelCase for variables and functions
  - PascalCase for React component names
- **TypeScript**: Used for some components (`.tsx` files) and config
- **Import order**: React, libraries, local components, styles
- **React patterns**: Prefer destructuring for props, follow JSX-a11y accessibility guidelines
- **Error handling**: console errors allowed but use sparingly

## Image Handling

### Content Images (in MDX posts)
- Use Astro's native Image component
- Import images at top of MDX file:
  ```mdx
  import { Image } from 'astro:assets';
  import myImage from './my-image.jpg';
  ```
- Use in content:
  ```mdx
  <Image src={myImage} alt="Descriptive alt text" width={800} />
  ```

### Width Control Classes
Available CSS classes for controlling image width:
- `img-30` - 30% width
- `img-50` - 50% width
- `img-60` - 60% width
- `img-75` - 75% width
- `img-80` - 80% width
- `img-meme` - 30% width with meme styling

Usage: `<Image src={img} alt="..." width={400} class="img-50" />`

### Cover Images (listing pages)
- Frontmatter format: `cover: ./image.jpg` (relative path with `./` prefix)
- Schema uses `image().optional()` for type-safe validation
- Listing pages use `getImage()` from `astro:assets` to generate optimized versions at build time
- Astro automatically handles WebP conversion and responsive image generation
- Files: `src/pages/[...page].astro`, `src/pages/posts/[...page].astro`, `src/pages/tags/[tag].astro`, `src/pages/about.astro`

### Static Page Images
- Course, newsletter, and podcast pages use Astro's Image component
- Images stored in `src/assets/` (rachel.png, sarah.png, decoding-leadership-6.png)
- Files: `src/pages/course.astro`, `src/pages/newsletter.astro`, `src/pages/decoding-leadership.astro`

## Important Notes

- Content image imports use relative paths: `import img from './image.png'`
- Site URL configured as `https://www.rubick.com` in `astro.config.mjs`
- Syntax highlighting via Shiki with `github-dark` theme
- No lint/format npm scripts are configured; Prettier/ESLint configs exist for editors only
- Redirects live in `public/_redirects` (plus `/courses/*` in `netlify.toml`); `/tag/*` -> `/tags/*` is a real 301 there, not an Astro redirect
