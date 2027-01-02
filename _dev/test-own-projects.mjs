// Checks the South West Sites copies of Mahda's own projects: every file is the same as in the
// project's folder, and nothing in the set-up can change a live address.
// Run from the repo root: node --test _dev/test-own-projects.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ROOT, loadProjects, routes, stage } from '../.github/south-west-sites/host.mjs';

const list = loadProjects();
const inGit = (path) => execFileSync('git', ['ls-files', '-z', '--', path], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26 }).split('\0').filter(Boolean);
const workflow = readFileSync(join(ROOT, '.github/workflows/deploy-own-projects.yml'), 'utf8');

test("the six are marked as Mahda's own", () => {
  const own = list.projects.filter((p) => p.kind === 'own-project').map((p) => p.folder);
  for (const f of ['cyber', 'community', 'waiting-list', 'reckoning-desk', 's2', 'gasc']) assert.ok(own.includes(f), f);
});

test('addresses never catch a page that belongs to the main site', () => {
  const top = new Set(inGit('.').map((f) => f.split('/')[0]));
  for (const p of list.projects) {
    assert.deepEqual([...top].filter((t) => t.startsWith(p.folder)), [p.folder]);
    assert.deepEqual(routes(p, list), (p.hosts || list.hosts).map((h) => `${h}/${p.folder}*`));
  }
});

test('the domain is a setting', () => {
  assert.deepEqual(routes({ folder: 'x' }, { hosts: ['a.example'] }), ['a.example/x*']);
  assert.deepEqual(routes({ folder: 'x', hosts: ['b.example'] }, { hosts: ['a.example'] }), ['b.example/x*']);
});

for (const p of list.projects) {
  test(`${p.name}: an exact copy that can't touch a live address`, () => {
    const out = mkdtempSync(join(tmpdir(), 'own-projects-'));
    try {
      const { dir, digest } = stage(p, list, out);
      const files = inGit(p.folder);
      assert.ok(files.length > 0);
      for (const f of files) assert.ok(readFileSync(join(ROOT, f)).equals(readFileSync(join(dir, 'site', f))), f);
      const cfg = JSON.parse(readFileSync(join(dir, 'wrangler.json'), 'utf8'));
      assert.equal(cfg.routes ?? cfg.route, undefined);
      for (const page of p.versioned || []) {
        const want = createHash('sha256').update(readFileSync(join(ROOT, page, 'index.html'))).digest('hex').slice(0, 16);
        assert.ok(readFileSync(join(dir, 'site/_headers'), 'utf8').includes(`\n/${page}\n  X-Page-Version: ${want}\n`), 'saved copies can tell when the page changes');
      }
      assert.equal(cfg.main, undefined, 'files only: requests stay free and unlimited');
      assert.equal(JSON.parse(readFileSync(join(dir, 'site/south-west-sites.json'), 'utf8')).digest, digest);
      assert.ok(workflow.includes(`'${p.folder}/**'`), 'a change to the folder starts an upload');
    } finally {
      rmSync(out, { recursive: true });
    }
  });
}
