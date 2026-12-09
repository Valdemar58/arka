import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { consumers, product, validateProduct } from './config.mjs';

const pkg = JSON.parse(await readFile(new URL('../apps/desktop/package.json', import.meta.url), 'utf8'));
test('one manifest drives the UI, API and both packages without replacing the installed client', () => {
  const sample = validateProduct({ ...product, displayName: 'Кино Дома', slug: 'my-cinema' });
  const {web, desktop, build} = consumers(sample, pkg);
  for (const component of [web, desktop]) {
    assert.equal(component.displayName, sample.displayName);
    assert.equal(component.slug, sample.slug);
    assert.equal(component.service, 'home_theater');
  }
  assert.equal(build.build.productName, sample.displayName);
  assert.equal(build.build.nsis.shortcutName, sample.displayName);
  assert.equal(build.name, 'home-theater-desktop');
  assert.equal(build.productName, undefined, 'Electron userData is keyed by the original package name');
  assert.equal(build.build.appId, 'org.hometheater.desktop');
  assert.equal(build.build.win.executableName, 'home_theater');
  assert.equal(build.desktopName, 'home_theater.desktop');
  assert.equal(build.build.linux.artifactName, 'home_theater.AppImage');
  assert.equal(desktop.deviceDirectory, 'home_theater-device');
  assert.equal(desktop.mediaDirectory, 'home_theater');
});
test('rejects unsafe names and ambiguous technical identifiers', () => {
  for (const slug of ['..', 'Arka', 'арка', 'a--b', 'app/', 'a b', '']) {
    assert.throws(() => validateProduct({ ...product, slug }));
  }
  for (const displayName of ['', '<title>', 'A/B', 'Arka\n']) {
    assert.throws(() => validateProduct({ ...product, displayName }));
  }
});
