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
 * Windows: lê % de atividade do disco via WMI/CIM (similar ao Task Manager).
 */
const readWindowsDiskActivePercent = async () => {
  try {
    const runPs = async (ps) => {
      const { stdout } = await execFileAsync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], {
        windowsHide: true,
        timeout: 15000,
        encoding: 'utf8',
      });
      return String(stdout).trim();
    };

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

    try {
      const wmicOut = await runPs([
        `wmic path Win32_PerfFormattedData_PerfDisk_PhysicalDisk where "Name like '0%'" get Name,PercentDiskTime /format:list`,
      ].join(' '));
      let percent = null;
      let currentIsDisk0 = false;
      for (const line of String(wmicOut).split(/\r?\n/)) {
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

/**
 * Linux: lê /proc/diskstats em 2 momentos com intervalo de ~1s e calcula
 *   delta(io_time_ms) / interval_ms * 100  → equivalente ao %util do iostat.
 * Pega o disco principal (sd*, nvme*, mmcblk*, vd*, xvd*) com maior atividade.
 */
const readLinuxDiskActivePercent = async () => {
  const parseDiskstats = (raw) => {
    const disks = [];
    for (const line of String(raw).split('\n')) {
      const parts = line.trim().split(/\s+/);
      if (parts.length < 14) continue;
      const name = parts[2];
      if (/^(loop|dm-|ram|sr|fd|md|zram)/.test(name)) continue;
      // Ignora partições; mantém só o disco-pai (sda, nvme0n1, mmcblk0, vda, xvda)
      if (/^sd[a-z]+\d+$/.test(name)) continue;
      if (/^nvme\d+n\d+p\d+$/.test(name)) continue;
      if (/^mmcblk\d+p\d+$/.test(name)) continue;
      if (/^vd[a-z]+\d+$/.test(name)) continue;
      if (/^xvd[a-z]+\d+$/.test(name)) continue;
      // Campo 13 (índice 12) = "time spent doing I/Os" em ms (estatística kernel)
      const ioTime = parseInt(parts[12], 10);
      if (Number.isNaN(ioTime)) continue;
      disks.push({ name, ioTime });
    }
    return disks;
  };

  try {
    const t1 = Date.now();
    const raw1 = await fs.readFile('/proc/diskstats', 'utf8');
    const s1 = parseDiskstats(raw1);
    if (s1.length === 0) return null;

    await new Promise((r) => setTimeout(r, 1000));

    const t2 = Date.now();
    const raw2 = await fs.readFile('/proc/diskstats', 'utf8');
    const s2 = parseDiskstats(raw2);
    if (s2.length === 0) return null;

    const intervalMs = t2 - t1;
    if (intervalMs <= 0) return null;

    const before = Object.fromEntries(s1.map((d) => [d.name, d.ioTime]));
    let maxPercent = 0;
    for (const d of s2) {
      if (!(d.name in before)) continue;
      const delta = d.ioTime - before[d.name];
      if (delta < 0) continue;
      const pct = (delta / intervalMs) * 100;
      if (pct > maxPercent) maxPercent = pct;
    }
    return Math.min(100, Math.max(0, Math.round(maxPercent * 100) / 100));
  } catch {
    return null;
  }
};

/**
 * macOS: usa `iostat -d -c 2 -w 1` para obter throughput e IOPS no último 1s.
 * Não há %util nativo; estimamos em %:
 *   max(throughput_pct, iops_pct), capeando em 100.
 * Limites usados (saturação típica de SSD/NVMe consumer):
 *   500 MB/s e 5000 IOPS = 100%
 */
const readMacOSDiskActivePercent = async () => {
  try {
    const { stdout } = await execFileAsync('iostat', ['-d', '-c', '2', '-w', '1'], {
      timeout: 5000,
      encoding: 'utf8',
    });
    const lines = String(stdout).split('\n').map((l) => l.trim()).filter(Boolean);
    // Saída típica:
    //                  disk0
    //         KB/t   tps   MB/s
    //        16.00     0     0.00     ← cumulativa (descartar)
    //        12.34   123     1.50     ← último intervalo de 1s
    const numericLines = lines.filter((l) => /^\d/.test(l));
    if (numericLines.length < 2) return null;
    const last = numericLines[numericLines.length - 1].split(/\s+/);
    const tps = parseFloat(last[1]);
    const mbps = parseFloat(last[2]);
    if (Number.isNaN(tps) && Number.isNaN(mbps)) return null;

    const MAX_TPS = 5000;
    const MAX_MBPS = 500;
    const tpsPct = Number.isNaN(tps) ? 0 : (tps / MAX_TPS) * 100;
    const mbpsPct = Number.isNaN(mbps) ? 0 : (mbps / MAX_MBPS) * 100;
    const pct = Math.max(tpsPct, mbpsPct);
    return Math.min(100, Math.max(0, Math.round(pct * 100) / 100));
  } catch {
    return null;
  }
};

/**
 * % de "atividade" do disco (similar ao Gerenciador de Tarefas no Windows).
 * Não tem relação com % de espaço usado (armazenamento).
 */
const readDiskActivePercentFallback = async () => {
  try {
    if (process.platform === 'win32') return await readWindowsDiskActivePercent();
    if (process.platform === 'linux') return await readLinuxDiskActivePercent();
    if (process.platform === 'darwin') return await readMacOSDiskActivePercent();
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

let sistemaOperacionalCache;

/** Tenta extrair a build NT do Windows a partir das fontes disponíveis. */
const detectWindowsBuild = (info) => {
  const candidates = [
    String(info?.build || '').trim(),
    String(info?.release || '').trim(),
    String(os.release() || '').trim(),
  ];
  for (const c of candidates) {
    const m = String(c).match(/(\d{4,6})$/);
    if (m) {
      const n = parseInt(m[1], 10);
      if (!Number.isNaN(n)) return n;
    }
  }
  return NaN;
};

/**
 * Devolve um nome amigável do SO:
 *   - "Windows 10" / "Windows 11"
 *   - "Ubuntu 22.04" / "Debian 12"
 *   - "macOS 14.4.1"
 * Cacheado: SO não muda durante a execução do player.
 */
const getSistemaOperacional = async () => {
  if (sistemaOperacionalCache !== undefined) return sistemaOperacionalCache;

  let label = null;

  try {
    const info = await si.osInfo();
    const platform = String(info?.platform || process.platform || '').toLowerCase();
    const distroRaw = String(info?.distro || '').replace(/^Microsoft\s+/i, '').trim();
    const releaseRaw = String(info?.release || '').trim();

    const isWindows = platform === 'win32' || platform === 'windows' || /windows/i.test(distroRaw) || process.platform === 'win32';
    const isMac = platform === 'darwin' || /darwin|mac\s*os/i.test(distroRaw) || process.platform === 'darwin';
    const isLinux = platform === 'linux' || process.platform === 'linux';

    if (isWindows) {
      const build = detectWindowsBuild(info);
      if (Number.isNaN(build)) {
        label = 'Windows';
      } else if (build >= 22000) {
        label = 'Windows 11';
      } else {
        label = 'Windows 10';
      }
    } else if (isMac) {
      label = releaseRaw ? `macOS ${releaseRaw}` : 'macOS';
    } else if (isLinux) {
      const distro = distroRaw || 'Linux';
      label = releaseRaw ? `${distro} ${releaseRaw}` : distro;
    } else {
      label = distroRaw || os.type() || process.platform;
      if (releaseRaw && !label.includes(releaseRaw)) label += ` ${releaseRaw}`;
    }
  } catch {
    if (process.platform === 'win32') {
      const m = String(os.release()).match(/(\d{4,6})$/);
      const build = m ? parseInt(m[1], 10) : NaN;
      label = Number.isNaN(build) ? 'Windows' : (build >= 22000 ? 'Windows 11' : 'Windows 10');
    } else if (process.platform === 'darwin') {
      label = `macOS ${os.release()}`.trim();
    } else {
      label = `${os.type()} ${os.release()}`.trim();
    }
  }

  if (label) {
    label = label.replace(/\s+/g, ' ').trim();
    if (label.length > 128) label = label.slice(0, 128);
  }

  sistemaOperacionalCache = label || null;
  return sistemaOperacionalCache;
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
  const [cpuData, memData, sistemaOperacional] = await Promise.all([
    si.currentLoad(),
    si.mem(),
    getSistemaOperacional(),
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
    sistema_operacional: sistemaOperacional,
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
