// Run from the checkout after installing apps/anime-calendar dependencies.
// An unpacked design kit can also use its own installation of sharp.
import { createRequire } from 'node:module';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { product, consumers } from '../config.mjs';
import { fileURLToPath } from 'node:url';
import { join, resolve } from 'node:path';
import assert from 'node:assert/strict';

const base = fileURLToPath(new URL('.', import.meta.url));
const require = createRequire(import.meta.url);
const sharp = require(require.resolve('sharp', { paths: [base, resolve(base, '../../apps/anime-calendar')] }));
const archive = process.argv.includes('--archive');
const check = process.argv.includes('--check');
const syncApps = check || process.argv.includes('--sync-apps');
assert.ok(!syncApps || !archive, 'Only the approved Arka design can be installed.');
const out = resolve(process.argv.slice(2).find(arg => arg !== '--archive') || join(base, 'exports'));
const source = async name => (await readFile(join(base, 'source', name + '.svg'), 'utf8'))
  .replaceAll('\r\n', '\n').replace('<title>Arka</title>', '<title>' + product.displayName + '</title>');
const put = async (path, data) => {
  const full = join(out, path);
  await mkdir(resolve(full, '..'), { recursive: true });
  await writeFile(full, data);
};
const png = async (svg, px) => sharp(Buffer.from(svg), { density: 576 })
  .resize(px, px, { fit: 'contain', background: '#00000000' }).png({ compressionLevel: 9 }).toBuffer();
const sizes = [16, 20, 22, 24, 28, 32, 36, 40, 44, 48, 64, 72, 96, 128, 180, 192, 256, 512, 1024];
const icoSizes = [16, 20, 24, 32, 40, 48, 64, 128, 256];

// PNG-compressed 32-bit entries for current Windows. The ICO directory encodes 256 as zero.
function ico(frames) {
  const header = Buffer.alloc(6 + frames.length * 16);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(frames.length, 4);
  let offset = header.length;
  frames.forEach(([px, bytes], index) => {
    const pos = 6 + 16 * index;
    header[pos] = header[pos + 1] = px % 256;
    header.writeUInt16LE(1, pos + 4);
    header.writeUInt16LE(32, pos + 6);
    header.writeUInt32LE(bytes.length, pos + 8);
    header.writeUInt32LE(offset, pos + 12);
    offset += bytes.length;
  });
  const result = Buffer.concat([header, ...frames.map(([, bytes]) => bytes)]);
  for (let i = 0; i < frames.length; ++i) {
    const pos = 6 + i * 16;
    const start = result.readUInt32LE(pos + 12);
    assert.deepEqual(result.subarray(start, start + result.readUInt32LE(pos + 8)), frames[i][1]);
    assert.equal(result.readUInt32BE(start + 16), result[pos] || 256);
  }
  return result;
}

