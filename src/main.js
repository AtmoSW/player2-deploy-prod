const {
  app, BrowserWindow, ipcMain, globalShortcut, shell, powerMonitor, desktopCapturer session,
} = require('electron');
const axios = require('./http/axiosConfig');
const os = require('os');
const Jimp = require('jimp');
const path = require('path');
const ws = require('windows-shortcuts');
const AutoLaunch = require('auto-launch');
const FormData = require('form-data');
const home = require('os').homedir();
const fs = require('fs').promises;
const { autoUpdater } = require('electron-updater');
const rimraf = require('rimraf');
const isDev = require('electron-is-dev');
const { initialPlaylist } = require('./http/initialPlaylist');
const { checkNewMedias } = require('./utils/playlist/checkNewMedias');
const {
  getPlaylist, getPlaylistIndex, getPlaylistIsUpdated, setPlaylistIsUpdated,
  setPlaylistIndex, getPrioritaryMedia, setHash, getHash, getLargura, getAltura,
} = require('./globalState');
const { getConfigKey } = require('../config/getConfigKey');
const { infoLog, errorLog } = require('./utils/loggers');
const { fileExists } = require('./utils/checkIfFileExists');
const { deletePlayerData } = require('./utils/logout');

let mainWindow;

function githubFallback() {
  autoUpdater.setFeedURL({
    provider: 'github',
    repo: 'player2-deploy-prod',
    owner: 'AtmoSW',
    private: true,
    token: 'b1d5604c2e776966477a5a797a59b73f5d7a9969',
  });
  autoUpdater.checkForUpdatesAndNotify();
}

