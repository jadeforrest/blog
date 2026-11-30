/**
 * Loaded into every Node process of a mutation run (`scripts/mutation/run.sh` sets
 * NODE_OPTIONS=--import=<this file>, so CLIs that tests spawn get it too).
 *
 * A mutant can flip a dry-run check, a schedule guard or a "nothing to push" branch. Tests
 * inject fake API clients, so a surviving real call would mean pushing to Kit, posting to
 * Bluesky/LinkedIn or POSTing the Netlify build hook (a deploy). run.sh already strips every
 * token from the environment and the sandbox has no .env; this is the third layer: any
 * request to a host other than loopback throws instead of leaving the machine.
 */

import http from "node:http";
import https from "node:https";

const LOOPBACK = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

function hostOf(target) {
  if (typeof target === "string") return new URL(target).hostname;
  if (target instanceof URL) return target.hostname;
  if (target && typeof target.url === "string") return new URL(target.url).hostname; // Request
  if (target && typeof target === "object") return target.hostname || target.host || "localhost";
  return "localhost";
}

function refuse(target) {
  const host = hostOf(target);
  // `options.host` may carry a port ("localhost:8080"); "::1" must not lose its last group.
  if (!LOOPBACK.has(host) && !LOOPBACK.has(host.replace(/:\d+$/, ""))) {
    throw new Error(`mutation sandbox: network access to ${host} is blocked`);
  }
}

const realFetch = globalThis.fetch;
globalThis.fetch = async function guardedFetch(input, init) {
  refuse(input);
  return realFetch(input, init);
};

for (const mod of [http, https]) {
  for (const name of ["request", "get"]) {
    const real = mod[name];
    mod[name] = function guarded(target, ...rest) {
      refuse(target);
      return real.call(this, target, ...rest);
    };
  }
}
