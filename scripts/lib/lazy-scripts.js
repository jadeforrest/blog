/**
 * Load third-party widget scripts (Kit's ck.5.js, Talkyard) only when the widget they serve
 * is about to be used, instead of with the page.
 *
 * Mark the widget's container with `data-lazy-script="<script URL>"`. After the window's
 * `load` event, the script is added once the container is within `rootMargin` of the viewport,
 * or as soon as someone focuses or presses anything inside it (so a form typed into before the
 * observer fires still gets its handler before submit). Each URL is added at most once per
 * page, however many containers name it.
 *
 * Both scripts cope with arriving after `load`: ck.5.js initialises immediately when
 * document.readyState is already "complete", and Talkyard is an async script that scans for
 * .talkyard-comments when it runs. Without the script, Kit's form still works as a plain POST.
 */

export const ROOT_MARGIN = "600px 0px";
const INTENT_EVENTS = ["focusin", "pointerdown"];

/** Add `<script async src>` to <head> unless one with that src was already added. */
export function addScript(doc, src, added) {
  if (!src || added.has(src)) return false;
  added.add(src);
  const el = doc.createElement("script");
  el.async = true;
  el.src = src;
  doc.head.appendChild(el);
  return true;
}

/** Wire every [data-lazy-script] container in `doc`. Returns the set of URLs added so far. */
export function watchLazyScripts(doc, win, added = new Set()) {
  const containers = [...doc.querySelectorAll("[data-lazy-script]")];
  if (containers.length === 0) return added;

  const load = (el) => addScript(doc, el.dataset.lazyScript, added);
  const observer = new win.IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        observer.unobserve(entry.target);
        load(entry.target);
      }
    },
    { rootMargin: ROOT_MARGIN },
  );

  for (const el of containers) {
    observer.observe(el);
    for (const type of INTENT_EVENTS) el.addEventListener(type, () => load(el), { once: true });
  }
  return added;
}

/** Run `watchLazyScripts` after the window's load event (now, if it already fired). */
export function initLazyScripts(doc, win) {
  if (doc.readyState === "complete") return watchLazyScripts(doc, win);
  win.addEventListener("load", () => watchLazyScripts(doc, win), { once: true });
  return null;
}