async function checkSelectiveUpdate() {
  if (isDev) {
    infoLog('checkSelectiveUpdate: modo dev, usando githubFallback');
    githubFallback();
    return;
  }
  try {
    const hash = getHash();
    if (!hash || hash === 'PLAYER_INVALID_HASH') {
      infoLog(`checkSelectiveUpdate: hash inválido (${hash}), usando githubFallback`);
      githubFallback();
      return;
    }

    const listaCacheEndpoint = await getConfigKey('listaCacheEndpoint');
    const baseMatch = listaCacheEndpoint && listaCacheEndpoint.match(/^(https?:\/\/[^/]+\/api\/publicador)\//i);
    if (!baseMatch) {
      infoLog(`checkSelectiveUpdate: endpoint inválido (${listaCacheEndpoint}), usando githubFallback`);
      githubFallback();
      return;
    }

    const updateCheckUrl = `${baseMatch[1]}/maquina/update-check/${hash}?current_version=${app.getVersion()}`;
    infoLog(`checkSelectiveUpdate: consultando ${updateCheckUrl}`);
    const response = await axios.get(updateCheckUrl, { timeout: 10000 });
    infoLog(`checkSelectiveUpdate: resposta = ${JSON.stringify(response.data)}`);

    if (response.data?.update === true) {
      infoLog(`checkSelectiveUpdate: atualização disponível — ${response.data.version} via ${response.data.url_base}`);
      autoUpdater.allowDowngrade = true;
      autoUpdater.setFeedURL({
        provider: 'generic',
        url: response.data.url_base,
        channel: 'latest',
      });
      autoUpdater.checkForUpdates();
    } else {
      infoLog('checkSelectiveUpdate: sem atualização disponível, usando githubFallback');
      githubFallback();
    }
  } catch (err) {
    errorLog(`Verificação de atualização seletiva falhou: ${err.message}`);
    githubFallback();
  }
}

// Permite autoplay com áudio sem interação do usuário (necessário para lives e vídeos com som)
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

// Configuração para lidar com certificados SSL
app.commandLine.appendSwitch('--ignore-certificate-errors');
app.commandLine.appendSwitch('--ignore-ssl-errors');
app.commandLine.appendSwitch('--ignore-certificate-errors-spki-list');

// Aceleração de hardware para decodificação de vídeo (crítico para hardware fraco como J4005)
// Sem esses flags o Chromium decodifica VP9/H264 em software, usando 100% de CPU
app.commandLine.appendSwitch('ignore-gpu-blocklist');             // Usa GPU mesmo em hardware com drivers problemáticos
app.commandLine.appendSwitch('enable-gpu-rasterization');         // Rasterização via GPU (reduz carga na CPU)
app.commandLine.appendSwitch('enable-zero-copy');                 // Frames de vídeo ficam na GPU sem copiar para RAM
app.commandLine.appendSwitch('enable-accelerated-video-decode'); // Habilita decodificação de vídeo por hardware

// Linux: VAAPI (Intel Media Driver) para decode VP9/H264 por hardware
if (process.platform === 'linux') {
  app.commandLine.appendSwitch('enable-features', 'VaapiVideoDecoder,VaapiVideoEncoder,CanvasOopRasterization');
  app.commandLine.appendSwitch('use-gl', 'egl');
}

// Windows: D3D11 para decode por hardware
if (process.platform === 'win32') {
  app.commandLine.appendSwitch('enable-features', 'D3D11VideoDecoder,CanvasOopRasterization');
}

// Handler para eventos de certificado (permite conexões com certificados inválidos em dev)
app.on('certificate-error', (event, webContents, url, error, certificate, callback) => {
  // Em produção, você pode querer validar o certificado aqui
  // Por enquanto, aceita todos os certificados para evitar erros de SSL
  event.preventDefault();
  callback(true);
});

const alConfig = { name: 'Player2', isHidden: true };
const autoLauncher = new AutoLaunch(alConfig);

async function deleteFolderSync(folderPath) {
  try {
    const arquivos = await fs.readdir(`${home}/${folderPath}`);
    for (const arquivo of arquivos) {
      await fs.unlink(`${home}/${folderPath}/${arquivo}`);
    }
    infoLog('Arquivos deletados com sucesso!');
  } catch (err) {
    errorLog(`Erro ao deletar arquivos: ${err.message}`);
  }
}

autoLauncher.isEnabled().then((isEnabled) => {
  if (isEnabled) return;
  autoLauncher.enable();
}).catch((e) => errorLog(`Erro ao habilitar auto-launch: ${e.message}`));

async function createWindow() {
  const largura = await getLargura('resolucao');
  const altura = await getAltura('resolucao');

  const numberLargura = Number(largura);
  const numberAltura = Number(altura);

  const newWindow = new BrowserWindow({
    x: 0,
    y: 0,
    frame: false,
    titleBarStyle: 'hidden',
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false,
      webSecurity: true
    },
    show: false,
    icon: path.join(__dirname, './img/logo_atmo_256_transparente.png'),
  });
  newWindow.loadFile('./src/index.html');
  if (numberLargura === 0) {
    newWindow.setFullScreen(true);
  } else {
    newWindow.setSize(numberLargura, numberAltura);
    newWindow.setFullScreen(false);
  }

  newWindow.removeMenu();

  let devMode = false;

  globalShortcut.register('CommandOrControl+0', () => {
    devMode = alternarDevMode(devMode);
  });

  const shortcutPath = `${home}/Desktop/DS Player 2.lnk`;
  const shortcutExists = await fileExists(shortcutPath);
  if (os.platform() === 'win32' && !shortcutExists) {
    const checkFile = await fileExists(`${home}/AppData/Local/ds2/DSPlayer2Name.exe`);
    if (checkFile) {
      ws.create(shortcutPath, `${home}/AppData/Local/ds2/DSPlayer2Name.exe`);
    }
  }

  autoUpdater.autoInstallOnAppQuit = true;

  checkSelectiveUpdate();

  setInterval(() => {
    checkSelectiveUpdate();
  }, 900000);

  // Configurações adicionais do webContents para SSL
  newWindow.webContents.on('certificate-error', (event, url, error, certificate, callback) => {
    // Aceita certificados mesmo com erros (útil para desenvolvimento e alguns servidores)
    event.preventDefault();
    callback(true);
  });

  // Detecta falha de carregamento em subframes (iframes de templates, YouTube, etc.)
  // Quando um iframe falha (ERR_CONNECTION_CLOSED, ERR_NAME_NOT_RESOLVED, etc.),
  // notifica o renderer para pular para a próxima mídia e evitar tela preta
  newWindow.webContents.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL, isMainFrame) => {
    // -3 = ERR_ABORTED: navegação cancelada normalmente (ex: troca de src), ignorar
    if (!isMainFrame && errorCode !== -3) {
      errorLog(`Subframe falhou ao carregar: ${validatedURL} - ${errorDescription} (${errorCode})`);
      newWindow.webContents.send('subframe-load-failed');
    }
  });

  newWindow.once('ready-to-show', async () => {
    newWindow.webContents.send('verifica-arquivos');
    newWindow.webContents.send('check-hash');
    await checkNewMedias();
    newWindow.show();
  });

  return newWindow;
}

ipcMain.handle('get-desktop-sources', async () => {
  const sources = await desktopCapturer.getSources({ types: ['screen'] });
  return sources.map(source => ({
    id: source.id,
    name: source.name,
    display_id: source.display_id,
  }));
});

ipcMain.handle('get-desktop-sources', async () => {
  const sources = await desktopCapturer.getSources({ types: ['screen'] });
  return sources.map(source => ({
    id: source.id,
    name: source.name,
    display_id: source.display_id,
  }));
});

