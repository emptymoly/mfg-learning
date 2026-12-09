import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');

const tokensCss = fs.readFileSync(path.join(root, 'styles/tokens.css'), 'utf8');
const wbCss = fs.readFileSync(path.join(root, 'styles/workbench.css'), 'utf8');

const result = await esbuild.build({
  entryPoints: [path.join(root, 'packages/nc-ui/main.js')],
  bundle: true,
  format: 'iife',
  target: ['es2022'],
  minify: false,
  write: false
});

const bundledJs = result.outputFiles[0].text.replace(/<\/script>/gi, '<\\/script>');

const html = `<!DOCTYPE html>
<html lang="ko">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>NC 실습실 — CNC 선반 · 머시닝센터 실기 교육</title>
  <style>
${tokensCss}
${wbCss}
  </style>
</head>
<body>
  <div id="app" class="edu-shell"></div>
  <script>
${bundledJs}
  </script>
</body>
</html>
`;

fs.mkdirSync(path.join(root, 'dist'), { recursive: true });
const outPath = path.join(root, 'dist/index.html');
fs.writeFileSync(outPath, html, 'utf8');
const kb = (Buffer.byteLength(html, 'utf8') / 1024).toFixed(1);
console.log(`BUILT ${outPath} (${kb} KB)`);
