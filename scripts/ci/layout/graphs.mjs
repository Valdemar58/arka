// Type checking cannot detect a missing WebGL layer or a renderer with no bound node attributes.
export async function checkGraphs(browser, {base, cookie}, fixture) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' });
  try {
    await context.addCookies([{ name: 'anime_calendar_session', value: cookie, url: base }]);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const nodes = [[0, 0], [100, 60], [-100, -60]].map(([x, y], i) => ({
      id: 502 + i, label: 'Graph fixture ' + i, x, y, size: 6, cluster: 1,
      genres: [], kind: 'other', format: 'TV', popularity: 100, episodes: 12,
    }));
    const clusters = [{ id: 1, name: 'Island', color: '#936edf', x: 0, y: 0, size: 3, top: [] }];
    const atlas = { nodes, clusters, edges: [[0, 1, 1, 0], [0, 2, 1, 0]], builtAt: 1 };
    const graph = { nodes, clusters, edges: [{ source: 502, target: 503, weight: 1, kind: 'relation' }] };
    await context.route('**/*', route => {
      const {pathname, origin} = new URL(route.request().url());
      if (origin === base && pathname === '/api/map') return route.fulfill({ json: { atlas, status: { state: 'idle' }, recs: [] } });
      if (origin === base && pathname === '/api/graph') return route.fulfill({ json: graph });
      return fixture(route, base, {});
    });
    for (const [path, placeholder, layer] of [
      ['/graph', 'Найти на карте', '.sigma-overlay'],
      ['/graph/legacy', 'Найти тайтл', '.sigma-mouse'],
    ]) {
      await page.goto(base + path, { waitUntil: 'domcontentloaded' });
      await page.locator(layer).waitFor();
      const search = page.getByPlaceholder(placeholder);
      await search.fill(nodes[0].label);
      await search.press('Enter');
      await page.getByRole('link', {name: /Открыть/}).and(page.locator('a[href="/anime/502"]')).last().waitFor();
      if (errors.length) throw new Error(path + ': ' + errors.join(', '));
    }
  } finally {
    await context.close();
  }
}
