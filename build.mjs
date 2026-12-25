// Bundles the game into docs/. The textures embedded in EZ-Tree are written out as files to keep game.js small.
import { build } from 'esbuild';
import { readFile, writeFile, mkdir } from 'fs/promises';
const out = 'docs';
await mkdir(`${out}/assets/tx`, { recursive: true });
let n = 0;
const textures = {
  name: 'extract-textures',
  setup(b) {
    b.onLoad({ filter: /ez-tree\.es\.js$/ }, async ({ path }) => {
      const src = await readFile(path, 'utf8');
      const files = [];
      const contents = src.replace(/(["'`])data:image\/(png|jpeg);base64,([A-Za-z0-9+\/=]+)\1/g, (m, q, type, data) => {
        const name = `assets/tx/t${n++}.${type === 'png' ? 'png' : 'jpg'}`;
        files.push(writeFile(`${out}/${name}`, Buffer.from(data, 'base64')));
        return JSON.stringify(name);
      });
      await Promise.all(files);
      return { contents, loader: 'js' };
    });
  },
};
await build({ entryPoints: ['src/main.js'], bundle: true, minify: true, format: 'esm', outfile: `${out}/game.js`, plugins: [textures] });
console.log('textures extracted:', n);
