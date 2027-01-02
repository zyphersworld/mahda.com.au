// Real-browser test that SCREAM 2 installs, saves itself and races with no internet. Run by
// .github/workflows/scream-offline.yml, which runs the "offline" steps in a shell with no network at all.
//   node run.mjs <save|offline|update|offline-after-update> <work folder>
import { chromium, webkit } from 'playwright';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [step, work] = process.argv.slice(2);
const engine = process.env.ENGINE || 'chromium';
const phone = process.env.PHONE === '1';
const name = `${engine}${phone ? '-phone' : ''}`;
// The game doesn't save itself on localhost, so the test site gets a made-up name.
const HOST = engine === 'webkit' ? 'https://scream.test:8443' : 'http://scream.test:8080';
const GAME = `${HOST}/s2/play/`;
const shots = join(work, 'shots');
mkdirSync(shots, { recursive: true });
const log = join(work, 'server.log');
const sent = (from = 0) => (existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n').slice(from).filter(Boolean).map((l) => JSON.parse(l)) : []);
const lines = () => sent().length;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const failed = [];
function ok(what, pass, more = '') {
  console.log(`${pass ? 'ok  ' : 'FAIL'} [${name} ${step}] ${what}${more !== '' ? ` (${more})` : ''}`);
  if (!pass) failed.push(what);
}

const size = phone ? { width: 740, height: 360 } : { width: 960, height: 540 };
async function open() {
  const options = { viewport: size, ignoreHTTPSErrors: true, ...(phone ? { isMobile: true, hasTouch: true, userAgent: undefined } : {}) };
  const ctx = engine === 'webkit'
    ? await webkit.launchPersistentContext(join(work, `profile-${name}`), options)
    : await chromium.launchPersistentContext(join(work, `profile-${name}`), { ...options, channel: 'chromium', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required', '--host-resolver-rules=MAP scream.test 127.0.0.1', `--unsafely-treat-insecure-origin-as-secure=${HOST}`] });
  // The smallest graphics setting, a short race and a small field: this computer has no graphics card.
  await ctx.addInitScript(() => { try { localStorage.setItem('scream-gfx', 'low'); localStorage.setItem('scream-qr', JSON.stringify({ laps: 2, cars: 6, start: 'mid' })); } catch (e) {} });
  const page = ctx.pages()[0] || await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 300)));
  return { ctx, page, errors };
}
const shot = (page, what) => page.screenshot({ path: join(shots, `${name}-${step}-${what}.png`), timeout: 90000 }).catch((e) => console.log(`no picture of ${what}: ${String(e).slice(0, 120)}`));
const version = (page) => page.evaluate(() => document.querySelector('meta[name=test-version]')?.content || 'first');
const isSaved = (page) => page.evaluate(async () => !!(await caches.match(new URL('/s2/play/', location).href)));
async function until(page, fn, seconds, arg) {
  for (let i = 0; i < seconds * 2; i++) { if (await page.evaluate(fn, arg).catch(() => false)) return true; await wait(500); }
  return false;
}
async function pastIntro(page) {
  const ready = await until(page, () => typeof FRAMEON !== 'undefined' && !!race, 120);
  await page.evaluate(() => document.getElementById('intro')?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })));
  await until(page, () => !document.getElementById('intro'), 60);
  return ready;
}
const serverMode = (mode) => fetch('http://127.0.0.1:8080/__test', { method: 'POST', body: JSON.stringify(mode) });

