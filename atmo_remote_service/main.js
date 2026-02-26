const { app, BrowserWindow, ipcMain, desktopCapturer } = require('electron');
const { io } = require('socket.io-client');
const { mouse, keyboard, Key, Button } = require('@nut-tree-fork/nut-js');
const AutoLaunch = require('auto-launch');
const path = require('path');
const fs = require('fs');

// Configurações do nut-js
mouse.config.mouseSpeed = 0;
keyboard.config.autoDelayMs = 0;

// Permite certificados não confiáveis (se houver HTTPS local dev)
if (app && app.commandLine) {
  app.commandLine.appendSwitch('--ignore-certificate-errors');
}

let hiddenWindow;
let socket;
let commandQueue = [];
let isProcessing = false;

// Configuração do AutoLaunch para iniciar oculto junto ao SO
const serviceAutoLauncher = new AutoLaunch({
  name: 'ATMO Remote Service',
  isHidden: true
});
serviceAutoLauncher.isEnabled().then((isEnabled) => {
  if (!isEnabled) serviceAutoLauncher.enable();
}).catch(console.error);

// Funções de Fila e Segurança do Mouse/Teclado
const releaseAllInputs = async () => {
  console.log('[RemoteService] Resetando entradas...');
  commandQueue = [];
  const modifiers = [Key.LeftControl, Key.LeftShift, Key.LeftAlt, Key.LeftCmd];
  for (const mod of modifiers) {
    try { await keyboard.releaseKey(mod); } catch (e) {}
  }
  const buttons = [Button.LEFT, Button.MIDDLE, Button.RIGHT];
  for (const btn of buttons) {
    try { await mouse.releaseButton(btn); } catch (e) {}
  }
};

const processQueueContext = async () => {
  if (isProcessing || commandQueue.length === 0) return;
  isProcessing = true;

  try {
    while (commandQueue.length > 0) {
      const currentBatch = [...commandQueue];
      commandQueue = [];

      // Otimização de movimentos
      const optimized = [];
      for (let i = 0; i < currentBatch.length; i++) {
        const current = currentBatch[i];
        const next = currentBatch[i + 1];
        if (current.type === 'mousemove' && next && next.type === 'mousemove') continue;
        optimized.push(current);
      }

      // Obtém resolução real via Electron Screen
      const { screen } = require('electron');
      const primaryDisplay = screen.getPrimaryDisplay();
      const { width, height } = primaryDisplay.size;
      const isMac = process.platform === 'darwin';

      for (const action of optimized) {
        try {
          if (action.type.startsWith('mouse')) {
            const x = Math.round(action.x * width);
            const y = Math.round(action.y * height);

            const getButton = (btn) => {
              const sBtn = String(btn).toLowerCase().trim();
              if (sBtn === 'left' || sBtn === '0') return Button.LEFT;
              if (sBtn === 'middle' || sBtn === '1') return Button.MIDDLE;
              if (sBtn === 'right' || sBtn === '2') return Button.RIGHT;
              return Button.LEFT;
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
              'meta': isMac ? Key.LeftCmd : Key.LeftSuper
            };

            let key = keyMap[keyStr];
            if (!key && keyStr.length === 1) {
              const charCode = keyStr.toUpperCase().charCodeAt(0);
              if (charCode >= 65 && charCode <= 90) key = Key[keyStr.toUpperCase()];
              else if (keyStr >= '0' && keyStr <= '9') key = Key[`Num${keyStr}`];
            }

            if (key !== undefined) {
              if (action.type === 'keydown') await keyboard.pressKey(key);
              else if (action.type === 'keyup') await keyboard.releaseKey(key);
            }
          }
        } catch (e) {
          console.error(`[RemoteService] Erro na ação ${action.type}:`, e.message);
        }
      }
    }
  } catch (fatal) {
    console.error('[RemoteService] Erro fatal:', fatal);
    await releaseAllInputs();
  } finally {
    isProcessing = false;
    if (commandQueue.length > 0) processQueueContext();
  }
};

const getMachineHash = () => {
  try {
    const home = require('os').homedir();
    const configPath = path.join(home, '.playerv2', 'config', 'config.json');
    if (fs.existsSync(configPath)) {
      const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
      return config.hash;
    }
  } catch (err) {
    console.error('Erro ao ler hash:', err);
  }
  return null;
};

const initializeSocket = (hash) => {
  // Lendo do player parent ou usando env
  const endpoint = "https://api.pwa.atmodigital.com";
  console.log(`[RemoteService] Conectando ao socket ${endpoint} como ${hash}...`);
  
  socket = io(endpoint, {
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 1000,
  });

  socket.on('connect', () => {
    console.log('[RemoteService] Conectado ao servidor.');
    socket.emit('subscribe', hash);
  });

  socket.on('remote-control-event', (data) => {
    if (commandQueue.length > 500) {
      commandQueue = commandQueue.slice(-50);
      releaseAllInputs();
    }
    const actionsToAdd = Array.isArray(data) ? data : [data];
    commandQueue.push(...actionsToAdd);
    processQueueContext();
  });

  socket.on('stop-remote-access', () => {
    console.log('[RemoteService] Parando acesso remoto.');
    releaseAllInputs();
    if (hiddenWindow) {
      hiddenWindow.webContents.send('stop-webrtc');
    }
  });

  socket.on('request-remote-access', () => {
    console.log('[RemoteService] Acesso remoto solicitado. Iniciando WebRTC...');
    if (hiddenWindow) {
      hiddenWindow.webContents.send('start-webrtc', hash);
    }
  });

  socket.on('webrtc-answer', (data) => {
    if (hiddenWindow && data && data.answer) {
      hiddenWindow.webContents.send('webrtc-answer', data.answer);
    }
  });

  socket.on('webrtc-ice-candidate-from-viewer', (data) => {
    if (hiddenWindow && data && data.candidate) {
      hiddenWindow.webContents.send('webrtc-ice-candidate', data.candidate);
    }
  });
};

const createHiddenWindow = () => {
  hiddenWindow = new BrowserWindow({
    show: false, // Fundamental: Oculta a janela completamente
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false,
      backgroundThrottling: false // Evita que o stream caia se o OS minimizar a CPU
    }
  });

  hiddenWindow.loadFile('index.html');

  const hash = getMachineHash();
  if (hash) {
    initializeSocket(hash);
  } else {
    console.error('[RemoteService] Hash não encontrado. O serviço precisa rodar como par do player.');
  }

  // Recebendo chamadas IPC da janela oculta (WebRTC callbacks)
  ipcMain.on('send-webrtc-offer', (event, { hash, offer }) => {
    if (socket) socket.emit('webrtc-offer', { hash, offer });
  });

  ipcMain.on('send-webrtc-ice-candidate', (event, { hash, candidate }) => {
    if (socket) socket.emit('webrtc-ice-candidate-from-player', { hash, candidate });
  });

  ipcMain.handle('get-desktop-sources', async () => {
    const sources = await desktopCapturer.getSources({ types: ['screen'] });
    return sources.map(source => ({
      id: source.id,
      name: source.name,
      display_id: source.display_id,
    }));
  });
};

app.whenReady().then(createHiddenWindow);

app.on('window-all-closed', () => {
  // Impede fechamento manual no Mac
});