const wordmark = await source(archive ? 'legacy-wordmark' : 'lettering');
const inks = { light: '#161D35', dark: '#F4F5FF' };
for (const name of archive ? ['horizon', 'portal', 'ribbon'] : ['arch']) {
  const svg = await source(name);
  const silhouette = svg.match(/<path fill="#6551DB" [^>]+\/>/)?.[0];
  if (archive) {
    const scene = await source(name + '-scene');
    await put(name + '/scene/arka.svg', scene);
    await put(name + '/scene/arka.png', await sharp(Buffer.from(scene), { density: 144 }).png().toBuffer());
  } else {
    // The standalone icon and the first letter always share the same master outline.
    assert.ok(silhouette, 'Missing base path in ' + name);
    await put(name + '/mark/arka.svg', svg);
    for (const [surface, color] of Object.entries(inks)) {
      const mono = svg.replace(/<path [\s\S]*<\/svg>/, silhouette.replace('#6551DB', color) + '\n</svg>');
      await put(name + '/mark/arka-on-' + surface + '.svg', mono);
    }
  }
  const small = !archive || name === 'horizon' ? await source(name + '-small') : svg;
  const frames = new Map();
  for (const px of sizes) {
    const data = await png(px <= 32 ? small : svg, px);
    const meta = await sharp(data).metadata();
    assert.equal(meta.width, px);
    assert.equal(meta.height, px);
    const rgba = await sharp(data).ensureAlpha().raw().toBuffer();
    assert.equal(rgba[3], 0);
    assert.equal(rgba[rgba.length - 1], 0);
    frames.set(px, data);
    await put(name + '/png/arka-' + px + '.png', data);
    if ([16, 22, 24, 32, 48, 64, 96, 128, 256, 512].includes(px)) {
      await put(name + '/linux/hicolor/' + px + 'x' + px + '/apps/arka.png', data);
    }
  }
  await put(name + '/linux/hicolor/scalable/apps/arka.svg', svg);
  await put(name + '/windows/Arka.ico', ico(icoSizes.map(px => [px, frames.get(px)])));
  await put(name + '/web/favicon.ico', ico([16, 32, 48].map(px => [px, frames.get(px)])));
  await put(name + '/web/favicon.svg', small);
  for (const [surface, color] of Object.entries(inks)) {
    let lockup = wordmark.replace(inks.light, color);
    if (archive) {
      await put('wordmark/arka-on-' + surface + '.svg', wordmark.replace(inks.dark, color));
      const group = wordmark.match(/<g [\s\S]*<\/g>/)[0].replace(inks.dark, color);
      lockup = svg.replace('viewBox="0 0 128 128" width="128"', 'viewBox="0 0 405 128" width="405"')
        .replace('</svg>', '<g transform="translate(144 18)">' + group + '</g></svg>');
    } else {
      lockup = lockup.replace('<title>rka</title>', '<title>' + product.displayName + '</title>\n  ' + silhouette.replace('#6551DB', color));
    }
    await put(name + '/logo/arka-on-' + surface + '.svg', lockup);
    await put(name + '/logo/arka-on-' + surface + '.png', await sharp(Buffer.from(lockup), { density: 288 }).png().toBuffer());
  }
  console.log(name, sizes.length, 'PNG sizes,', icoSizes.length, 'ICO sizes verified');
}

// Each app must be independently buildable from its existing Docker/packaging context.
if (syncApps) {
  const assets = [
    ['logo/arka-on-dark.svg', 'anime-calendar/public/arka.svg'],
    ['web/favicon.svg', 'anime-calendar/src/app/icon.svg'],
    ['logo/arka-on-dark.svg', 'desktop/src/arka.svg'],
    ['png/arka-512.png', 'desktop/src/icon.png'],
    ['windows/Arka.ico', 'desktop/src/icon.ico'],
  ];
  const file = path => resolve(base, '../../apps', path);
  const update = async (path, value) => {
    if (!check) return writeFile(file(path), value);
    const current = await readFile(file(path));
    const equal = typeof value === 'string' ? current.toString().replaceAll('\r\n', '\n') === value : current.equals(value);
    assert.ok(equal, path + ' differs from brand/product.json or the SVG masters. Run node brand/arka/export.mjs --sync-apps');
  };
  const json = x => JSON.stringify(x, null, 2);
  const pkg = JSON.parse(await readFile(file('desktop/package.json'), 'utf8'));
  const { web, desktop, build } = consumers(product, pkg);
  await Promise.all([
    update('anime-calendar/src/brand.json', json(web) + '\n'),
    update('desktop/src/brand.mjs', '// Generated by brand/arka/export.mjs\nexport const brand = Object.freeze(' + json(desktop) + ');\n'),
    update('desktop/package.json', json(build) + '\n'),
    ...assets.map(async ([src, dest]) => update(dest, await readFile(join(out, 'arch', src), src.endsWith('.svg') ? 'utf8' : undefined))),
  ]);
}
