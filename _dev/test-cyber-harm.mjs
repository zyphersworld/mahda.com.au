// Cyber Watch "Risk to people" rating (cyber/harm.js). Run: node --test _dev/test-cyber-harm.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const { rate, LABEL } = require('../cyber/harm.js');
const r = (data, extra = {}) => rate({ data_exposed: data, status: 'confirmed', ...extra });

test('ID, money, health and passwords are high', () => {
  assert.equal(r(['names', 'some passport details']).level, 'high');
  assert.equal(r(['Medicare numbers']).why, 'ID document numbers');
  assert.equal(r(['thousands of credit card numbers with security codes']).level, 'high');
  assert.equal(r(['patient health and treatment records']).why, 'health information');
  assert.equal(r(['account passwords']).level, 'high');
});

test('contact details are medium, and a rewards card is not a bank card', () => {
  assert.equal(r(['names', 'email addresses', 'phone numbers']).level, 'medium');
  assert.equal(r(['rewards card numbers']).level, 'medium');
});

test('business records and outages are low; nothing listed is not known yet', () => {
  assert.equal(r(['broker data']).level, 'low');
  assert.equal(r(['Wi-Fi network names']).level, 'low');
  assert.equal(r([], { type: 'DDoS' }).level, 'low');
  assert.equal(r([]).level, 'unknown');
});

test('claimed items are rated with the claim flagged', () => {
  const x = rate({ data_exposed: ['claimed: staff driver licence scans'], status: 'claimed' });
  assert.equal(x.level, 'high');
  assert.equal(x.claimed, true);
});

test('every incident in the live list gets a known label', () => {
  const { incidents } = JSON.parse(readFileSync(new URL('../cyber/data/incidents.json', import.meta.url)));
  for (const i of incidents) assert.ok(LABEL[rate(i).level], i.id);
});
