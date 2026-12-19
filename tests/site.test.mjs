// Builds the site from vendor/shapez.io into a temp dir and serves it with packages/wiki-serve.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { serverBin } from './helpers/wiki-serve.mjs';

const ROOT = new URL('..', import.meta.url).pathname;
const have = fs.existsSync(path.join(ROOT, 'vendor/shapez.io/src'));

test('generates every page and serves it safely', { skip: !have && 'run ./build.sh first' }, async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'shapez-wiki-'));
  const site = path.join(tmp, 'site');
  execFileSync('node', ['dumper/dump.mjs', 'vendor/shapez.io', path.join(tmp, 'data.json'), path.join(site, 'icons')], { cwd: ROOT });
  execFileSync('node', ['gen/gen.mjs'], { cwd: ROOT, env: { ...process.env, DATA: path.join(tmp, 'data.json'), OUT: site } });
  for (const p of ['index.html', 'buildings/index.html', 'building/cutter/index.html', 'levels/index.html', 'upgrades/index.html', 'shapes/index.html', 'lab/index.html', 'tips/index.html', '404.html', 'search.json'])
    assert.ok(fs.existsSync(path.join(site, p)), p);
  const cutter = fs.readFileSync(path.join(site, 'building/cutter/index.html'), 'utf8');
  assert.match(cutter, /Cutter \(Quad\)/);
  assert.match(cutter, /0\.5 items\/s/);
  fs.writeFileSync(path.join(site, '.secret'), 'x');

  const port = 20000 + Math.floor(Math.random() * 20000);
  const srv = spawn(serverBin(), [String(port), site, '127.0.0.1', '--prod'], { cwd: ROOT, stdio: 'ignore' });
  try {
    const get = async (p, init) => { for (let i = 0; i < 50; i++) { try { return await fetch(`http://127.0.0.1:${port}${p}`, init); } catch { await sleep(100); } } throw new Error('server did not start'); };
    assert.equal((await get('/')).status, 200);
    assert.equal((await get('/levels/')).status, 200);
    const missing = await get('/nope');
    assert.equal(missing.status, 404);
    assert.match(await missing.text(), /cut in half/);
    assert.equal((await get('/.secret')).status, 404);
    assert.equal((await get('/icons/')).status, 404);
    assert.equal((await get('/', { method: 'POST' })).status, 405);
    assert.match((await get('/')).headers.get('content-security-policy'), /default-src 'self'/);
  } finally { srv.kill(); fs.rmSync(tmp, { recursive: true, force: true }); }
});
