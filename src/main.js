const {
  app, BrowserWindow, ipcMain, globalShortcut, shell,
} = require('electron');
const axios = require('axios');
const https = require('https');

axios.interceptors.request.use((config) => {
  config.httpsAgent = new https.Agent({ rejectUnauthorized: false });
  return config;
});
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

let mainWindow;

const alConfig = { name: 'Player2', isHidden: true };
const autoLauncher = new AutoLaunch(alConfig);

async function deleteFolderSync(folderPath) {
  try {
    const arquivos = await fs.readdir(`${home}/${folderPath}`);
    arquivos.forEach(async arquivo => {
      await fs.unlink(`${home}/${folderPath}/${arquivo}`);
    });
    console.log('Arquivos deletados com sucesso!');
  } catch (err) {
    console.error('Erro ao deletar arquivos:', err);
  }
}

autoLauncher.isEnabled().then((isEnabled) => {
  if (isEnabled) return;
  autoLauncher.enable();
}).catch((e) => console.log(e));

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
  
  newWindow.removeMenu(true);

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

  if (isDev === false) {
    autoUpdater.setFeedURL({
      provider: 'github',
      repo: 'player2-deploy-prod',
      owner: 'AtmoSW',
      private: true,
      token: 'b1d5604c2e776966477a5a797a59b73f5d7a9969',
    });
  }

  autoUpdater.autoInstallOnAppQuit = true;

  autoUpdater.checkForUpdatesAndNotify();

  setInterval(() => {
    autoUpdater.checkForUpdatesAndNotify();
  }, 900000);

  newWindow.once('ready-to-show', async () => {
    newWindow.webContents.send('verifica-arquivos');
    newWindow.webContents.send('check-hash');
    await checkNewMedias();
    newWindow.show();
  });

  return newWindow;
}

app.whenReady().then(createWindow).then((win) => {
  mainWindow = win;
});

ipcMain.on('exit-app', () => {
  app.exit();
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

ipcMain.on('check-new-medias', async () => {
  await checkNewMedias();
});

ipcMain.on('reload', async () => {
  const newWindow = await createWindow();
  mainWindow.close();
  mainWindow = newWindow;
});

ipcMain.on('screenshot', () => {
  const timestamp = new Date().getTime();
  const screenshotPath = `${home}/.playerv2/screenshots/${timestamp}.jpeg`;
  const thumbnailPath = `${home}/.playerv2/screenshots/${timestamp}_thumb.jpeg`;
  try {
    mainWindow.webContents.capturePage().then(async (image) => {
      const hash = getHash();
      const screenshotEndpoint = await getConfigKey('screenshotEndpoint');
      const screenshotEndpointWithHash = `${screenshotEndpoint}/${hash}`;

      await fs.writeFile(screenshotPath, image.toJPEG(10));
      const file = await fs.readFile(screenshotPath);
      const imageResizer = await Jimp.read(screenshotPath);
      await imageResizer.resize(200, 112).writeAsync(thumbnailPath);

      const thumbnail = await fs.readFile(thumbnailPath);
      const fileStats = await fs.stat(screenshotPath);
      const fileSize = fileStats.size;

      const form = new FormData();

      form.append('capture', file, `${timestamp}.jpeg`);

      const thumbnailField = screenshotEndpointWithHash.startsWith('https://api.publicador.atmodigital.com') ? 'capture_thumbnail' : 'thumb';

      form.append(thumbnailField, thumbnail, `${timestamp}_thumb.jpeg`);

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
      await fs.unlink(screenshotPath);

      infoLog('screenshot da tela enviado para a API com sucesso');
    });
  } catch (e) {
    console.error(`erro ao tentar tirar screenshot da tela: ${e.message}`);
    errorLog(`erro ao tentar tirar screenshot da tela: ${e.message}`);
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow().then((win) => {
      mainWindow = win;
    });
  }
});

autoUpdater.on('checking-for-update', () => {
  mainWindow.webContents.send('checking_for_update');
  console.log('Procurando atualizaçao...');
});

autoUpdater.on('update-available', () => {
  mainWindow.webContents.send('update_available');
  console.log('Atualizaçao encontrada');
});

autoUpdater.on('update-not-available', async () => {
  mainWindow.webContents.send('update_not_available');
  console.log('A aplicaçao ja está atualizada!');

  const pathExists = await fileExists('C:\\atmo_player');
  if (process.platform === 'win32' && pathExists) {
    rimraf('C:\\atmo_player', () => console.log('Player antigo removido com sucesso!'));
    shell.openPath('..\\scripts\\remove-files-desktop.bat');
    shell.openPath('..\\scripts\\remove-trusted.reg');
  }
});

autoUpdater.on('download-progress', (progressObj) => {
  mainWindow.webContents.send('download_progress', {
    percent: progressObj.percent,
  });
  console.log(`Está baixando: ${progressObj.percent}%`);
});

autoUpdater.on('update-downloaded', () => {
  mainWindow.webContents.send('update_downloaded');
  console.log('Baixou a atualizaçao');
});

autoUpdater.on('error', (message) => {
  mainWindow.webContents.send('error_update', { error: message });
  console.log('Houve um erro ao atualizar a aplicação');
});

ipcMain.on('close-app', (event) => {
  app.quit();
});

ipcMain.on('removeFolder', (event, folderPath) => {
  deleteFolderSync(folderPath);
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
