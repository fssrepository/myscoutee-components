import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import pkg from '../package.json' with { type: 'json' };

const target = process.argv[2];
assert.ok(['angular', 'react'].includes(target));
assert.equal(pkg.name, '@fssrepository/myscoutee-components');
assert.match(pkg.version, /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-snapshot)?$/);
if (process.env.GITHUB_REF_TYPE === 'tag') {
  assert.ok(!pkg.version.endsWith('-snapshot'), 'A snapshot cannot be published from a release tag');
  assert.equal(process.env.GITHUB_REF_NAME, 'v' + pkg.version);
}
const dist = join('packages', target, 'dist');
const output = join('build/packages', target);
await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });
const [info] = JSON.parse(
  execFileSync('npm', ['pack', './' + dist, '--json', '--ignore-scripts', '--pack-destination', output])
);
assert.equal(info.name, pkg.name);
assert.equal(info.version, pkg.version + '-' + target);
const files = new Set(info.files.map((file) => file.path));
for (const path of [
  'styles/fonts.css',
  'assets/fonts/roboto/400.css',
  'assets/fonts/material-icons/material-icons.woff2',
  'LICENSE'
]) {
  assert.ok(files.has(path), 'Missing ' + path);
}
if (target === 'react') {
  for (const path of files) {
    if (/\.(js|d\.ts)$/.test(path)) {
      assert.doesNotMatch(await readFile(join(dist, path), 'utf8'), /['"](@angular\/|@shared\/)/);
    }
  }
  for (const entry of ['index', 'core', 'forms', 'cards', 'foundation', 'date']) {
    assert.ok(files.has(entry + '.d.ts') && files.has(entry + '.js'));
    await import(pathToFileURL(join(dist, entry + '.js')));
  }
  const api = await import(pathToFileURL(join(dist, 'index.js')));
  for (const name of ['SmartList', 'InfoCard', 'FormFlow', 'ImageCarousel', 'AppMenu', 'DateInput', 'UiDateUtils'])
    assert.ok(api[name], name);
  assert.ok(files.has('style.css'));
}
console.log(info.filename, info.integrity);