app.whenReady().then(createWindow).then(async (win) => {
  mainWindow = win;

  const playlistEndpoint = await getConfigKey('playlistEndpoint');
  const apiOrigin = new URL(playlistEndpoint).origin;

  // Injeta o parâmetro origin na URL do embed do YouTube
  session.defaultSession.webRequest.onBeforeRequest(
    { urls: ['*://www.youtube.com/embed/*', '*://www.youtube-nocookie.com/embed/*'] },
    (details, callback) => {
      const url = new URL(details.url);
      let changed = false;
      if (!url.searchParams.has('origin')) {
        url.searchParams.set('origin', apiOrigin);
        changed = true;
      }
      callback(changed ? { redirectURL: url.toString() } : {});
    },
  );

  // Substitui Referer/Origin inválidos (file://) nas requisições ao YouTube
  session.defaultSession.webRequest.onBeforeSendHeaders(
    { urls: ['*://*.youtube.com/*', '*://*.youtube-nocookie.com/*', '*://*.ytimg.com/*', '*://*.googlevideo.com/*'] },
    (details, callback) => {
      const headers = { ...details.requestHeaders };
      const refererKey = Object.keys(headers).find((k) => k.toLowerCase() === 'referer') || 'Referer';
      const referer = headers[refererKey] || '';
      if (!referer || referer.startsWith('file://')) {
        headers[refererKey] = `${apiOrigin}/`;
        headers['Origin'] = apiOrigin;
      }
      callback({ requestHeaders: headers });
    },
  );

  powerMonitor.on('suspend', () => {
    infoLog('Sistema entrou em modo de suspensão/descanso.');
  });

  powerMonitor.on('resume', () => {
    infoLog('Sistema retornou da suspensão. Aguardando a rede reiniciar (10s)...');
    setTimeout(() => {
      if (mainWindow) {
        mainWindow.webContents.send('system-resume');
        infoLog('Evento system-resume enviado ao renderer.');
      }
    }, 10000);
  });
});

ipcMain.on('exit-app', () => {
  app.exit();
});

ipcMain.on('close-app', (event) => {
  app.quit();
});

ipcMain.on('relaunch-app', () => {
  if (process.platform === 'linux') {
    const options = {};
    options.execPath = process.env.APPIMAGE;
    options.args = ['--appimage-extract-and-run'];
    app.relaunch(options);
    app.exit(0);
  } else {
    app.relaunch();
    app.exit();
  }
});

ipcMain.on('download-medias', async () => {
  await initialPlaylist(mainWindow);
});

ipcMain.on('set-hash', (event, hash) => {
  setHash(hash);
  checkSelectiveUpdate();
});

ipcMain.on('force-update', () => {
  const currentHash = getHash();
  infoLog(`Forçando verificação de atualização — hash: ${currentHash || '(vazio)'}`);
  checkSelectiveUpdate();
});

ipcMain.on('get-playlist', (event) => {
  const playlist = getPlaylist();
  const index = getPlaylistIndex();
  const isUpdated = getPlaylistIsUpdated();
  const playlistObj = {
    playlist,
    index,
    isUpdated,
  };
  event.reply('play-media', playlistObj);
});

ipcMain.on('play-prioritary', (event) => {
  const media = getPrioritaryMedia();
  event.reply('play-prioritary-media', media);
});

ipcMain.on('update-playlist', (event, bool) => {
  setPlaylistIsUpdated(bool);
});

ipcMain.on('set-playlist-index', (event, index) => {
  setPlaylistIndex(index);
});

ipcMain.on('get-updated-current-media', (event, mediaId) => {
  if (!mediaId) return;
  const playlist = getPlaylist();
  const media = playlist.find((m) => m.id === mediaId) || null;
  event.reply('current-media-updated', media);
});

ipcMain.on('check-new-medias', async () => {
  const result = await checkNewMedias();
  if (result && result.hasChanged) {
    if (result.removedIds && result.removedIds.length > 0) {
      // Notifica o renderer para remover elementos do DOM que foram removidos da playlist
      mainWindow.webContents.send('remove-media-elements', result.removedIds);
    }
    // Notifica o renderer que a playlist foi atualizada (conteúdo, duração, agendamento ou parâmetros mudaram)
    mainWindow.webContents.send('updated-playlist');
  }
});

ipcMain.on('reload', async () => {
  const newWindow = await createWindow();
  mainWindow.close();
  mainWindow = newWindow;
});

