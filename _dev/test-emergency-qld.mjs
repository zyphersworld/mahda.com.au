// Tests for workers/emergency-qld: node --test _dev/test-emergency-qld.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { allowedOrigin } from '../workers/emergency-qld/src/index.js';

test('only mahda.com.au may read the Queensland feed', () => {
  assert.equal(allowedOrigin('https://mahda.com.au', ''), 'https://mahda.com.au');
  assert.equal(allowedOrigin('https://evil.example', ''), '');
  assert.equal(allowedOrigin('https://a.example', 'https://a.example, https://b.example'), 'https://a.example');
});
