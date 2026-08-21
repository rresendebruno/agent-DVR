const config = require('./config');
const db = require('./db');
const rastrekService = require('./rastrekService');

// Mantem um cache em memoria com a posicao de cada veiculo, atualizado em
// segundo plano — o endpoint HTTP que o navegador consulta a cada 15s so
// le esse cache (rapido, nao depende da Rastrek responder na hora).
//
// A atualizacao de verdade acontece devagar de proposito: uma placa por
// vez, com uma pausa entre cada consulta, repetindo o ciclo completo a
// cada poucos minutos. Isso existe porque o endpoint de listagem
// (GET /api/veiculos) as vezes devolve posicao desatualizada/errada pra
// algum veiculo especifico — o endpoint individual (GET /api/veiculo/:placa)
// e que da a posicao certa, mas consultar todo mundo de uma vez martelaria
// a API deles.
//
// So placas "monitoradas" (padrao: todas, a nao ser que o usuario desmarque
// alguma nas configuracoes do rastreamento) entram no ciclo de consulta —
// isso tambem deixa o ciclo mais rapido quando o usuario reduz a lista.

let cache = [];
let fullRoster = []; // TODAS as placas que a Rastrek conhece: [{ id, placa, descricao }]
let cycleCount = 0;
let refreshing = false;
let timer = null;

const ROSTER_REFRESH_EVERY_CYCLES = 12; // recarrega a lista de placas de tempos em tempos (pega veiculo novo/removido)

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isMonitored(id) {
  const o = db.get('vehicleOverrides').find({ id }).value();
  return !o || o.monitored !== false;
}

function getMonitoredRoster() {
  return fullRoster.filter((r) => isMonitored(r.id));
}

async function refreshRoster() {
  const vehicles = await rastrekService.listVehicles();
  fullRoster = vehicles.map((v) => ({ id: v.id, placa: v.placa, descricao: v.descricao }));

  const knownIds = new Set(fullRoster.map((r) => r.id));
  cache = cache.filter((v) => knownIds.has(v.id));
}

// Tira do cache quem foi desmarcado, sem esperar o proximo ciclo — assim a
// mudanca aparece no mapa na proxima vez que o navegador atualizar (15s),
// nao so daqui a ate 5 minutos.
function pruneUnmonitored() {
  const monitoredIds = new Set(getMonitoredRoster().map((r) => r.id));
  cache = cache.filter((v) => monitoredIds.has(v.id));
}

async function refreshOne(placa) {
  try {
    const vehicle = await rastrekService.getVehicleByPlate(placa);
    if (vehicle && Number.isFinite(vehicle.lat) && Number.isFinite(vehicle.lng)) {
      const idx = cache.findIndex((v) => v.id === vehicle.id);
      if (idx === -1) cache.push(vehicle);
      else cache[idx] = vehicle;
    }
  } catch (err) {
    console.error(`[trackingCache] falha ao atualizar ${placa}:`, err.message);
  }
}

// Busca so essas placas na hora (sem esperar o ciclo de 5min nem o
// espacamento entre consultas) — usado quando o usuario reativa uma placa
// que tava desmarcada, pra ela nao ficar sem posicao por minutos.
async function refreshNow(ids) {
  const idSet = new Set(ids);
  const targets = fullRoster.filter((r) => idSet.has(r.id));
  for (const { placa } of targets) {
    await refreshOne(placa);
  }
}

async function refreshCycle() {
  if (refreshing || !config.rastrekApiKey) return;
  refreshing = true;

  try {
    if (fullRoster.length === 0 || cycleCount % ROSTER_REFRESH_EVERY_CYCLES === 0) {
      await refreshRoster().catch((err) => {
        console.error('[trackingCache] falha ao atualizar lista de veiculos:', err.message);
      });
    }

    pruneUnmonitored();

    for (const { placa } of getMonitoredRoster()) {
      await refreshOne(placa);
      await sleep(config.rastrekRequestSpacingMs);
    }

    cycleCount += 1;
  } finally {
    refreshing = false;
  }
}

function start() {
  if (!config.rastrekApiKey) return;
  refreshCycle();
  timer = setInterval(refreshCycle, config.rastrekRefreshIntervalMs);
}

function stop() {
  if (timer) clearInterval(timer);
  timer = null;
}

function getVehicles() {
  return cache;
}

function getFullRoster() {
  return fullRoster;
}

module.exports = { start, stop, getVehicles, getFullRoster, pruneUnmonitored, refreshNow };
