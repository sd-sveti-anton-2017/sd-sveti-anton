// Zgradi predogled (ena datoteka, brez strežnika): node tools/build-demo.cjs
// Izhod: dist/demo.html in dist/demo-artifact.html (za objavo kot artefakt)
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const rd = p => fs.readFileSync(path.join(root, p), 'utf8');
let html = rd('frontend/index.html');
const b64 = f => 'data:image/png;base64,' + fs.readFileSync(path.join(root, 'frontend', f)).toString('base64');
const inline = f => '<script>\n' + rd(f).replace(/<\/script/gi, '<\\/script') + '\n</script>';
html = html.replace('src="logo.png"', 'src="' + b64('logo.png') + '"')
           .split('href="icon-192.png"').join('href="' + b64('icon-192.png') + '"')
           .replace('<!--DEMO-->\n<script src="config.js"></script>', inline('backend/src/engine.cjs') + '\n' + inline('tools/demo.js'))
           .replace('<title>ŠD Sveti Anton</title>', '<title>ŠD Sveti Anton – predogled</title>');
if (html.includes('src="config.js"')) throw new Error('config.js ni bil zamenjan');
const out = path.join(root, 'dist');
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'demo.html'), html);
const head = html.match(/<head>([\s\S]*?)<\/head>/)[1]
  .replace(/<meta charset[^>]*>\s*/, '').replace(/<meta name="viewport"[^>]*>\s*/, '')
  .replace('<title>ŠD Sveti Anton – predogled</title>', '<title>ŠD Sveti Anton</title>');
const body = html.match(/<body>([\s\S]*)<\/body>/)[1];
fs.writeFileSync(path.join(out, 'demo-artifact.html'), head.trim() + '\n' + body.trim() + '\n');
console.log('dist/demo.html in dist/demo-artifact.html sta pripravljena.');
