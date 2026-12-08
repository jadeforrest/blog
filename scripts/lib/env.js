/**
 * Read a variable from the environment, falling back to blog/.env.
 *
 * blog/.env uses the `export KEY="value"` convention (written by
 * scripts/linkedin-get-token.js). Values are never logged here.
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_ENV_PATH = path.join(__dirname, '..', '..', '.env');

const escapeRegExp = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The value of `key` in the .env file at envPath, or null if absent. */
export function readEnvFileValue(key, envPath = DEFAULT_ENV_PATH) {
  if (!fs.existsSync(envPath)) return null;
  const re = new RegExp(`^\\s*(?:export\\s+)?${escapeRegExp(key)}\\s*=\\s*["']?([^"'\\n]+)["']?`, 'm');
  const m = fs.readFileSync(envPath, 'utf8').match(re);
  return m ? m[1] : null;
}

/** process.env[key] if set, else the value from the .env file, else null. */
export function readEnvValue(key, envPath = DEFAULT_ENV_PATH) {
  return process.env[key] || readEnvFileValue(key, envPath);
}
