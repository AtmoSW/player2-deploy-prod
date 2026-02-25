const {
  app, BrowserWindow, ipcMain, globalShortcut, shell, powerMonitor, desktopCapturer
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

// Configuração para lidar com certificados SSL
app.commandLine.appendSwitch('--ignore-certificate-errors');
app.commandLine.appendSwitch('--ignore-ssl-errors');
app.commandLine.appendSwitch('--ignore-certificate-errors-spki-list');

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

  if (isDev === false) {
    const githubToken = process.env.GITHUB_TOKEN || process.env.UPDATER_TOKEN;
    if (githubToken) {
      autoUpdater.setFeedURL({
        provider: 'github',
        repo: 'player2-deploy-prod',
        owner: 'AtmoSW',
        private: true,
        token: githubToken,
      });
    }
  }

  autoUpdater.autoInstallOnAppQuit = true;

  autoUpdater.checkForUpdatesAndNotify();

  setInterval(() => {
    autoUpdater.checkForUpdatesAndNotify();
  }, 900000);

  // Configurações adicionais do webContents para SSL
  newWindow.webContents.on('certificate-error', (event, url, error, certificate, callback) => {
    // Aceita certificados mesmo com erros (útil para desenvolvimento e alguns servidores)
    event.preventDefault();
    callback(true);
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

app.whenReady().then(createWindow).then((win) => {
  mainWindow = win;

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

ipcMain.on('exit-app', async () => {
  await releaseAllInputs();
  app.exit();
});

ipcMain.on('close-app', async (event) => {
  await releaseAllInputs();
  app.quit();
});

ipcMain.on('relaunch-app', async () => {
  await releaseAllInputs();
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
  const result = await checkNewMedias();
  if (result && result.hasChanged && result.removedIds && result.removedIds.length > 0) {
    // Notifica o renderer para remover elementos do DOM que foram removidos da playlist
    mainWindow.webContents.send('remove-media-elements', result.removedIds);
  }
});

const { mouse, keyboard, Key, Button } = require('@nut-tree-fork/nut-js');

// Configurações do nut-js para performance máxima
mouse.config.mouseSpeed = 0; // Movimento instantâneo
keyboard.config.autoDelayMs = 0; // Sem delay entre teclas

let commandQueue = [];
let isProcessing = false;

// Função failsafe para garantir que nada fique "preso" (teclas ou botões)
const releaseAllInputs = async () => {
  console.log('[RemoteControl] Executando Hard Reset de entradas...');
  commandQueue = []; // Limpa a fila imediatamente

  const modifiers = [
    Key.LeftControl, Key.RightControl,
    Key.LeftShift, Key.RightShift,
    Key.LeftAlt, Key.RightAlt,
    Key.LeftSuper, Key.RightSuper,
    Key.LeftCmd, Key.RightCmd
  ];
  for (const mod of modifiers) {
    try {
      await keyboard.releaseKey(mod);
    } catch (e) { /* ignore */ }
  }

  const buttons = [Button.LEFT, Button.MIDDLE, Button.RIGHT];
  for (const btn of buttons) {
    try {
      await mouse.releaseButton(btn);
    } catch (e) { /* ignore */ }
  }
};

const processQueueContext = async () => {
  if (isProcessing || commandQueue.length === 0) return;
  isProcessing = true;

  try {
    while (commandQueue.length > 0) {
      // Pega o snapshot atual da fila
      const currentBatch = [...commandQueue];
      commandQueue = [];

      // OTIMIZAÇÃO: Comprimir movimentos de mouse
      // Se houver múltiplos mousemoves seguidos, mantém apenas o último
      const optimized = [];
      for (let i = 0; i < currentBatch.length; i++) {
        const current = currentBatch[i];
        const next = currentBatch[i + 1];
        if (current.type === 'mousemove' && next && next.type === 'mousemove') {
          continue;
        }
        optimized.push(current);
      }

      const bounds = mainWindow.getBounds();
      const isMac = process.platform === 'darwin';

      for (const action of optimized) {
        try {
          if (action.type.startsWith('mouse')) {
            const x = Math.round((action.x * bounds.width) + bounds.x);
            const y = Math.round((action.y * bounds.height) + bounds.y);

            // Mapeamento extra-robusto para cobrir diversos padrões (DOM vs jQuery vs Legado)
            const getButton = (btn) => {
              // Converte para string e limpa, para aceitar tanto "left" quanto 0
              const sBtn = String(btn).toLowerCase().trim();
              const nBtn = Number(sBtn);

              if (sBtn === 'left' || nBtn === 0) return Button.LEFT;
              if (sBtn === 'middle' || nBtn === 1 || nBtn === 4) return Button.MIDDLE;
              if (sBtn === 'right' || nBtn === 2 || nBtn === 3) return Button.RIGHT;

              console.log(`[RemoteControl] MouseEvent - Original: ${btn}, Mapeado: LEFT (fallback)`);
              return Button.LEFT; // Fallback seguro
            };

            if (action.type === 'mousemove') {
              await mouse.setPosition({ x, y });
            } else if (action.type === 'mousedown') {
              await mouse.setPosition({ x, y });
              await mouse.pressButton(getButton(action.button));
            } else if (action.type === 'mouseup') {
              await mouse.setPosition({ x, y });
              await mouse.releaseButton(getButton(action.button));
            }
          } else if (action.type.startsWith('key')) {
            const keyStr = action.key.toLowerCase();
            const keyMap = {
              'arrowup': Key.Up, 'arrowdown': Key.Down, 'arrowleft': Key.Left, 'arrowright': Key.Right,
              'escape': Key.Escape, 'enter': Key.Enter, 'tab': Key.Tab,
              'backspace': Key.Backspace, 'delete': Key.Delete, ' ': Key.Space, 'space': Key.Space,
              'shift': Key.LeftShift, 'control': Key.LeftControl, 'alt': Key.LeftAlt,
              'meta': isMac ? Key.LeftCmd : Key.LeftSuper,
              'super': isMac ? Key.LeftCmd : Key.LeftSuper,
              'command': Key.LeftCmd
            };

            let key = keyMap[keyStr];
            if (!key && keyStr.length === 1) {
              const charCode = keyStr.toUpperCase().charCodeAt(0);
              if (charCode >= 65 && charCode <= 90) {
                key = Key[keyStr.toUpperCase()];
              } else if (keyStr >= '0' && keyStr <= '9') {
                key = Key[`Num${keyStr}`];
              }
            }

            if (key !== undefined) {
              // SEGURANÇA: Bloquear combinações que podem reiniciar ou travar o sistema
              const isModifierPressed = action.ctrlKey || action.altKey || action.shiftKey || action.metaKey;
              const systemKeys = ['escape', 'f4', 'delete', 'backspace', 'u', 'r']; // Teclas sensíveis

              if (isModifierPressed) {
                const combined = `${action.ctrlKey ? 'Ctrl+' : ''}${action.altKey ? 'Alt+' : ''}${keyStr}`;

                // Bloqueio explícito de Ctrl+Alt+Del e Ctrl+Alt+Backspace e Ctrl+Alt+T
                if (action.ctrlKey && action.altKey && (keyStr === 'delete' || keyStr === 'backspace' || keyStr === 't')) {
                  console.warn(`[RemoteControl] BLOQUEADO: Atalho de sistema perigoso: ${combined}`);
                  continue;
                }

                // Bloqueio de Alt+F4 (fechar janelas)
                if (action.altKey && keyStr === 'f4') {
                  console.warn('[RemoteControl] BLOQUEADO: Alt+F4');
                  continue;
                }
              }

              if (action.type === 'keydown') {
                console.log(`[RemoteControl] KeyDown: ${keyStr}`);
                await keyboard.pressKey(key);
              } else if (action.type === 'keyup') {
                await keyboard.releaseKey(key);
              }
            }
          }
        } catch (e) {
          console.error(`[RemoteControl] Erro na ação ${action.type}:`, e.message);
          // Se ocorrer erro em tecla, tenta liberar modificadores por segurança
          if (action.type.startsWith('key')) await releaseAllModifiers();
        }
      }
    }
  } catch (fatal) {
    console.error('[RemoteControl] Erro fatal no processamento:', fatal);
    await releaseAllInputs();
  } finally {
    isProcessing = false;
    // Checa se novos itens chegaram durante o processamento
    if (commandQueue.length > 0) processQueueContext();
  }
};

ipcMain.on('remote-control-action', (event, actionData) => {
  if (!mainWindow) return;
  const actionsToAdd = Array.isArray(actionData) ? actionData : [actionData];

  // Limite de segurança para o buffer (evita memória infinita se o hardware travar)
  if (commandQueue.length > 1000) {
    commandQueue = commandQueue.slice(-100); // Mantém apenas os 100 mais recentes
    console.warn('[RemoteControl] Buffer excedido! Limpando comandos antigos.');
    releaseAllInputs();
  }

  commandQueue.push(...actionsToAdd);
  processQueueContext();
});

ipcMain.on('remote-control-reset', () => {
  releaseAllInputs();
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

ipcMain.on('logout', async () => {
  try {
    infoLog('Executando logout - deletando dados do player...');
    await deletePlayerData();
    infoLog('Logout concluído com sucesso');
    await releaseAllInputs();
    app.quit();
  } catch (err) {
    errorLog(`Erro ao executar logout: ${err.message}`);
    await releaseAllInputs();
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
