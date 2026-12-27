#!/bin/sh
# npm run test:mutation -- runs Stryker (stryker.conf.json) with nothing that can reach the
# outside world. Three layers, because a mutant can turn a dry run into a real one:
#   1. env -i: no KIT_API_KEY, NETLIFY_BUILD_HOOK, NETLIFY_AUTH_TOKEN, Bluesky/LinkedIn
#      credentials or anything else inherited from the shell.
#   2. HOME is a throwaway dir, so default state paths (~/Library/Application Support/...,
#      ~/.local/bin/report-error) resolve to nothing real.
#   3. net-guard.mjs, preloaded via NODE_OPTIONS into every node process (including CLIs that
#      tests spawn), throws on any non-loopback request.
# The sandbox itself never gets .env (ignorePatterns), and no step runs git push or a build.
# Extra arguments go to `stryker run`, e.g. --mutate scripts/lib/frontmatter.js.
set -eu
cd "$(dirname "$0")/../.."
root=$(pwd)
home=$(mktemp -d "${TMPDIR:-/tmp}/blog-mutation-home.XXXXXX")
trap 'rm -rf "$home"' EXIT INT TERM

env -i \
  PATH="$PATH" \
  HOME="$home" \
  TMPDIR="${TMPDIR:-/tmp}" \
  LANG="${LANG:-en_US.UTF-8}" \
  TERM="${TERM:-dumb}" \
  NODE_OPTIONS="--import=$root/scripts/mutation/net-guard.mjs" \
  "$root/node_modules/.bin/stryker" run --concurrency "${KLOD_JOBS:-6}" "$@"
