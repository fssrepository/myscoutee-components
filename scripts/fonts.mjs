import { copyFile, glob, mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// The npm workspaces share one installation above both package roots.
const modules = fileURLToPath(new URL('../node_modules/', import.meta.url));
for (const [source, files, destination] of [
  ['@fontsource/roboto', ['LICENSE', '{300,400,500}.css', 'files/*-{300,400,500}-normal.{woff,woff2}'], 'roboto'],
  ['material-icons', ['LICENSE', 'iconfont/{filled.css,material-icons.woff,material-icons.woff2}'], 'material-icons']
]) {
  const root = join(modules, source);
  for (const pattern of files) {
    let count = 0;
    for await (const name of glob(pattern, { cwd: root })) {
      const file = join('dist/assets/fonts', destination, name.replace(/^iconfont\//, ''));
      await mkdir(dirname(file), { recursive: true });
      await copyFile(join(root, name), file);
      count++;
    }
    if (!count) throw new Error('Missing font files in ' + source + '/' + pattern);
  }
}
