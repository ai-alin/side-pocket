// 在临时目录打包，检查商店包的文件和 manifest，不碰日常用的 dist/。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

test('商店包只带运行文件，manifest 保留版本但去掉开发用的 key', (t) => {
  const temp = mkdtempSync(join(tmpdir(), 'side-pocket-pack-test-'));
  t.after(() => rmSync(temp, { recursive: true, force: true }));
  const script = fileURLToPath(new URL('../scripts/pack.mjs', import.meta.url));
  const manifest = JSON.parse(readFileSync(new URL('../manifest.json', import.meta.url), 'utf8'));
  assert.ok(Object.hasOwn(manifest, 'key'), '源 manifest 必须有 key 才能检验打包是否删掉它');

  execFileSync(process.execPath, [script, '.'], { cwd: temp });
  const archive = join(temp, `side-pocket-${manifest.version}.zip`);
  const listing = execFileSync('unzip', ['-l', archive], { encoding: 'utf8' });
  const files = listing.split('\n').map((line) => line.match(/^\s*\d+\s+\S+\s+\S+\s+(.+)$/)?.[1]).filter(Boolean);
  for (const name of ['manifest.json', 'background.js', 'sidepanel.html']) assert.ok(files.includes(name), name);
  for (const dir of ['_locales', 'icons']) assert.ok(files.some((name) => name.startsWith(`${dir}/`) && !name.endsWith('/')), dir);
  for (const dir of ['tests', 'design', 'store', 'scripts', 'node_modules', '.git']) {
    assert.ok(!files.some((name) => name === dir || name.startsWith(`${dir}/`)), dir);
  }
  const packed = JSON.parse(execFileSync('unzip', ['-p', archive, 'manifest.json'], { encoding: 'utf8' }));
  assert.equal(Object.hasOwn(packed, 'key'), false);
  assert.equal(packed.version, manifest.version);
});