// A whole quick race from the green "Let's go racing" button to the results. The game's own autopilot holds the wheel
// through the normal controls, and the clock runs faster than real time.
async function race(page) {
  await page.click('#goBtn');
  const started = await until(page, () => state.screen === 'race' && race && race.laps > 0, 60);
  ok('a quick race starts', started, started ? await page.evaluate(() => `${race.laps} laps, ${cars.length} cars`) : '');
  if (!started) return;
  await wait(4000);
  await shot(page, 'race-start');
  await page.evaluate(() => {
    readInput = function () { const c = player, t = tsample(c.s + 10).vp * .9, a = assistInputs(c, 0, t, 1); input.steer = a.st; input.throttle = a.th; input.brake = a.br; };
    window.__fast = setInterval(() => { if (state.screen !== 'race' || race.resultsShown) return; for (let i = 0; i < 40 && !race.resultsShown; i++) updateRace(1 / 90); }, 60);
  });
  const green = await until(page, () => race.state === 'green', 240);
  ok('the green flag comes out', green);
  const lap = await until(page, () => player.laps >= 1, 240);
  ok('a racing lap is completed', lap, await page.evaluate(() => `${Math.round(Math.hypot(player.vx, player.vz) * 3.6)} km/h, lap ${player.laps}`));
  await shot(page, 'racing');
  const done = await until(page, () => race.resultsShown && document.getElementById('results').style.display === 'flex', 400);
  ok('the race runs to the results', done, await page.evaluate(() => `${document.getElementById('resTitle').textContent} | ${document.getElementById('resSub').textContent}`));
  await page.evaluate(() => clearInterval(window.__fast));
  await wait(4000);
  await shot(page, 'results');
}
const look = (page) => page.evaluate(async () => {
  await document.fonts.ready;
  const c = document.getElementById('c'), gl = renderer.getContext();
  return { three: THREE.REVISION, lost: gl.isContextLost(), draws: renderer.info.render.calls, textures: renderer.info.memory.textures, size: `${c.width}x${c.height}`,
    fonts: [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family.replace(/"/g, '')).filter((f, i, a) => a.indexOf(f) === i),
    sound: AudioSys.ctx ? AudioSys.ctx.state : 'none', calls: COMM.buf ? Math.round(COMM.buf.duration) : 0, music: Object.keys(BGM.buf) };
});

if (step === 'save') {
  const { ctx, page, errors } = await open();
  const outside = new Set();
  page.on('request', (r) => { const h = new URL(r.url()).host; if (h && !h.startsWith('scream.test')) outside.add(h); });
  const from = lines();
  await page.goto(GAME, { waitUntil: 'domcontentloaded' });
  ok('the game starts', await pastIntro(page));
  ok('it saves itself', await until(page, async () => !!(await caches.match(location.href)), 120));
  await until(page, () => /Ready for offline/.test(document.body.innerText), 30);
  ok('it says it is ready for offline', await page.evaluate(() => /Ready for offline/.test(document.body.innerText)));
  await shot(page, 'menu');
  const got = sent(from).filter((r) => r.path.startsWith('/s2/play/'));
  const big = got.filter((r) => r.path === '/s2/play/' && r.bytes > 0);
  ok('the game page is downloaded once, not twice', big.length === 1, `${big.length} times`);
  ok('nothing is missing', !got.some((r) => r.status === 404), got.filter((r) => r.status === 404).map((r) => r.path).join(' '));
  console.log(`     downloaded ${(got.reduce((a, r) => a + r.bytes, 0) / 1e6).toFixed(2)} MB; saved: ${await page.evaluate(async () => (await (await caches.open('scream-2')).keys()).map((r) => new URL(r.url).pathname.replace('/s2/play/', '') || '(page)').join(', '))}`);
  console.log(`     other sites asked: ${[...outside].join(', ') || 'none'}`);
  ok('the only other sites asked are page counters', [...outside].every((h) => /google-analytics|googletagmanager|analytics\.google|doubleclick/.test(h)), [...outside].join(' '));
  if (engine === 'chromium') ok('Chrome offers to install it, and the Install button shows', await until(page, () => !!PWA.prompt && document.getElementById('installBtn').offsetWidth > 0, 30));
  await page.evaluate(() => { menuShow(true); menuTab('opts'); });
  await wait(1500);
  await page.evaluate(() => { const e = document.getElementById('pwaStat'); for (let p = e; p; p = p.parentElement) if (p.hidden) p.hidden = false; const b = document.querySelector('.subnav [data-s="other"], .subnav [data-v="other"]'); if (b) b.click(); e.scrollIntoView(); });
  await wait(800);
  ok('Options say it is saved', await page.evaluate(() => /^Saved on this device/.test(document.getElementById('pwaStat').textContent)));
  await shot(page, 'options');
  // the Install button as an iPhone shows it, on an upright phone and on this screen
  await page.evaluate(() => { menuShow(false); PWA.prompt = null; PWA.ios = true; PWA.app = false; pwaUI(); });
  await wait(800);
  await shot(page, 'install-button');
  await page.setViewportSize({ width: 390, height: 844 });
  await wait(1500);
  await shot(page, 'install-button-upright');
  await page.click('#installBtn');
  await wait(500);
  ok('on iPhone the button shows how to add it', await page.evaluate(() => getComputedStyle(document.getElementById('pwaHelp')).display === 'flex'));
  await shot(page, 'install-iphone');
  await page.evaluate(() => pwaHelp(false));
  await page.setViewportSize(size);
  ok('no errors', errors.length === 0, errors.join(' | '));
  await page.goto('about:blank');
  // the hub page
  const hub = await ctx.newPage();
  await hub.goto(`${HOST}/s2/`, { waitUntil: 'load' });
  await hub.evaluate(() => document.getElementById('offline').scrollIntoView());
  await wait(5000);
  await hub.evaluate(() => document.getElementById('offline').scrollIntoView({ behavior: 'instant' }));
  await wait(1500);
  await shot(hub, 'hub');
  await hub.setViewportSize({ width: 390, height: 844 });
  await hub.evaluate(() => document.getElementById('offline').scrollIntoView({ behavior: 'instant' }));
  await wait(3000);
  await shot(hub, 'hub-upright');
  ok('the SCREAM 2 front page says it is saved', await until(hub, () => /saved on this device/i.test(document.getElementById('installNote').textContent), 20));
  // Chrome's own list of what stops a page being installed, for the game and the front page (asked at localhost,
  // which Chrome treats as a secure site)
  if (engine === 'chromium') for (const path of ['/s2/play/', '/s2/']) {
    const p = await ctx.newPage();
    await p.goto(`http://localhost:8080${path}`, { waitUntil: 'load' });
    await wait(2000);
    const cdp = await ctx.newCDPSession(p);
    const m = await cdp.send('Page.getAppManifest');
    const { installabilityErrors: no } = await cdp.send('Page.getInstallabilityErrors');
    ok(`Chrome says ${path} can be installed`, no.length === 0 && /manifest\.webmanifest$/.test(m.url) && m.errors.length === 0, JSON.stringify([m.url, m.errors, no]));
    await p.close();
  }
  // a real install, the same one the button asks Chrome for
  if (engine === 'chromium') {
    const all = await ctx.browser()?.newBrowserCDPSession().catch(() => null) || await ctx.newCDPSession(hub);
    const done = await all.send('PWA.install', { manifestId: GAME, installUrlOrBundleUrl: GAME }).then(() => 'installed', (e) => String(e).slice(0, 200));
    console.log(`     real install: ${done}`);
  }
  await ctx.close();
}

if (step === 'offline' || step === 'offline-after-update') {
  let reached = true;
  try { await fetch('http://127.0.0.1:8080/s2/', { signal: AbortSignal.timeout(3000) }); } catch { reached = false; }
  ok('this step has no network at all', !reached);
  const { ctx, page, errors } = await open();
  const t = Date.now();
  await page.goto(`${GAME}${step === 'offline' ? '' : '?room=Premier%20Test'}`, { waitUntil: 'domcontentloaded' });
  ok('the game opens with no network', await pastIntro(page), `page in ${Date.now() - t} ms`);
  console.log(`     version: ${await version(page)}, browser says online: ${await page.evaluate(() => navigator.onLine)}`);
  if (step === 'offline-after-update') ok('it is the updated version', await version(page) === '4', await version(page));
  await shot(page, 'menu');
  if (step === 'offline') {
    await race(page);
    const l = await look(page);
    console.log(`     ${JSON.stringify(l)}`);
    ok('the 3D picture is drawing', !l.lost && l.draws > 20 && l.textures > 5);
    ok('the lettering is there', ['Big Shoulders Display', 'Barlow'].every((f) => l.fonts.includes(f)), l.fonts.join(', '));
    ok('sound is running and the commentary is loaded', l.sound === 'running' && l.calls > 10, `${l.sound}, ${l.calls} s of calls, music: ${l.music.join(' ')}`);
  } else ok('an invite link keeps its room name', await page.evaluate(() => MP.room) === 'Premier Test');
  await page.evaluate(() => { document.getElementById('results').style.display = 'none'; document.getElementById('title').style.display = 'flex'; state.screen = 'title'; menuShow(true); menuTab('online'); });
  await page.evaluate(() => document.getElementById('olConn').click());
  await wait(2500);
  const lobby = await page.evaluate(() => `${document.getElementById('olStat').textContent} | ${document.getElementById('olRooms').innerText}`);
  ok('online racing says it needs a connection', /^No internet\. Online racing needs a connection\. \| No internet/.test(lobby), lobby);
  await shot(page, 'lobby');
  await page.evaluate(() => { menuTab('race'); lbFetch(); });
  await wait(1500);
  const board = await page.evaluate(() => `${document.getElementById('qtList').innerText} | ${document.getElementById('qtMe').textContent}`);
  ok('Quicktimes says it needs a connection', /No internet\. The Quicktimes board needs a connection/.test(board), board);
  await shot(page, 'quicktimes');
  ok('no errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
}

if (step === 'update') {
  const { ctx, page } = await open();
  const visit = async () => { const from = lines(); await page.goto(GAME, { waitUntil: 'domcontentloaded' }); return { v: await version(page), log: () => sent(from).filter((r) => r.path.startsWith('/s2/play/')) }; };
  await serverMode({ rate: 500000 });   // about what a phone hotspot gives
  let r = await visit();
  await wait(10000);
  const used = r.log().reduce((a, x) => a + x.bytes, 0);
  ok('with no new version, opening it downloads next to nothing', r.v === 'first' && used < 150000, `${Math.round(used / 1000)} KB: ${JSON.stringify(r.log())}`);
  await serverMode({ version: '2' });
  r = await visit();
  ok('a new version is there the first time it opens', r.v === '2', r.v);
  ok('only the changed page is downloaded', r.log().filter((x) => x.bytes > 0 && !/icon|manifest|sw\.js/.test(x.path)).length === 1, JSON.stringify(r.log()));
  await serverMode({ version: '3', cut: true });
  r = await visit();
  ok('a download that breaks off leaves the saved game working', r.v === '2' && await pastIntro(page), r.v);
  await serverMode({ version: '4', slow: 30000 });
  r = await visit();
  const took = await page.evaluate(() => Math.round(performance.getEntriesByType('navigation')[0].responseStart));
  ok('on a slow connection the saved game opens after 4 seconds, not 30', r.v === '2' && took < 8000, `version ${r.v}, ${took} ms`);
  await pastIntro(page);
  ok('it then says an update is ready', await until(page, () => /Update ready/.test(document.body.innerText), 60));
  await shot(page, 'update-ready');
  // online play still goes to the same place
  const sockets = [];
  page.on('websocket', (w) => sockets.push(w.url()));
  await page.goto(`${GAME}?room=Premier%20Test`, { waitUntil: 'domcontentloaded' });
  await pastIntro(page);
  await page.evaluate(() => { menuShow(true); menuTab('online'); document.getElementById('olConn').click(); });
  await wait(1500);
  ok('with internet, an invite link still joins its room', sockets.some((u) => /\?room=Premier%20Test$/.test(u)), sockets.join(' '));
  await page.goto(`${HOST}/s2/?room=Premier%20Test`, { waitUntil: 'domcontentloaded' });
  await page.waitForURL(/\/s2\/play\/\?room=Premier%20Test$/, { timeout: 20000 }).catch(() => {});
  ok('an old invite link still goes to the game', /\/s2\/play\/\?room=Premier%20Test$/.test(page.url()), page.url());
  await ctx.close();
}

writeFileSync(join(work, `result-${name}-${step}.json`), JSON.stringify({ step, name, failed }));
if (failed.length) { console.log(`\n${failed.length} failed`); process.exit(1); }
