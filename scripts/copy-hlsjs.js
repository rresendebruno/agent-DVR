// Copia o build ja pronto do hls.js (de node_modules) para public/vendor,
// pra servir localmente sem depender de CDN.
const fs = require('fs');
const path = require('path');

const src = path.join(__dirname, '..', 'node_modules', 'hls.js', 'dist', 'hls.min.js');
const destDir = path.join(__dirname, '..', 'public', 'vendor');
const dest = path.join(destDir, 'hls.min.js');

if (!fs.existsSync(src)) {
  console.warn('[copy-hlsjs] hls.js nao encontrado em node_modules, pulei a copia.');
  process.exit(0);
}

fs.mkdirSync(destDir, { recursive: true });
fs.copyFileSync(src, dest);
console.log('[copy-hlsjs] hls.min.js copiado para public/vendor/');
