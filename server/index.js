const express = require('express');
const path = require('path');
const config = require('./config');
const db = require('./db');
const mediamtx = require('./mediamtxManager');
const onvifService = require('./onvifService');
const rtspService = require('./rtspService');
const dvrsRouter = require('./routes/dvrs');
const camerasRouter = require('./routes/cameras');
const panelsRouter = require('./routes/panels');
const screensRouter = require('./routes/screens');
const trackingRouter = require('./routes/tracking');
const trackingCache = require('./trackingCache');

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, '..', 'public')));

app.get('/api/config', (req, res) => {
  res.json({ hlsPort: config.mediamtxHlsPort });
});

app.use('/api/dvrs', dvrsRouter);
app.use('/api/cameras', camerasRouter);
app.use('/api/panels', panelsRouter);
app.use('/api/screens', screensRouter);
app.use('/api/tracking', trackingRouter);

async function checkAllDvrsStatus() {
  const dvrs = db.get('dvrs').value();
  for (const dvr of dvrs) {
    const online = dvr.mode === 'rtsp' ? await rtspService.checkOnline(dvr) : await onvifService.checkOnline(dvr);
    db.get('dvrs')
      .find({ id: dvr.id })
      .assign({ status: online ? 'online' : 'offline', lastCheckedAt: new Date().toISOString() })
      .write();
  }
}

// Os paths do MediaMTX sao mantidos em memoria pelo processo dele: toda vez
// que o MediaMTX (re)inicia, perde o registro das cameras ja cadastradas.
// Re-registra tudo que ja esta no banco antes de abrir o servidor.
async function reregisterAllCameras() {
  const cameras = db.get('cameras').value();
  for (const cam of cameras) {
    try {
      await mediamtx.addPath(cam.mediamtxPath, cam.rtspUri);
    } catch (err) {
      console.error(`[index] falha ao re-registrar ${cam.mediamtxPath}:`, err.message);
    }
  }
}

async function main() {
  mediamtx.spawnProcess();
  await mediamtx.waitUntilReady();
  await reregisterAllCameras();

  app.listen(config.httpPort, () => {
    console.log(`Painel disponivel em http://localhost:${config.httpPort}`);
  });

  setInterval(checkAllDvrsStatus, config.statusCheckIntervalMs);
  trackingCache.start();
}

main();

function shutdown() {
  mediamtx.stop();
  trackingCache.stop();
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
