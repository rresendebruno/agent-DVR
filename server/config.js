const path = require('path');

module.exports = {
  httpPort: process.env.PORT || 3000,

  mediamtxBin: process.env.MEDIAMTX_BIN || path.join(__dirname, '..', 'mediamtx', 'mediamtx.exe'),
  mediamtxConfig: path.join(__dirname, '..', 'mediamtx', 'mediamtx.yml'),
  mediamtxApiUrl: process.env.MEDIAMTX_API_URL || 'http://127.0.0.1:9997',
  mediamtxHlsPort: process.env.MEDIAMTX_HLS_PORT || 8888,

  dbFile: path.join(__dirname, 'data', 'db.json'),

  onvifTimeoutMs: 8000,
  statusCheckIntervalMs: 60000,
};
