import { mkdir, writeFile, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
import { chromium } from 'playwright-core';
import { isolatedServer } from './sandbox.mjs';
import { responses } from './fixtures.mjs';
import { checkGraphs } from './graphs.mjs';
import { cases, quick, full, auditWidths, measure } from './checks.mjs';

const [mode = 'quick', image = 'ht-layout:test', fault] = process.argv.slice(2);
const faults = {
  overflow: 'main { min-width: calc(100vw + 100px) !important }',
  action: 'main select[aria-label="Сортировка"] { display:none !important }',
  skeleton: 'main [aria-busy] .poster-grid { transform: translateX(12px) }',
};
if (!['quick', 'full'].includes(mode) || (fault && !Object.hasOwn(faults, fault))) throw new Error('Expected quick|full [image] [overflow|action|skeleton]');
const report = fileURLToPath(new URL('./report/' + (fault || mode) + '/', import.meta.url));
await mkdir(report, { recursive: true });
const results = [], failures = [];
const guest = new Set(['/login', '/register', '/access', '/account/setup', '/maintenance']);
// Align the fixed set of episodes to Monday noon in the browser's UTC+3 week.
const today = new Date(Date.now() + 3 * 3600000);
const monday = Math.floor(today.getTime() / 86400000) - (today.getUTCDay() + 6) % 7;
const fixture = responses(monday * 86400 + 9 * 3600);
const extended = mode === 'full';

async function auditPaths() {
  const root = new URL('../../../apps/anime-calendar/src/app/', import.meta.url);
  const pages = (await readdir(root, { recursive: true })).map(p => p.replaceAll('\\', '/')).filter(p => p.endsWith('/page.tsx'));
  const paths = pages.map(p => {
    const path = '/' + p.replace(/^\(app\)\//, '').replace(/(^|\/)page\.tsx$/, '');
    const id = /^\/(groups|lists)/.test(path) ? 21 : /^\/(users|characters)/.test(path) ? 1 : 502;
    const url = path.replace('[id]', id).replace('[ep]', '1').replace('[pid]', '1').replace('[key]', 'test');
    if (url.includes('[')) throw new Error('Add a fixture value for ' + path);
    return url;
  });
  return [...paths.sort(), '/friends?tab=search', '/settings?scope=server', '/manga?type=light_novel',
    ...['session', 'queue', 'lists', 'settings', 'votes', 'sessions', 'hosts'].map(view => '/groups/21?view=' + view)];
}

async function settle(page) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    for (const animation of document.getAnimations()) {
      if (animation instanceof CSSTransition) animation.finish();
    }
  });
}

async function verify(browser, { base, cookie }, { scenario, path, sidebar, id, widths }) {
  const ctx = await browser.newContext({
    viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce', timezoneId: 'Europe/Istanbul',
    serviceWorkers: 'block', locale: 'ru-RU',
  });
  const errors = [];
  const page = await ctx.newPage();
  const gate = { path: scenario?.api, started: Promise.withResolvers(), release: Promise.withResolvers() };
  page.setDefaultTimeout(12000);
  page.on('pageerror', e => errors.push(e.message.slice(0, 300)));
  let phase = 'navigation';
  let width = 1280;
  async function record(issues, metrics = {}) {
    const row = { path, id, sidebar, phase, width, ...metrics, issues };
    results.push(row);
    if (!issues.length) return;
    failures.push(row);
    console.error(JSON.stringify(row));
    await page.screenshot({ path: report + id + '-' + sidebar + '-' + width + '-' + phase + '.png', timeout: 5000 }).catch(() => {});
  }
  try {
    const cookies = [{ name: 'sidebar', value: sidebar, url: base }];
    if (!guest.has(path)) cookies.push({ name: 'anime_calendar_session', value: cookie, url: base });
    await ctx.addCookies(cookies);
    await ctx.route('**/*', route => fixture(route, base, gate));
    const response = await page.goto(base + path, { waitUntil: 'domcontentloaded' });
    if (!response?.ok() || (!guest.has(path) && guest.has(new URL(page.url()).pathname))) {
      throw new Error('Unexpected HTTP status or redirect: ' + response?.status() + ' ' + new URL(page.url()).pathname);
    }
    const before = new Map();
    if (scenario) {
      await page.locator('main').waitFor();
      const started = await Promise.race([gate.started.promise, sleep(12000, 'timeout', { ref: false })]);
      if (started === 'timeout') throw new Error('Missing fixture request ' + scenario.api);
      await page.locator('main').locator(scenario.block).first().waitFor();
      if (fault) await page.addStyleTag({ content: faults[fault] });
    } else {
      await page.locator(guest.has(path) ? 'body' : 'main').waitFor();
      await sleep(450);
    }
    for (phase of (scenario ? ['loading', 'ready'] : ['audit'])) {
      if (phase === 'ready') {
        gate.release.resolve();
        await page.locator('main').locator(scenario.ready).first().waitFor({ state: 'attached' });
        if (id === 'downloads') await page.locator('main details > summary h3').first().click();
        await sleep(150);
      }
      for (width of widths) {
        const height = width >= 1920 ? 1080 : width === 844 ? 390 : 800;
        await page.setViewportSize({ width, height });
        await settle(page);
        const metrics = await page.evaluate(measure, { scenario, loading: phase === 'loading', before: before.get(width) });
        if (phase === 'loading') before.set(width, metrics.geometry);
        await record([...metrics.issues, ...errors.splice(0)], { ...metrics, height, before: phase === 'ready' ? before.get(width) : undefined });
        if (extended && scenario && [390, 1280].includes(width) && phase === 'ready') {
          await page.screenshot({ path: report + id + '-' + sidebar + '-' + width + '.png' });
        }
      }
    }
  } catch (e) {
    await record([e.message.slice(0, 400), ...errors]);
  } finally {
    gate.release.resolve();
    await ctx.close();
  }
}

async function run(server) {
  const browser = await chromium.launch({ executablePath: process.env.LAYOUT_CHROMIUM || undefined, args: ['--enable-unsafe-swiftshader'] });
  try {
    if (!fault) await checkGraphs(browser, server, fixture);
    const tasks = [];
    for (const scenario of cases.slice(0, fault ? 1 : extended ? cases.length : 6)) {
      for (const sidebar of fault ? ['collapsed'] : ['collapsed', 'expanded']) {
        const sizes = extended && scenario.id === 'player' ? [...full, 844] : extended ? full : quick;
        const widths = fault ? [1280] : sizes.filter(w => w >= 768 || sidebar === 'collapsed');
        tasks.push({ scenario, sidebar, widths, path: scenario.path, id: scenario.id });
      }
    }
    if (extended && !fault) {
      const paths = await auditPaths();
      paths.forEach((path, i) => tasks.push({ id: 'route-' + i, path, sidebar: 'collapsed', widths: auditWidths }));
      console.log('Route audit: ' + paths.length + ' paths');
    }
    async function worker() {
      while (tasks.length) await verify(browser, server, tasks.shift());
    }
    await Promise.all(Array.from({ length: 3 }, worker));
  } finally {
    await browser.close();
  }
}

try {
  await isolatedServer(image, run);
} finally {
  await writeFile(report + 'results.json', JSON.stringify({ mode, image, fault, results, failures }, null, 2));
}
console.log(results.length + ' measurements, ' + failures.length + ' failures');
if (failures.length || !results.length) process.exitCode = 1;
