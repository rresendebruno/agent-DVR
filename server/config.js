const path = require('path');
const os = require('os');

const mediamtxBinName = os.platform() === 'win32' ? 'mediamtx.exe' : 'mediamtx';

module.exports = {
  httpPort: process.env.PORT || 3000,

  mediamtxBin: process.env.MEDIAMTX_BIN || path.join(__dirname, '..', 'mediamtx', mediamtxBinName),
  mediamtxConfig: path.join(__dirname, '..', 'mediamtx', 'mediamtx.yml'),
  mediamtxApiUrl: process.env.MEDIAMTX_API_URL || 'http://127.0.0.1:9997',
  mediamtxHlsPort: process.env.MEDIAMTX_HLS_PORT || 8888,

  dbFile: path.join(__dirname, 'data', 'db.json'),

  onvifTimeoutMs: 8000,
  statusCheckIntervalMs: 60000,
};
