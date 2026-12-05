import { test } from "node:test";
import assert from "node:assert/strict";
import fc from "fast-check";
import { addScript, initLazyScripts, watchLazyScripts } from "./lazy-scripts.js";

/** Just enough DOM: containers with listeners, a head that records scripts, an observer. */
function fakePage(srcs, readyState = "complete") {
  const head = { scripts: [], appendChild: (el) => head.scripts.push(el) };
  const containers = srcs.map((src) => {
    const listeners = {};
    return {
      dataset: src === undefined ? {} : { lazyScript: src },
      listeners,
      addEventListener: (type, fn, opts) => {
        (listeners[type] ??= []).push({ fn, opts });
      },
      fire(type) {
        const list = listeners[type] ?? [];
        listeners[type] = list.filter((l) => !l.opts?.once);
        list.forEach((l) => l.fn());
      },
    };
  });
  const observers = [];
  class IntersectionObserver {
    constructor(cb, opts) {
      this.cb = cb;
      this.opts = opts;
      this.observed = new Set();
      observers.push(this);
    }
    observe(el) {
      this.observed.add(el);
    }
    unobserve(el) {
      this.observed.delete(el);
    }
    trigger(el, isIntersecting = true) {
      this.cb([{ target: el, isIntersecting }]);
    }
  }
  const winListeners = {};
  const win = {
    IntersectionObserver,
    addEventListener: (type, fn, opts) => {
      winListeners[type] = fn;
      winListeners[`${type}Opts`] = opts;
    },
  };
  const doc = {
    readyState,
    head,
    createElement: (tag) => ({ tag }),
    querySelectorAll: (sel) => {
      assert.equal(sel, "[data-lazy-script]");
      return containers;
    },
  };
  return { doc, win, head, containers, observers, winListeners };
}

const srcsOf = (head) => head.scripts.map((s) => s.src);

test("nothing loads until a container nears the viewport", () => {
  const { doc, win, head, observers } = fakePage(["https://a/x.js"]);
  watchLazyScripts(doc, win);
  assert.deepEqual(head.scripts, []);
  assert.equal(observers[0].opts.rootMargin, "600px 0px");
});

test("intersecting adds an async script once and stops observing", () => {
  const { doc, win, head, containers, observers } = fakePage(["https://a/x.js"]);
  watchLazyScripts(doc, win);
  observers[0].trigger(containers[0]);
  assert.deepEqual(head.scripts, [{ tag: "script", async: true, src: "https://a/x.js" }]);
  assert.equal(observers[0].observed.has(containers[0]), false);
  containers[0].fire("focusin");
  assert.equal(head.scripts.length, 1);
});

test("a non-intersecting entry loads nothing", () => {
  const { doc, win, head, containers, observers } = fakePage(["https://a/x.js"]);
  watchLazyScripts(doc, win);
  observers[0].trigger(containers[0], false);
  assert.deepEqual(head.scripts, []);
  assert.equal(observers[0].observed.has(containers[0]), true);
});

for (const type of ["focusin", "pointerdown"]) {
  test(`${type} inside a container loads its script before it is seen`, () => {
    const { doc, win, head, containers } = fakePage(["https://a/x.js", "https://b/y.js"]);
    watchLazyScripts(doc, win);
    containers[1].fire(type);
    assert.deepEqual(srcsOf(head), ["https://b/y.js"]);
    // once: the listener removes itself rather than lingering for every later event.
    assert.deepEqual(containers[1].listeners[type], []);
  });
}

test("containers sharing a URL add it once", () => {
  const { doc, win, head, containers, observers } = fakePage(["https://a/x.js", "https://a/x.js"]);
  watchLazyScripts(doc, win);
  observers[0].trigger(containers[0]);
  observers[0].trigger(containers[1]);
  containers[1].fire("focusin");
  assert.deepEqual(srcsOf(head), ["https://a/x.js"]);
});

test("a page with no containers creates no observer", () => {
  const { doc, win, observers } = fakePage([]);
  assert.deepEqual([...watchLazyScripts(doc, win)], []);
  assert.equal(observers.length, 0);
});

test("addScript ignores an empty src", () => {
  const { doc, head } = fakePage([]);
  assert.equal(addScript(doc, undefined, new Set()), false);
  assert.equal(addScript(doc, "", new Set()), false);
  assert.deepEqual(head.scripts, []);
  const added = new Set();
  assert.equal(addScript(doc, "https://a/x.js", added), true);
  assert.equal(addScript(doc, "https://a/x.js", added), false);
});

test("before load, wiring waits for the window load event", () => {
  const { doc, win, head, containers, observers, winListeners } = fakePage(
    ["https://a/x.js"],
    "interactive",
  );
  assert.equal(initLazyScripts(doc, win), null);
  assert.equal(observers.length, 0);
  assert.deepEqual(winListeners.loadOpts, { once: true });
  winListeners.load();
  observers[0].trigger(containers[0]);
  assert.deepEqual(srcsOf(head), ["https://a/x.js"]);
});

test("after load, wiring happens at once", () => {
  const { doc, win, observers } = fakePage(["https://a/x.js"]);
  assert.ok(initLazyScripts(doc, win) instanceof Set);
  assert.equal(observers.length, 1);
});

test("property: each distinct URL is added exactly once, whatever fires in whatever order", () => {
  const urls = fc.constantFrom("https://a/1.js", "https://a/2.js", "https://a/3.js");
  fc.assert(
    fc.property(
      fc.array(urls, { minLength: 1, maxLength: 6 }),
      fc.array(fc.tuple(fc.nat(), fc.constantFrom("see", "focusin", "pointerdown"))),
      (srcs, events) => {
        const { doc, win, head, containers, observers } = fakePage(srcs);
        watchLazyScripts(doc, win);
        const touched = new Set();
        for (const [i, kind] of events) {
          const el = containers[i % containers.length];
          touched.add(el.dataset.lazyScript);
          if (kind === "see") observers[0].trigger(el);
          else el.fire(kind);
        }
        const added = srcsOf(head);
        assert.equal(new Set(added).size, added.length);
        assert.deepEqual(new Set(added), touched);
      },
    ),
  );
});
