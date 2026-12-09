import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

export function validateProduct(value) {
  const { displayName, slug, identity } = value;
  if (typeof displayName !== 'string' || !/^[\p{L}\p{N}][\p{L}\p{M}\p{N} ._-]{0,62}[\p{L}\p{N}]$/u.test(displayName)) {
    throw Error('Invalid displayName in brand/product.json');
  }
  if (typeof slug !== 'string' || !/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(slug) || slug.length > 48) {
    throw Error('Invalid technical slug in brand/product.json');
  }
  for (const key of ['service','appId','packageName','windowsExecutable','linuxDesktop','deviceDirectory','mediaDirectory','updateBasename']) {
    if (typeof identity?.[key] !== 'string' || !/^[a-z0-9][a-z0-9._-]+$/i.test(identity[key])) throw Error('Invalid installation identity: ' + key);
  }
  return value;
}

export const configPath = fileURLToPath(new URL('./product.json', import.meta.url));
export const product = validateProduct(JSON.parse(await readFile(configPath, 'utf8')));

export function consumers({ displayName, slug, identity }, pkg) {
  const web = { displayName, slug, service: identity.service };
  const desktop = { ...web, mediaDirectory: identity.mediaDirectory, deviceDirectory: identity.deviceDirectory };
  const build = structuredClone(pkg);
  // Keep the Electron data directory, NSIS ID, executable, launcher and old blockmap URLs stable.
  build.name = identity.packageName;
  build.desktopName = identity.linuxDesktop;
  build.description = displayName + ' desktop media host';
  build.author = displayName + ' contributors';
  build.build.appId = identity.appId;
  build.build.productName = displayName;
  build.build.win.executableName = identity.windowsExecutable;
  build.build.nsis.shortcutName = displayName;
  build.build.artifactName = identity.updateBasename + '-${version}-${os}-${arch}.${ext}';
  build.build.linux.artifactName = identity.updateBasename + '.AppImage';
  return { web, desktop, build };
}
