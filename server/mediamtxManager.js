const { spawn } = require('child_process');
const fs = require('fs');
const config = require('./config');

let child = null;
let ready = false;

function log(...args) {
  console.log('[mediamtx]', ...args);
}

function spawnProcess() {
  if (!fs.existsSync(config.mediamtxBin)) {
    log(
      `binario nao encontrado em ${config.mediamtxBin}. Rode scripts/download-mediamtx.ps1 para baixa-lo. ` +
        'O painel vai subir mesmo assim, mas os videos nao vao tocar ate o MediaMTX estar disponivel.'
    );
    return;
  }

  child = spawn(config.mediamtxBin, [config.mediamtxConfig], {
    cwd: require('path').dirname(config.mediamtxBin),
  });

  child.stdout.on('data', (d) => log(d.toString().trim()));
  child.stderr.on('data', (d) => log(d.toString().trim()));
  child.on('exit', (code) => {
    log(`processo encerrado (codigo ${code})`);
    child = null;
    ready = false;
  });
}

async function waitUntilReady(timeoutMs = 15000) {
  if (!fs.existsSync(config.mediamtxBin)) return false;
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${config.mediamtxApiUrl}/v3/config/global/get`);
      if (res.ok) {
        ready = true;
        return true;
      }
    } catch {
      // ainda subindo, tenta de novo
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  log('API de controle nao respondeu a tempo');
  return false;
}

function isReady() {
  return ready;
}

async function addPath(name, rtspUri) {
  if (!ready) return;
  const res = await fetch(`${config.mediamtxApiUrl}/v3/config/paths/add/${encodeURIComponent(name)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      source: rtspUri,
      sourceOnDemand: true,
      sourceOnDemandStartTimeout: '10s',
      sourceOnDemandCloseAfter: '30s',
    }),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`MediaMTX recusou o path ${name}: ${res.status} ${text}`);
  }
}

async function getPathStatus(name) {
  try {
    const res = await fetch(`${config.mediamtxApiUrl}/v3/paths/get/${encodeURIComponent(name)}`);
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

async function deletePath(name) {
  if (!ready) return;
  await fetch(`${config.mediamtxApiUrl}/v3/config/paths/delete/${encodeURIComponent(name)}`, {
    method: 'DELETE',
  }).catch(() => {});
}

function stop() {
  if (child) child.kill();
}

module.exports = { spawnProcess, waitUntilReady, isReady, addPath, deletePath, getPathStatus, stop };
