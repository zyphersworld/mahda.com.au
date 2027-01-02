// Hosts folders of this repo as their own South West Sites sites, one Cloudflare Worker each.
//   node .github/south-west-sites/host.mjs stage <out folder>   build every copy locally, upload nothing
//   node .github/south-west-sites/host.mjs sync <out folder>    also upload the copies that changed
// The list is projects.json. Files are copied exactly as they are in git; nothing in the
// project folders is read, rewritten or bundled. README.md explains the set-up.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
export const MARKER = 'south-west-sites.json';
const WRANGLER = 'wrangler@4.177.0';
const KINDS = ['own-project', 'customer'];

export function loadProjects(file = join(ROOT, '.github/south-west-sites/projects.json')) {
  const list = JSON.parse(readFileSync(file, 'utf8'));
  const problems = [];
  const clients = new Set();
  const folders = new Set();
  for (const p of list.projects) {
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(p.client || '') || p.client.length > 58) problems.push(`"${p.client}": client must be short lower-case words joined by hyphens`);
    if (!/^[a-z0-9][a-z0-9-]*$/.test(p.folder || '')) problems.push(`${p.client}: folder must be one top-level folder of this repo`);
    if (!KINDS.includes(p.kind)) problems.push(`${p.client}: kind must be ${KINDS.join(' or ')}`);
    if (clients.has(p.client)) problems.push(`${p.client} is listed twice`);
    // /s2* would also catch /s2-old/, so no address may be the start of another.
    for (const f of folders) if (f.startsWith(p.folder) || p.folder.startsWith(f)) problems.push(`${p.client}: /${p.folder}* overlaps /${f}*`);
    if (!(p.hosts || list.hosts || []).length) problems.push(`${p.client}: no domain in "hosts"`);
    clients.add(p.client);
    folders.add(p.folder);
  }
  if (problems.length) throw new Error(`projects.json:\n - ${problems.join('\n - ')}`);
  return list;
}

export const workerName = (p) => `site-${p.client}`;

// The addresses to point at each Worker when it goes live. Set in Cloudflare by Mahda, not here.
// "hosts" in projects.json is the domain they share; a project can name its own "hosts" instead.
export const routes = (p, list) => (p.hosts || list.hosts).map((h) => `${h}/${p.folder}*`);

const tracked = (root, path) => execFileSync('git', ['ls-files', '-z', '--', path], { cwd: root, encoding: 'utf8', maxBuffer: 1 << 26 }).split('\0').filter(Boolean);

export function filesFor(p, list, root = ROOT) {
  const files = new Set();
  for (const path of [p.folder, ...p.borrows, ...list.shared]) {
    const found = tracked(root, path);
    if (!found.length) throw new Error(`${p.client}: nothing in git at ${path}`);
    found.forEach((f) => files.add(f));
  }
  return [...files].sort();
}

export function stage(p, list, out, root = ROOT) {
  const dir = join(out, p.client);
  const site = join(dir, 'site');
  if (existsSync(dir)) throw new Error(`${dir} already exists: use a new, empty folder`);
  mkdirSync(site, { recursive: true });

  const config = {
    name: workerName(p),
    compatibility_date: '2026-12-01',
    // The same settings as wrangler.jsonc, so every address behaves the same as on mahda.com.au.
    assets: { directory: './site', html_handling: 'auto-trailing-slash', not_found_handling: '404-page' },
    workers_dev: true,
    preview_urls: false,
    // No "routes" on purpose: this never changes which site answers a live address.
  };
  // "versioned" pages say which version they are, so a copy saved for offline play can ask without downloading the page.
  const versions = (p.versioned || []).map((page) => `\n/${page}\n  X-Page-Version: ${createHash('sha256').update(readFileSync(join(root, page, 'index.html'))).digest('hex').slice(0, 16)}\n`).join('');
  const headers = `# Keeps the test address out of search results. The real address is not affected.\nhttps://${workerName(p)}.:account.workers.dev/*\n  X-Robots-Tag: noindex, nofollow\n${versions}`;

  const digest = createHash('sha256').update(JSON.stringify(config)).update(headers);
  const files = filesFor(p, list, root);
  for (const f of files) {
    const to = join(site, f);
    mkdirSync(dirname(to), { recursive: true });
    copyFileSync(join(root, f), to);
    digest.update(`\0${f}\0`).update(createHash('sha256').update(readFileSync(to)).digest());
  }
  const sum = digest.digest('hex');
  writeFileSync(join(site, '_headers'), headers);
  writeFileSync(join(site, MARKER), `${JSON.stringify({ client: p.client, name: p.name, kind: p.kind, folder: p.folder, digest: sum }, null, 2)}\n`);
  writeFileSync(join(dir, 'wrangler.json'), `${JSON.stringify(config, null, 2)}\n`);
  return { dir, files, digest: sum };
}

// What the Worker holds now, or null if it isn't there yet or can't be read (then we just upload).
async function uploadedDigest(p, list) {
  try {
    const r = await fetch(`https://${workerName(p)}.${list.testHost}/${MARKER}?t=${Date.now()}`, { signal: AbortSignal.timeout(15000) });
    return r.ok ? (await r.json()).digest : null;
  } catch {
    return null;
  }
}

async function main() {
  const [command, out] = process.argv.slice(2);
  if (!['stage', 'sync'].includes(command) || !out) {
    console.error('Usage: node .github/south-west-sites/host.mjs <stage|sync> <out folder>');
    process.exit(2);
  }
  const list = loadProjects();
  const failed = [];
  for (const p of list.projects) {
    try {
      const s = stage(p, list, resolve(out));
      console.log(`${p.name}: ${s.files.length} files ready for ${workerName(p)}`);
      if (command === 'stage') continue;
      if (await uploadedDigest(p, list) === s.digest) {
        console.log('  already up to date');
        continue;
      }
      execFileSync('npx', ['--yes', WRANGLER, 'deploy', '--config', join(s.dir, 'wrangler.json')], { stdio: 'inherit' });
    } catch (e) {
      // One project's problem must not hold back the others.
      failed.push(p.name);
      console.error(`${p.name}: ${e.message}`);
    }
  }
  if (failed.length) {
    console.error(`Not updated: ${failed.join(', ')}`);
    process.exit(1);
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) await main();
