/* eslint-disable no-empty */
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { spawn, execFileSync } = require('child_process');
const axios = require('axios');
const yaml = require('js-yaml');
const isDev = require('electron-is-dev');
const { infoLog, errorLog } = require('../utils/loggers');

// Path fixa "latest" na DO Spaces (mesmo bucket do player).
const REMOTE_BASE = 'https://publisherdev.nyc3.cdn.digitaloceanspaces.com/remote-service/latest';

const baseDir = () => path.join(os.homedir(), '.atmo-remote-service');
const markerPath = () => path.join(baseDir(), 'version');
const appImagePath = () => path.join(baseDir(), 'atmo-remote-service.AppImage');

const getInstalledVersion = () => {
  try {
    return fs.readFileSync(markerPath(), 'utf8').trim();
  } catch {
    return null;
  }
};

const downloadTo = async (url, dest) => {
  const res = await axios.get(url, { responseType: 'stream', timeout: 60000 });
  await new Promise((resolve, reject) => {
    const out = fs.createWriteStream(dest);
    res.data.pipe(out);
    out.on('finish', resolve);
    out.on('error', reject);
    res.data.on('error', reject);
  });
};

// electron-builder grava o sha512 do arquivo em base64.
const sha512Base64 = (file) =>
  crypto.createHash('sha512').update(fs.readFileSync(file)).digest('base64');

const installLinux = (tmpFile, version) => {
  fs.mkdirSync(baseDir(), { recursive: true });
  const dest = appImagePath();

  // Escreve via arquivo temporário + rename (atômico, evita ETXTBSY se houver
  // instância rodando sobre o mesmo path).
  const staging = `${dest}.new`;
  fs.copyFileSync(tmpFile, staging);
  fs.chmodSync(staging, 0o755);
  fs.renameSync(staging, dest);
  fs.unlinkSync(tmpFile);
  fs.writeFileSync(markerPath(), version);

  // Encerra instância antiga (senão o single-instance lock impede o novo de subir).
  try { execFileSync('pkill', ['-f', 'atmo-remote-service.AppImage'], { stdio: 'ignore' }); } catch {}

  // Sobe a nova versão escondida; o auto-launch do serviço cuida do boot seguinte.
  spawn(dest, ['--hidden'], { detached: true, stdio: 'ignore' }).unref();
};

const installWindows = (tmpFile, version) => {
  fs.mkdirSync(baseDir(), { recursive: true });

  // Encerra instância antiga (arquivo travado durante a instalação).
  try { execFileSync('taskkill', ['/F', '/IM', 'ATMO Remote Service.exe'], { stdio: 'ignore' }); } catch {}

  // NSIS silencioso (oneClick) — bloqueia até concluir.
  execFileSync(tmpFile, ['/S'], { stdio: 'ignore' });
  try { fs.unlinkSync(tmpFile); } catch {}
  fs.writeFileSync(markerPath(), version);

  // Best-effort: sobe o serviço já instalado (perUser). runAfterFinish do NSIS
  // e o auto-launch do serviço também cobrem isso.
  const exe = path.join(process.env.LOCALAPPDATA || '', 'Programs', 'atmo-remote-service', 'ATMO Remote Service.exe');
  try {
    if (fs.existsSync(exe)) spawn(exe, ['--hidden'], { detached: true, stdio: 'ignore' }).unref();
  } catch {}
};

// Garante que o ATMO Remote Service está instalado e atualizado nesta máquina.
// Não bloqueia o startup do player (chamada fire-and-forget).
const ensureRemoteService = async () => {
  try {
    if (isDev) {
      infoLog('ensureRemoteService: modo dev, ignorando');
      return;
    }
    const platform = process.platform;
    if (platform !== 'linux' && platform !== 'win32') {
      infoLog(`ensureRemoteService: plataforma ${platform} ainda não suportada`);
      return;
    }

    const manifestName = platform === 'linux' ? 'latest-linux.yml' : 'latest.yml';
    const { data: ymlText } = await axios.get(`${REMOTE_BASE}/${manifestName}`, {
      responseType: 'text',
      timeout: 15000,
    });
    const manifest = yaml.load(ymlText);
    const version = manifest && manifest.version;
    const file = (manifest && manifest.files && manifest.files[0]) || {};
    const fileName = file.url || manifest.path;
    const expectedSha512 = file.sha512 || manifest.sha512;

    if (!version || !fileName || !expectedSha512) {
      errorLog(`ensureRemoteService: manifesto inválido (${manifestName})`);
      return;
    }

    const installed = getInstalledVersion();
    if (installed === version) {
      infoLog(`ensureRemoteService: já atualizado (v${version})`);
      return;
    }

    infoLog(`ensureRemoteService: instalando v${version} (instalado: ${installed || 'nenhum'})`);

    const tmpFile = path.join(os.tmpdir(), fileName);
    await downloadTo(`${REMOTE_BASE}/${fileName}`, tmpFile);

    const actual = sha512Base64(tmpFile);
    if (actual !== expectedSha512) {
      errorLog('ensureRemoteService: sha512 não confere — abortando instalação');
      try { fs.unlinkSync(tmpFile); } catch {}
      return;
    }

    if (platform === 'linux') installLinux(tmpFile, version);
    else installWindows(tmpFile, version);

    infoLog(`ensureRemoteService: ATMO Remote Service v${version} instalado e iniciado`);
  } catch (err) {
    errorLog(`ensureRemoteService: falhou — ${err.message}`);
  }
};

module.exports = { ensureRemoteService };
