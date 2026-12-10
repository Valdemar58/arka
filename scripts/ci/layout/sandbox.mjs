import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';

function docker(...args) {
  return execFileSync('docker', args, { encoding: 'utf8', timeout: 120000 }).trim();
}

async function waitFor(label, check) {
  for (let attempt = 0; attempt < 90; attempt++) {
    if (await check()) return;
    await sleep(500);
  }
  throw new Error('Timed out waiting for ' + label);
}

// No connection strings, user cookies or URLs from the environment. This stack
// owns its network, database and app. Only the HTTP port is published on loopback.
export async function isolatedServer(image, run) {
  if (!/^[a-z0-9][a-z0-9./:_-]*$/i.test(image)) throw new Error('Expected a local Docker image tag');
  const app = docker('image', 'inspect', '--format', '{{.Id}}', image);
  const name = 'ht-layout-' + randomBytes(8).toString('hex');
  const network = docker('network', 'create', '--opt', 'com.docker.network.bridge.enable_ip_masquerade=false', name);
  const containers = [];
  function start(...args) {
    const id = docker('run', '-d', '--network', name, ...args);
    containers.unshift(id);
    return id;
  }
  try {
    const password = randomBytes(24).toString('hex');
    const db = start('--network-alias', 'db', '--tmpfs', '/var/lib/postgresql/data',
      '-e', 'POSTGRES_USER=layout', '-e', 'POSTGRES_PASSWORD=' + password, 'postgres:17-alpine');
    await waitFor('PostgreSQL', () => {
      try { return docker('exec', db, 'pg_isready', '-h', '127.0.0.1', '-U', 'layout').includes('accepting connections'); }
      catch { return false; }
    });
    const web = start('-p', '127.0.0.1::5056', '-e', 'BACKGROUND_JOBS=0', '-e', 'DATABASE_IMPORT_SQLITE=off',
      '-e', 'DATABASE_DRIVER=postgres', '-e', 'PGHOST=db', '-e', 'PGUSER=layout', '-e', 'PGDATABASE=layout',
      '-e', 'PGPASSWORD=' + password, '-e', 'SESSION_SECRET=' + randomBytes(32).toString('hex'), app);
    const address = docker('port', web, '5056/tcp');
    if (!/^127\.0\.0\.1:\d+$/.test(address)) throw new Error('Expected an isolated local port');
    const base = 'http://' + address;
    await waitFor('application', async () => {
      try {
        const response = await fetch(base + '/api/health/database', { signal: AbortSignal.timeout(2000), redirect: 'error' });
        const status = await response.json();
        return response.ok && status.ok && status.database === 'postgres';
      } catch { return false; }
    });
    docker('exec', db, 'psql', '-U', 'layout', '-v', 'ON_ERROR_STOP=1', '-c',
      "INSERT INTO users (jellyfin_id, name, is_admin, created_at) VALUES ('layout', 'Тестовый зритель', 1, 1700000000)");
    const cookie = docker('exec', web, 'node', '-e',
      "require('iron-session').sealData({userId:1},{password:process.env.SESSION_SECRET}).then(console.log)");
    console.log('Isolated PostgreSQL ready, application image ' + app);
    await run({ base, cookie });
  } finally {
    try {
      if (containers.length) docker('rm', '-fv', ...containers);
    } finally {
      docker('network', 'rm', network);
    }
  }
}
