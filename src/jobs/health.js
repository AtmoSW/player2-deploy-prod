const fs = require('fs').promises;
const fsSync = require('fs');
const path = require('path');
const os = require('os');
const { execFile } = require('child_process');
const { promisify } = require('util');
const axios = require('../http/axiosConfig');
const si = require('systeminformation');
const { getConfigKey } = require('../../config/getConfigKey');
const { getHash } = require('../globalState');
const { infoLog, errorLog } = require('../utils/loggers');

const execFileAsync = promisify(execFile);

/**
 * % de "atividade" do disco (similar ao Gerenciador de Tarefas no Windows).
 * Não tem relação com % de espaço usado (armazenamento).
 */
const readDiskActivePercentFallback = async () => {
  try {
    if (process.platform !== 'win32') return null;
    const runPs = async (ps) => {
      const { stdout } = await execFileAsync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], {
        windowsHide: true,
        timeout: 15000,
        encoding: 'utf8',
      });
      return String(stdout).trim();
    };

    // 1) WMI/CIM por instância do Disco 0 com média (mais parecido com o Task Manager)
    // Observação: em algumas máquinas o Get-Counter falha por contadores ausentes/desabilitados,
    // então evitamos depender dele aqui.
    try {
      const out = await runPs([
        `$vals = @();`,
        `for ($i=0; $i -lt 5; $i++) {`,
        `  $row = (Get-CimInstance -ClassName Win32_PerfFormattedData_PerfDisk_PhysicalDisk |`,
        `    Where-Object { $_.Name -like '0*' } | Sort-Object Name | Select-Object -First 1);`,
        `  if ($null -ne $row -and $row.PercentDiskTime -ne $null) { $vals += [double]$row.PercentDiskTime }`,
        `  Start-Sleep -Seconds 1`,
        `};`,
        `if (-not $vals -or $vals.Count -lt 1) { '' } else { [math]::Round(($vals | Measure-Object -Average).Average, 2) }`,
      ].join(' '));
      const n = parseFloat(String(out).trim().replace(',', '.'));
      if (!Number.isNaN(n) && n >= 0) return Math.min(100, n);
    } catch {
      /* continua */
    }

    // 2) Último fallback: WMIC (ambientes legados)
    try {
      const wmicOut = await runPs([
        `wmic path Win32_PerfFormattedData_PerfDisk_PhysicalDisk where "Name like '0%'" get Name,PercentDiskTime /format:list`,
      ].join(' '));
      let percent = null;
      let currentIsDisk0 = false;
      for (const line of String(wmicOut).split(/\\r?\\n/)) {
        const l = line.trim();
        if (!l) continue;
        const mName = l.match(/^Name=(.+)$/i);
        if (mName) {
          currentIsDisk0 = String(mName[1]).trim().startsWith('0');
          continue;
        }
        const mVal = l.match(/^PercentDiskTime=(.+)$/i);
        if (mVal && currentIsDisk0) {
          const n = parseFloat(String(mVal[1]).trim().replace(',', '.'));
          if (!Number.isNaN(n) && n >= 0) {
            percent = Math.min(100, n);
            break;
          }
        }
      }
      if (percent != null) return percent;
    } catch {
      /* continua */
    }

    return null;
  } catch {
    return null;
  }
};

/** Mesma pasta de ~/.playerv2/config/config.json (hash) e resolucao.json */
const BUFFER_DIR = path.join(os.homedir(), '.playerv2', 'config');
const BUFFER_FILE = path.join(BUFFER_DIR, 'health-buffer.json');
const LEGACY_BUFFER_FILE = path.join(os.homedir(), '.playerv2', 'health-buffer.json');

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
 * Garante ~/.playerv2/config/health-buffer.json (síncrono).
 * Roda ao carregar o módulo e no início dos jobs — não depende de getConfigKey nem de ordem async.
 */
const ensureHealthBufferFileSync = () => {
  try {
    fsSync.mkdirSync(BUFFER_DIR, { recursive: true });
    if (!fsSync.existsSync(BUFFER_FILE) && fsSync.existsSync(LEGACY_BUFFER_FILE)) {
      try {
        fsSync.renameSync(LEGACY_BUFFER_FILE, BUFFER_FILE);
      } catch {
        fsSync.copyFileSync(LEGACY_BUFFER_FILE, BUFFER_FILE);
      }
    }
    if (!fsSync.existsSync(BUFFER_FILE)) {
      fsSync.writeFileSync(BUFFER_FILE, '[]', 'utf8');
    }
  } catch (e) {
    console.error('[Health] ensureHealthBufferFileSync:', e.message, BUFFER_FILE);
  }
};

/** Cria o arquivo se ainda não existir e registra no log (após loggers estarem prontos). */
const initHealthBufferFile = async () => {
  ensureHealthBufferFileSync();
  try {
    if (fsSync.existsSync(BUFFER_FILE)) {
      infoLog(`Health: buffer em ${BUFFER_FILE}`);
    }
  } catch (e) {
    errorLog(`Health init: ${e.message}`);
  }
};

/**
 * Coleta CPU (%), RAM (%) e disco_ativo (% de atividade do disco).
 */
const collectSample = async () => {
  const [cpuData, memData] = await Promise.all([
    si.currentLoad(),
    si.mem(),
  ]);

  const cpu = Math.round((cpuData.currentLoad ?? 0) * 100) / 100;
  const ramTotal = memData.total || 1;
  const ram = Math.round((memData.used / ramTotal) * 10000) / 100;

  let disco_ativo = null;
  const active = await readDiskActivePercentFallback();
  if (active != null && !Number.isNaN(active)) {
    disco_ativo = Math.round(Math.min(100, Math.max(0, active)) * 100) / 100;
  }

  return {
    cpu,
    ram,
    disco_ativo,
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
  await initHealthBufferFile();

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

/**
 * Coleta métricas atuais e envia o lote na hora (comando "saude" no teclado).
 * Não altera os intervalos do healthJob.
 */
const sendHealthNow = async () => {
  if (!getHash()) {
    errorLog('Health imediato: nenhum hash configurado');
    return;
  }
  try {
    infoLog('Health: envio imediato (comando saude)');
    await collectHealth();
    await flushHealth();
  } catch (e) {
    errorLog(`Health imediato: ${e.message}`);
  }
};

ensureHealthBufferFileSync();

module.exports = {
  healthJob,
  cleanupHealthJobs,
  ensureHealthBufferFileSync,
  sendHealthNow,
};
