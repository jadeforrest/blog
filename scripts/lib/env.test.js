/**
 * Tests for readEnvValue / readEnvFileValue (scripts/lib/env.js): the .env fallback that
 * lets linkedin-get-token.js and kit-api.js run without `source .env` or `--env-file`.
 */

import { test, describe, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import fc from 'fast-check';

import { readEnvFileValue, readEnvValue } from './env.js';

const tmpEnv = (text) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'env-test-'));
  const file = path.join(dir, '.env');
  fs.writeFileSync(file, text);
  return file;
};

describe('readEnvFileValue', () => {
  test('reads export KEY="value", KEY=value and single quotes', () => {
    const file = tmpEnv('export A_ID="one"\nB_ID=two\n  export C_ID=\'three\'\n');
    assert.equal(readEnvFileValue('A_ID', file), 'one');
    assert.equal(readEnvFileValue('B_ID', file), 'two');
    assert.equal(readEnvFileValue('C_ID', file), 'three');
  });

  test('does not match a key that only shares a prefix', () => {
    const file = tmpEnv('export LINKEDIN_CLIENT_ID_OLD="stale"\nexport LINKEDIN_CLIENT_ID="new"\n');
    assert.equal(readEnvFileValue('LINKEDIN_CLIENT_ID', file), 'new');
  });

  test('treats regex characters in the key literally', () => {
    const file = tmpEnv('export AXB="wrong"\n');
    assert.equal(readEnvFileValue('A.B', file), null);
  });

  test('missing key, empty value or missing file is null', () => {
    const file = tmpEnv('export OTHER="x"\nEMPTY=""\n');
    assert.equal(readEnvFileValue('NOPE', file), null);
    assert.equal(readEnvFileValue('EMPTY', file), null);
    assert.equal(readEnvFileValue('X', path.join(os.tmpdir(), 'no-such-dir-env', '.env')), null);
  });

  test('round-trips any quote-free value written in the token script format', () => {
    fc.assert(
      fc.property(
        fc.stringMatching(/^[A-Z][A-Z0-9_]{0,20}$/),
        fc.stringMatching(/^[^"'\n\r\s][^"'\n\r]{0,40}$/).filter((v) => !/\s$/.test(v)),
        (key, value) => {
          const file = tmpEnv(`export OTHER_KEY="o"\nexport ${key}="${value}"\n`);
          return readEnvFileValue(key, file) === (key === 'OTHER_KEY' ? 'o' : value);
        }
      ),
      { numRuns: 200 }
    );
  });
});

describe('readEnvValue', () => {
  const KEY = 'ENV_JS_TEST_KEY';
  afterEach(() => delete process.env[KEY]);

  test('the environment wins over the file', () => {
    const file = tmpEnv(`export ${KEY}="from-file"\n`);
    process.env[KEY] = 'from-env';
    assert.equal(readEnvValue(KEY, file), 'from-env');
  });

  test('falls back to the file when unset', () => {
    const file = tmpEnv(`export ${KEY}="from-file"\n`);
    assert.equal(readEnvValue(KEY, file), 'from-file');
  });
});
