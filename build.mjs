import { readFile } from 'node:fs/promises';
import { relative } from 'node:path';
import { build } from 'esbuild';

// A file:// page can load classic scripts, but not a graph of ES modules.
// Fonts and WebGL textures also need to be readable from the page's origin.
const check = process.argv.includes('--check');
const result = await build({
  entryPoints: ['app.js', 'style.css'],
  bundle: true,
  format: 'iife',
  target: 'es2020',
  loader: { '.webp': 'dataurl', '.woff2': 'dataurl' },
  outdir: 'dist',
  minify: true,
  legalComments: 'inline',
  write: !check
});

if (check) {
  await Promise.all(result.outputFiles.map(async file => {
    const saved = await readFile(file.path);
    if (!saved.equals(file.contents)) {
      throw new Error(relative(process.cwd(), file.path) + ' må oppdateres. Kjør npm run build.');
    }
  }));
}
