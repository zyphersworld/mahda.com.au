#!/usr/bin/env node
// Offline shape checks for the hand-checked contacts shared by Community Map and Cyber Watch.
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const defaultRoot = fileURLToPath(new URL('../../cyber/data/community/', import.meta.url));
if (process.argv[2] === '--help') {
  console.log('Usage: node community/scripts/check-local-contacts.mjs [contact-data-directory]');
  process.exit(0);
}
const root = process.argv[2] ? resolve(process.argv[2]) : defaultRoot;
const errors = [];
let files = 0;
let contacts = 0;
const text = (value) => typeof value === 'string' && Boolean(value.trim());
function isWebUrl(value) {
  if (!text(value) || !/^https?:\/\//i.test(value) || /[\s"'<>]/.test(value)) return false;
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) && !!url.hostname && !url.username && !url.password;
  } catch {
    return false;
  }
}
function isPhone(value) {
  return text(value) && /^[+\d(). -]+$/.test(value) && /^\+?\d+$/.test(value.replace(/[^+\d]/g, ''));
}

for (const state of readdirSync(root, { withFileTypes: true }).filter((x) => x.isDirectory()).map((x) => x.name).sort()) {
  for (const name of readdirSync(join(root, state)).filter((x) => x.endsWith('.json')).sort()) {
    files++;
    const file = `${state}/${name}`;
    let data;
    try {
      data = JSON.parse(readFileSync(join(root, file), 'utf8'));
    } catch (error) {
      errors.push(`${file}: ${error.message}`);
      continue;
    }
    if (!Array.isArray(data?.entries)) {
      errors.push(`${file}: expected an entries array`);
      continue;
    }
    for (const [i, row] of data.entries.entries()) {
      contacts++;
      const here = `${file}: entries[${i}]`;
      if (!row || typeof row !== 'object' || Array.isArray(row)) {
        errors.push(`${here}: expected a contact object`);
        continue;
      }
      for (const key of ['n', 'cat']) if (!text(row[key])) errors.push(`${here}: missing ${key}`);
      for (const key of ['u', 'src']) if (!isWebUrl(row[key])) errors.push(`${here}: invalid ${key} URL`);
      if (row.ph != null && !isPhone(row.ph)) errors.push(`${here}: invalid phone format`);
    }
  }
}
if (!files || !contacts) errors.push('No contact data found.');
if (errors.length) {
  console.error(errors.join('\n'));
  process.exitCode = 1;
} else {
  console.log(`Checked ${contacts} contacts across ${files} files. No formatting errors found.`);
}
