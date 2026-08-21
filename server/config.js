const path = require('path');
const os = require('os');
const loadEnv = require('./loadEnv');

loadEnv();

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

  rastrekApiKey: process.env.RASTREK_API_KEY || '',
  // O endpoint de listagem da Rastrek pode devolver posicao desatualizada
  // pra algum veiculo; por isso a posicao de cada um e atualizada
  // individualmente (placa por placa), num ciclo que se repete a cada
  // rastrekRefreshIntervalMs, com rastrekRequestSpacingMs de pausa entre
  // uma consulta e outra pra nao sobrecarregar a API deles.
  rastrekRefreshIntervalMs: Number(process.env.RASTREK_REFRESH_INTERVAL_MS) || 5 * 60 * 1000,
  rastrekRequestSpacingMs: Number(process.env.RASTREK_REQUEST_SPACING_MS) || 1500,
};
