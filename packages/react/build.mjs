import { cp, glob, readFile, rm, writeFile } from 'node:fs/promises';
import { basename, resolve } from 'node:path';
import { build } from 'esbuild';
import { rollup } from 'rollup';
import { dts } from 'rollup-plugin-dts';
import postcss from 'postcss';
import selectorParser from 'postcss-selector-parser';
import { compile } from 'sass';

const source = JSON.parse(await readFile('../../package.json', 'utf8'));
const { peerDependencies, dependencies } = JSON.parse(await readFile('package.json', 'utf8'));
const { name, author, license, repository, publishConfig, engines } = source;
const version = source.version + '-react';
const entries = {
  index: 'src/index.ts',
  foundation: 'src/foundation.ts',
  cards: 'src/cards.tsx',
  core: 'src/smart-list.tsx',
  forms: 'src/controls/index.ts',
  date: 'src/controls/date.tsx'
};
await rm('dist', { recursive: true, force: true });
const result = await build({
  entryPoints: entries,
  outdir: 'dist',
  format: 'esm',
  target: 'es2022',
  bundle: true,
  splitting: true,
  metafile: true,
  external: [...Object.keys(peerDependencies), ...Object.keys(dependencies)]
});
for (const path of Object.keys(result.metafile.inputs)) {
  if (path.includes('node_modules/@angular/')) throw new Error('Angular runtime in React build: ' + path);
}
const types = await rollup({ input: entries, plugins: [dts({ tsconfig: resolve('tsconfig.json') })] });
await types.write({ dir: 'dist', entryFileNames: '[name].d.ts', chunkFileNames: '[name]-[hash].d.ts' });
await types.close();

// Keep both renderers on the original component styles. Scope selectors to
// React's data-ui host instead of relying on Angular view encapsulation.
const components = [];
for await (const path of glob('../common/src/lib/components/**/*.scss')) {
  components.push({ path, selector: basename(path, '.scss') });
}
const tags = new Map(components.map(({ selector }) => [selector, '[data-ui="' + selector + '"]']));
tags.set('mat-icon', '.material-icons');
const css = [];
for (const { path, selector } of components.sort((a, b) => a.path.localeCompare(b.path))) {
  const host = tags.get(selector);
  const sheet = postcss.parse(compile(path, { style: 'compressed' }).css);
  sheet.walkRules((rule) => {
    if (selector === 'app-menu-palettes' || rule.parent.name === 'keyframes') return;
    rule.selector = selectorParser((list) =>
      list.each((item) => {
        let scoped = false;
        item.walkTags((tag) => {
          if (tag.value === selector) scoped = true;
          if (tags.has(tag.value)) tag.replaceWith(selectorParser.string({ value: tags.get(tag.value) }));
        });
        item.walkPseudos((pseudo) => {
          if (pseudo.value === '::ng-deep') pseudo.remove();
          if (pseudo.value === ':host' || pseudo.value === ':host-context') {
            const context = pseudo.value === ':host-context';
            const value = pseudo.nodes.join(',');
            pseudo.replaceWith(
              selectorParser.string({ value: context ? value + ' ' + (scoped ? '' : host) : host + value })
            );
            scoped = true;
          }
        });
        if (!scoped) item.prepend(selectorParser.string({ value: ':where(' + host + ') ' }));
      })
    ).processSync(rule.selector);
  });
  css.push(sheet.toString());
}
await writeFile('dist/style.css', css.join('\n'));
await cp('../common/styles', 'dist/styles', { recursive: true });
for (const file of ['LICENSE', 'README.md', 'CHANGELOG.md', 'BRANDING.md', 'CONTRIBUTING.md'])
  await cp('../../' + file, 'dist/' + file);
const exports = Object.fromEntries(
  Object.keys(entries).map((entry) => [
    entry === 'index' ? '.' : './' + entry,
    { types: './' + entry + '.d.ts', default: './' + entry + '.js' }
  ])
);
await writeFile(
  'dist/package.json',
  JSON.stringify(
    {
      name,
      version,
      author,
      license,
      engines,
      repository: { ...repository, directory: 'packages/react' },
      publishConfig,
      type: 'module',
      sideEffects: ['**/*.css', '**/*.scss'],
      main: './index.js',
      types: './index.d.ts',
      exports: {
        ...exports,
        './style.css': './style.css',
        './styles': { sass: './styles/index.scss' },
        './styles/fonts.css': './styles/fonts.css',
        './styles/*': { sass: './styles/_*.scss' }
      },
      peerDependencies,
      dependencies
    },
    null,
    2
  ) + '\n'
);
