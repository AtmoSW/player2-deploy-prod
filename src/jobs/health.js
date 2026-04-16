const fs = require('fs').promises;
const path = require('path');
const os = require('os');
const axios = require('../http/axiosConfig');
const si = require('systeminformation');
const { getConfigKey } = require('../../config/getConfigKey');
const { getHash } = require('../globalState');
const { infoLog, errorLog } = require('../utils/loggers');

const BUFFER_DIR = path.join(os.homedir(), '.playerv2');
const BUFFER_FILE = path.join(BUFFER_DIR, 'health-buffer.json');

let versaoPlayerCache;
const getVersaoPlayer = () => {
  if (versaoPlayerCache !== undefined) return versaoPlayerCache;
  try {
    versaoPlayerCache = require('../../package.json').version;
  } catch {
    versaoPlayerCache = null;
  }
  return versaoPlayerCache;
};

const ensureBufferDir = async () => {
  await fs.mkdir(BUFFER_DIR, { recursive: true });
};

const readBuffer = async () => {
  try {
    const raw = await fs.readFile(BUFFER_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

const writeBuffer = async (items) => {
  await ensureBufferDir();
  await fs.writeFile(BUFFER_FILE, JSON.stringify(items), 'utf8');
};

/**
 * Coleta CPU (%), RAM (%), disco (% do volume com maior uso).
 */
const collectSample = async () => {
  const [cpuData, memData, fsSizes] = await Promise.all([
    si.currentLoad(),
    si.mem(),
    si.fsSize(),
  ]);

  const cpu = Math.round((cpuData.currentLoad ?? 0) * 100) / 100;
  const ramTotal = memData.total || 1;
  const ram = Math.round((memData.used / ramTotal) * 10000) / 100;

  let disco = 0;
  if (fsSizes && fsSizes.length) {
    const main = fsSizes.reduce((a, b) => ((a.use ?? 0) >= (b.use ?? 0) ? a : b));
    disco = Math.round((main.use ?? 0) * 100) / 100;
  }

  return {
    cpu,
    ram,
    disco,
    temperatura: null,
    versao_player: getVersaoPlayer(),
    created_at: new Date().toISOString(),
  };
};

const collectHealth = async () => {
  try {
    const sample = await collectSample();
    const buf = await readBuffer();
    buf.push(sample);
    await writeBuffer(buf);
  } catch (e) {
    errorLog(`Health collect: ${e.message}`);
  }
};

const flushHealth = async () => {
  const hash = getHash();
  if (!hash) {
    return;
  }

  let baseUrl;
  try {
    baseUrl = await getConfigKey('healthEndpoint');
  } catch (e) {
    return;
  }
  if (!baseUrl) {
    return;
  }

  const buf = await readBuffer();
  if (buf.length === 0) {
    return;
  }

  const url = `${baseUrl.replace(/\/$/, '')}/batch/${hash}`;

  try {
    await axios.post(url, { items: buf }, { timeout: 60000 });
    await writeBuffer([]);
    infoLog(`Health: enviado lote (${buf.length} amostras)`);
  } catch (e) {
    const status = e.response?.status;
    errorLog(`Health flush falhou${status ? ` (${status})` : ''}: ${e.message}`);
  }
};

let collectIntervalId = null;
let flushIntervalId = null;

const healthJob = async () => {
  const collectMs = (await getConfigKey('healthCollectTime')) ?? 60000;
  const flushMs = (await getConfigKey('healthFlushTime')) ?? 600000;

  collectIntervalId = setInterval(() => {
    collectHealth();
  }, collectMs);

  flushIntervalId = setInterval(() => {
    flushHealth();
  }, flushMs);

  await collectHealth();
  await flushHealth();
};

const cleanupHealthJobs = () => {
  if (collectIntervalId) {
    clearInterval(collectIntervalId);
    collectIntervalId = null;
  }
  if (flushIntervalId) {
    clearInterval(flushIntervalId);
    flushIntervalId = null;
  }
};

module.exports = { healthJob, cleanupHealthJobs };
