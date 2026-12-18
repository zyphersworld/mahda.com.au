import assert from 'node:assert/strict';
import test from 'node:test';
import { execFileSync } from 'node:child_process';
import { stampModules, stampPage } from '../community/scripts/stamp-versions.mjs';

const mods = () => ({
  'config.js': 'export const A = 1;\n',
  'data.js': "import { A } from './config.js';\nexport const B = A;\n",
  'boot.js': "import { A } from './config.js';\nimport { B } from './data.js?v=old';\n",
});

test('every import of a map file gets a stamp, and old stamps are replaced', () => {
  const { out, stamp } = stampModules(mods());
  assert.match(out['data.js'], new RegExp(`from './config\\.js\\?v=${stamp['config.js']}'`));
  assert.match(out['boot.js'], new RegExp(`from './data\\.js\\?v=${stamp['data.js']}'`));
  assert.doesNotMatch(out['boot.js'], /v=old/);
});

test('changing one file changes the stamps of everything that leads to it', () => {
  const before = stampModules(mods()).stamp;
  const changed = mods();
  changed['config.js'] = 'export const A = 2;\n';
  const after = stampModules(changed).stamp;
  for (const f of ['config.js', 'data.js', 'boot.js']) assert.notEqual(after[f], before[f], f);
});

test('stamping twice changes nothing', () => {
  const once = stampModules(mods()).out;
  assert.deepEqual(stampModules(once).out, once);
});

test('a missing file or an import loop is reported, not stamped', () => {
  assert.throws(() => stampModules({ 'a.js': "import './b.js';\nexport {} from './gone.js';" , 'b.js': '' }), /gone\.js/);
  assert.throws(() => stampModules({ 'a.js': "export {} from './b.js';", 'b.js': "export {} from './a.js';" }), /loop/);
});

test('the page links boot.js and the stylesheet with their stamps', () => {
  const html = '<link rel="stylesheet" href="style.css"><script type="module" src="js/boot.js?v=abc"></script>';
  const out = stampPage(html, { 'js/boot.js': '1111111111', 'style.css': '2222222222' });
  assert.equal(out, '<link rel="stylesheet" href="style.css?v=2222222222"><script type="module" src="js/boot.js?v=1111111111"></script>');
});

test('the stamps in this branch are up to date', () => {
  execFileSync(process.execPath, [new URL('../community/scripts/stamp-versions.mjs', import.meta.url).pathname, '--check'], { stdio: 'pipe' });
});