ipcMain.on('screenshot', () => {
  const timestamp = new Date().getTime();
  try {
    mainWindow.webContents.capturePage().then(async (image) => {
      const hash = getHash();
      const screenshotEndpoint = await getConfigKey('screenshotEndpoint');
      const screenshotEndpointWithHash = `${screenshotEndpoint}/${hash}`;

      // Trabalha em memória ao invés de I/O no disco
      const screenshotBuffer = image.toJPEG(10);
      const imageResizer = await Jimp.read(screenshotBuffer);
      const thumbnailBuffer = await imageResizer.resize(200, 112).getBufferAsync(Jimp.MIME_JPEG);

      const fileSize = screenshotBuffer.length;

      const form = new FormData();

      form.append('capture', screenshotBuffer, `${timestamp}.jpeg`);

      const thumbnailField = screenshotEndpointWithHash.startsWith('https://api.publicador.atmodigital.com') ? 'capture_thumbnail' : 'thumb';

      form.append(thumbnailField, thumbnailBuffer, `${timestamp}_thumb.jpeg`);

      const formHeaders = {
        headers: {
          'Content-Length': fileSize,
          Accept: '*/*',
          'Accept-Encoding': 'gzip, deflate, br',
          Connection: 'keep-alive',
          ...form.getHeaders(),
        },
      };

      await axios.post(screenshotEndpointWithHash, form.getBuffer(), formHeaders);

      infoLog('screenshot da tela enviado para a API com sucesso');
    }).catch((error) => {
      console.error(`erro ao processar screenshot: ${error.message}`);
      errorLog(`erro ao processar screenshot: ${error.message}`);
    });
  } catch (e) {
    console.error(`erro ao tentar tirar screenshot da tela: ${e.message}`);
    errorLog(`erro ao tentar tirar screenshot da tela: ${e.message}`);
  }
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow().then((win) => {
      mainWindow = win;
    });
  }
});

autoUpdater.on('checking-for-update', () => {
  infoLog('autoUpdater: verificando atualização...');
  mainWindow.webContents.send('checking_for_update');
});

autoUpdater.on('update-available', (info) => {
  infoLog(`autoUpdater: atualização disponível — ${JSON.stringify(info)}`);
  mainWindow.webContents.send('update_available');
});

autoUpdater.on('update-not-available', async (info) => {
  infoLog(`autoUpdater: sem atualização disponível — ${JSON.stringify(info)}`);
  mainWindow.webContents.send('update_not_available');

  const pathExists = await fileExists('C:\\atmo_player');
  if (process.platform === 'win32' && pathExists) {
    rimraf('C:\\atmo_player', () => infoLog('Player antigo removido com sucesso!'));
    shell.openPath('..\\scripts\\remove-files-desktop.bat');
    shell.openPath('..\\scripts\\remove-trusted.reg');
  }
});

autoUpdater.on('download-progress', (progressObj) => {
  infoLog(`autoUpdater: baixando ${progressObj.percent.toFixed(1)}%`);
  mainWindow.webContents.send('download_progress', {
    percent: progressObj.percent,
  });
});

autoUpdater.on('update-downloaded', (info) => {
  infoLog(`autoUpdater: download concluído — ${JSON.stringify(info)}`);
  mainWindow.webContents.send('update_downloaded');
  infoLog('autoUpdater: reiniciando para aplicar atualização em 5s...');
  setTimeout(() => {
    autoUpdater.quitAndInstall(true, true);
  }, 5000);
});

autoUpdater.on('error', (err) => {
  errorLog(`autoUpdater: erro — ${err.message}`);
  mainWindow.webContents.send('error_update', { error: err });
});

ipcMain.on('close-app', (event) => {
  app.quit();
});

ipcMain.on('removeFolder', (event, folderPath) => {
  deleteFolderSync(folderPath);
});

ipcMain.on('logout', async () => {
  try {
    infoLog('Executando logout - deletando dados do player...');
    await deletePlayerData();
    infoLog('Logout concluído com sucesso');
    app.quit();
  } catch (err) {
    errorLog(`Erro ao executar logout: ${err.message}`);
    app.quit();
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

const alternarDevMode = (devMode) => {
  if (devMode === false) {
    console.log('Dev Mode ativado');

    const registerCtrlShiftI = globalShortcut.register('CommandOrControl+Shift+I', () => {
      console.log('CommandOrControl+Shift+I is pressed');
      mainWindow.webContents.openDevTools();
    });

    const registerF11 = globalShortcut.register('F11', () => {
      console.log('F11 is pressed');
      if (mainWindow.isFullScreen()) {
        mainWindow.setFullScreen(false);
      } else {
        mainWindow.setFullScreen(true);
      }
    });

    if (!registerCtrlShiftI) {
      console.log('CommandOrControl+Shift+I registration failed');
    }

    if (!registerF11) {
      console.log('F11 registration failed');
    }

    return true;
  }
  console.log('Dev Mode desativado');
  globalShortcut.unregister('CommandOrControl+Shift+I');
  globalShortcut.unregister('F11');
  if (mainWindow.webContents.isDevToolsOpened()) {
    mainWindow.webContents.closeDevTools();
  }

  return false;
};
