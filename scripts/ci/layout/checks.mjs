// Paths in this table have controlled slow requests and must render real content.
export const cases = [
  // id, path, deferred API, measured block, ready marker, required action(s)
  ['catalog', '/browse', '/api/browse', '.poster-grid > :first-child', '.poster-grid a[href="/anime/502"]',
    ['select[aria-label="Сортировка"]', '.catalog-filter-action button, .catalog-filters input, .catalog-filters button']],
  ['title', '/anime/502', '/api/anime/502', '.title-layout', '[data-title-action-row]',
    ['a[href="/anime/502/watch/1"]', '[data-title-action-row] button[aria-haspopup="menu"]']],
  ['player', '/anime/502/watch/1', '/api/anime/502/episodes', '.watch-stage', '[data-ep]', ['#watch-tools-releases']],
  ['room', '/groups/21', '/api/shared-lists/21', '.page-standard', 'section[aria-label="Сеанс"]', ['a[aria-label="Изменить сеанс"]']],
  ['home', '/', '/api/home', '.page-wide', 'a[href^="/downloads?device=pc"]', ['a[href="/downloads"]', 'a[href="/groups"]']],
  ['downloads', '/downloads?device=pc1', '/api/desktop/downloads', '.page-wide', 'details > summary h3', ['details > summary']],
  ['editor', '/groups/21?view=session&session=31', '/api/shared-lists/21', '.page-wide', '[data-session-ep]', ['button[type="submit"]', 'a[href="/groups/21"]']],
  ['hosts', '/groups/21?view=hosts&session=31', '/api/shared-lists/21', '.page-wide', 'article button[aria-label^="Серия"]', ['a[href="/groups/21"]']],
  ['franchise', '/franchise/502', '/api/franchise/502', '.page-wide', 'a[href="/anime/502"]', ['a[href$="/glossary"]']],
  ['profile', '/users/2', '/api/users/2/stats', '.page-showcase', '#awards', ['[tabindex="0"]:has(> [role=tooltip])']],
  ['week', '/calendar?view=week&mode=all', '/api/calendar', '.page-fluid', 'section button:has(img)', ['section button:has(img)']],
  ['graph', '/anime/502/relations', '/api/anime/502/relations', '.page-showcase', '.origin-top-left svg line', ['button[aria-label="Крупнее"]', 'button[aria-label="Весь граф"]']],
].map(([id, path, api, block, ready, actions]) => ({ id, path, api, block, ready, actions }));

export const quick = [320, 1280, 1920];
export const full = [320, 360, 390, 768, 1024, 1279, 1280, 1440, 1536, 1920, 2560, 3440];
export const auditWidths = [320, 390, 768, 1024, 1280, 1920, 3440];

// Executed in the page. A root overflow check alone misses a button hidden by
// display:none, clipping or a flex row collapsing it to zero.
export function measure({ scenario, loading, before }) {
  const issues = [];
  const overflow = document.documentElement.scrollWidth - innerWidth;
  if (overflow > 0) issues.push('document-overflow');
  if (!scenario) return { overflow, issues };
  const main = document.querySelector('main');
  const box = main.querySelector(scenario.block)?.getBoundingClientRect();
  const geometry = box && { x: box.x, width: box.width, height: box.height };
  if (loading && !main.querySelector('[aria-busy=true], .animate-pulse')) issues.push('missing-skeleton');
  if (!box?.width || !box.height) issues.push('missing-block');
  if (before && box) {
    const keys = scenario.id === 'player' ? ['x', 'width', 'height'] : ['x', 'width'];
    if (keys.some(key => Math.abs(before[key] - box[key]) > 1)) issues.push('skeleton-drift');
  }
  function fits(el) {
    const rect = el.getBoundingClientRect();
    if (rect.width < 8 || rect.height < 8 || rect.left < -1 || rect.right > innerWidth + 1 ||
        !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false;
    for (let p = el.parentElement; p && p !== main; p = p.parentElement) {
      const css = getComputedStyle(p), b = p.getBoundingClientRect();
      if (['clip', 'hidden'].includes(css.overflowX) && (rect.left < b.left - 1 || rect.right > b.right + 1)) return false;
    }
    return true;
  }
  if (!loading) {
    for (const selector of scenario.actions) {
      if (![...main.querySelectorAll(selector)].some(fits)) issues.push('missing-action: ' + selector);
    }
    if (scenario.id === 'week') {
      const cards = [...main.querySelectorAll(scenario.ready)];
      if (!cards.length || cards.some(b => b.scrollWidth > b.clientWidth + 1)) issues.push('week-card-overflow');
    }
    if (scenario.id === 'catalog') {
      const columns = getComputedStyle(main.querySelector('.poster-grid')).gridTemplateColumns.split(' ').length;
      if (innerWidth <= 390 && columns !== 2) issues.push('mobile-columns');
      if (innerWidth >= 1280 && (box?.width < 155 || box?.width > 211)) issues.push('poster-width');
    }
    if (scenario.id === 'hosts' && main.querySelectorAll('article').length !== 4) issues.push('missing-hosts');
  }
  return { overflow, geometry, issues };
}
