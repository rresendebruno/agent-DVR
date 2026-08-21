// Copia o build ja pronto do Leaflet (de node_modules) para public/vendor,
// pra servir localmente sem depender de CDN (o painel de rastreamento
// precisa do mapa mesmo sem acesso a um CDN externo).
const fs = require('fs');
const path = require('path');

const pkgDir = path.join(__dirname, '..', 'node_modules', 'leaflet', 'dist');
const destDir = path.join(__dirname, '..', 'public', 'vendor', 'leaflet');

if (!fs.existsSync(pkgDir)) {
  console.warn('[copy-leaflet] leaflet nao encontrado em node_modules, pulei a copia.');
  process.exit(0);
}

fs.mkdirSync(path.join(destDir, 'images'), { recursive: true });
fs.copyFileSync(path.join(pkgDir, 'leaflet.js'), path.join(destDir, 'leaflet.js'));
fs.copyFileSync(path.join(pkgDir, 'leaflet.css'), path.join(destDir, 'leaflet.css'));

for (const file of fs.readdirSync(path.join(pkgDir, 'images'))) {
  fs.copyFileSync(path.join(pkgDir, 'images', file), path.join(destDir, 'images', file));
}

console.log('[copy-leaflet] leaflet copiado para public/vendor/leaflet/');

// Plugin de agrupamento de marcadores (veiculos muito proximos viram uma
// bolha com o total, em vez de marcadores empilhados um em cima do outro).
const clusterPkgDir = path.join(__dirname, '..', 'node_modules', 'leaflet.markercluster', 'dist');
if (fs.existsSync(clusterPkgDir)) {
  fs.copyFileSync(
    path.join(clusterPkgDir, 'leaflet.markercluster.js'),
    path.join(destDir, 'leaflet.markercluster.js')
  );
  fs.copyFileSync(path.join(clusterPkgDir, 'MarkerCluster.css'), path.join(destDir, 'MarkerCluster.css'));
  fs.copyFileSync(
    path.join(clusterPkgDir, 'MarkerCluster.Default.css'),
    path.join(destDir, 'MarkerCluster.Default.css')
  );
  console.log('[copy-leaflet] leaflet.markercluster copiado para public/vendor/leaflet/');
} else {
  console.warn('[copy-leaflet] leaflet.markercluster nao encontrado em node_modules, pulei a copia.');
}
