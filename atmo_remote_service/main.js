const { app, BrowserWindow, ipcMain, desktopCapturer, Tray, Menu, screen, session } = require('electron');
const { io } = require('socket.io-client');
const { mouse, keyboard, Key, Button } = require('@nut-tree-fork/nut-js');
const AutoLaunch = require('auto-launch');
const path = require('path');
const fs = require('fs');

// ── Config do signaling ───────────────────────────────────────────────────────
// Servidor de produção; pode ser sobrescrito por variável de ambiente.
const SIGNALING_URL = process.env.SIGNALING_URL || 'https://signaling.publicador.atmodigital.tech';
// Segredo compartilhado que autentica o player no signaling (deve casar com o
// MACHINE_SECRET do servidor). Mantido aqui por ser um app distribuído na frota.
const MACHINE_SECRET = process.env.MACHINE_SECRET || '3ca0941aac9ba768de2f90dce8ef6681b9c00f0c1059c85f03c30a7617bac707';

mouse.config.mouseSpeed = 0;
keyboard.config.autoDelayMs = 0;

if (app && app.commandLine) {
  app.commandLine.appendSwitch('--ignore-certificate-errors');
}

// Instância única: relaunches (pelo player) não abrem cópias duplicadas.
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
    }
  });
}

// Detecta se foi iniciado pelo sistema operacional (auto-launch passa --hidden)
const startHidden = process.argv.includes('--hidden') || process.argv.includes('--autostart');

let mainWindow;
let tray = null;
let socket;
let commandQueue = [];
let isProcessing = false;
let currentHash = null;
let isWebRTCActive = false;
let isSocketConnected = false;
let isReconnecting = false;

// ── Status UI ───────────────────────────────────────────────────────────────

const updateUIStatus = (extra = {}) => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('update-status', {
      socketConnected: isSocketConnected,
      isReconnecting,
      webrtcActive: isWebRTCActive,
      hash: currentHash,
      missingHash: !currentHash,
      ...extra,
    });
  }
};

setInterval(updateUIStatus, 5000);

// ── AutoLaunch ──────────────────────────────────────────────────────────────

const serviceAutoLauncher = new AutoLaunch({
  name: 'ATMO Remote Service',
  isHidden: true,
});
serviceAutoLauncher.isEnabled().then((isEnabled) => {
  if (!isEnabled) serviceAutoLauncher.enable();
}).catch(console.error);

// ── Fila de controle ────────────────────────────────────────────────────────

const enqueueControlAction = (actions) => {
  if (commandQueue.length > 500) {
    commandQueue = commandQueue.slice(-50);
    releaseAllInputs();
  }
  commandQueue.push(...actions);
  processQueueContext();
};

const releaseAllInputs = async () => {
  commandQueue = [];
  const modifiers = [Key.LeftControl, Key.LeftShift, Key.LeftAlt, Key.LeftCmd];
  for (const mod of modifiers) {
    try { await keyboard.releaseKey(mod); } catch (_) { }
  }
  const buttons = [Button.LEFT, Button.MIDDLE, Button.RIGHT];
  for (const btn of buttons) {
    try { await mouse.releaseButton(btn); } catch (_) { }
  }
};

const processQueueContext = async () => {
  if (isProcessing || commandQueue.length === 0) return;
  isProcessing = true;

  try {
    while (commandQueue.length > 0) {
      const currentBatch = [...commandQueue];
      commandQueue = [];

      const optimized = [];
      for (let i = 0; i < currentBatch.length; i++) {
        const current = currentBatch[i];
        const next = currentBatch[i + 1];
        if (current.type === 'mousemove' && next && next.type === 'mousemove') continue;
        optimized.push(current);
      }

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
              'meta': isMac ? Key.LeftCmd : Key.LeftSuper,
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
    console.error('[RemoteService] Erro fatal na fila:', fatal);
    await releaseAllInputs();
  } finally {
    isProcessing = false;
    if (commandQueue.length > 0) setImmediate(processQueueContext);
  }
};

// ── Hash da máquina ─────────────────────────────────────────────────────────

const manualHashPath = () => path.join(app.getPath('userData'), 'hash-config.json');

const getMachineHash = () => {
  // 1. Arquivo de configuração do DS Player
  try {
    const home = require('os').homedir();
    const configPath = path.join(home, '.playerv2', 'config', 'config.json');
    if (fs.existsSync(configPath)) {
      const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
      if (config.hash) return config.hash;
    }
  } catch (err) {
    console.error('[RemoteService] Erro ao ler hash do player:', err);
  }

  // 2. Hash inserido manualmente pelo usuário
  try {
    const p = manualHashPath();
    if (fs.existsSync(p)) {
      const saved = JSON.parse(fs.readFileSync(p, 'utf8'));
      if (saved.hash) return saved.hash;
    }
  } catch (err) {
    console.error('[RemoteService] Erro ao ler hash manual:', err);
  }

  return null;
};

// Tenta inicializar o socket; sem hash, aguarda configuração manual
const tryInitSocket = () => {
  const hash = getMachineHash();
  if (hash) {
    initializeSocket(hash);
  } else {
    console.warn('[RemoteService] Hash não encontrado. Aguardando configuração manual...');
    updateUIStatus();
  }
};

// ── Socket ──────────────────────────────────────────────────────────────────

const initializeSocket = (hash) => {
  currentHash = hash;
  updateUIStatus();

  if (socket) {
    socket.removeAllListeners();
    socket.disconnect();
  }

  const endpoint = SIGNALING_URL;
  console.log(`[RemoteService] Conectando a ${endpoint} como ${hash}...`);

  socket = io(endpoint, {
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 10_000,
    auth: { role: 'machine', hash, machineSecret: MACHINE_SECRET },
  });

  socket.on('connect', () => {
    console.log('[RemoteService] Conectado.');
    isSocketConnected = true;
    isReconnecting = false;
    updateUIStatus();
    socket.emit('register-machine', hash);
  });

  socket.on('disconnect', (reason) => {
    console.log(`[RemoteService] Desconectado: ${reason}`);
    isSocketConnected = false;
    isWebRTCActive = false;
    updateUIStatus();
    releaseAllInputs();
  });

  socket.on('reconnect_attempt', (attempt) => {
    console.log(`[RemoteService] Reconectando... tentativa ${attempt}`);
    isReconnecting = true;
    updateUIStatus();
  });

  socket.on('reconnect', () => {
    console.log('[RemoteService] Reconectado com sucesso.');
    isReconnecting = false;
    // connect event já faz o register-machine
  });

  socket.on('reconnect_error', (err) => {
    console.warn('[RemoteService] Falha na reconexão:', err.message);
  });

  socket.on('remote-control-event', (data) => {
    enqueueControlAction(Array.isArray(data) ? data : [data]);
  });

  socket.on('request-remote-access', () => {
    if (isWebRTCActive) {
      console.warn('[RemoteService] Sessão já ativa — ignorando.');
      return;
    }
    console.log('[RemoteService] Iniciando WebRTC...');
    isWebRTCActive = true;
    updateUIStatus();
    if (mainWindow) mainWindow.webContents.send('start-webrtc', hash);
  });

  socket.on('webrtc-answer', (data) => {
    if (mainWindow && data) {
      mainWindow.webContents.send('webrtc-answer', data.answer ?? data);
    }
  });

  socket.on('webrtc-ice-candidate-from-viewer', (data) => {
    if (mainWindow && data?.candidate) {
      mainWindow.webContents.send('webrtc-ice-candidate', data.candidate);
    }
  });

  socket.on('stop-remote-access', () => {
    console.log('[RemoteService] Acesso remoto encerrado pelo viewer.');
    releaseAllInputs();
    isWebRTCActive = false;
    updateUIStatus();
    if (mainWindow) mainWindow.webContents.send('stop-webrtc');
  });

  socket.on('viewer-disconnected', () => {
    console.log('[RemoteService] Viewer desconectou — encerrando sessão WebRTC.');
    releaseAllInputs();
    isWebRTCActive = false;
    updateUIStatus();
    if (mainWindow) mainWindow.webContents.send('stop-webrtc');
  });
};

// ── Configuração de proxy ───────────────────────────────────────────────────

const proxyConfigPath = () => path.join(app.getPath('userData'), 'proxy-config.json');

const loadProxyConfig = () => {
  try {
    const p = proxyConfigPath();
    if (fs.existsSync(p)) return JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch { }
  return { enabled: false, host: '', port: '', username: '', password: '', turnUrl: '', turnUsername: '', turnCredential: '' };
};

const applyProxyConfig = async (cfg) => {
  if (cfg.enabled && cfg.host && cfg.port) {
    const auth = cfg.username ? `${encodeURIComponent(cfg.username)}:${encodeURIComponent(cfg.password)}@` : '';
    await session.defaultSession.setProxy({ proxyRules: `http=${auth}${cfg.host}:${cfg.port};https=${auth}${cfg.host}:${cfg.port}` });
    console.log(`[Proxy] Ativo: ${cfg.host}:${cfg.port}`);
  } else {
    await session.defaultSession.setProxy({ proxyRules: '' });
  }
};

ipcMain.handle('get-proxy-config', () => loadProxyConfig());

ipcMain.handle('save-proxy-config', async (_, cfg) => {
  try {
    fs.writeFileSync(proxyConfigPath(), JSON.stringify(cfg), 'utf8');
    await applyProxyConfig(cfg);
    return { success: true };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

// ── Configuração manual de hash ─────────────────────────────────────────────

ipcMain.handle('save-hash', (_, hash) => {
  try {
    fs.writeFileSync(manualHashPath(), JSON.stringify({ hash: hash.trim() }), 'utf8');
    tryInitSocket();
    return { success: true };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

ipcMain.handle('clear-hash', () => {
  try { fs.unlinkSync(manualHashPath()); } catch { /* já removido */ }
  if (socket) { socket.removeAllListeners(); socket.disconnect(); socket = null; }
  currentHash = null;
  isSocketConnected = false;
  isReconnecting = false;
  updateUIStatus({ missingHash: true });
});

// ── Janela principal ────────────────────────────────────────────────────────

const showWindow = () => {
  mainWindow.show();
  if (process.platform === 'darwin' && app.dock) app.dock.show();
};

const hideWindow = () => {
  mainWindow.hide();
  if (process.platform === 'darwin' && app.dock) app.dock.hide();
};

const createMainWindow = () => {
  // No macOS, esconde o ícone do Dock por padrão (app de background)
  if (process.platform === 'darwin' && app.dock) app.dock.hide();

  mainWindow = new BrowserWindow({
    width: 450,
    height: 600,
    show: !startHidden,
    resizable: false,
    icon: path.join(__dirname, 'icon.png'),
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false,
      backgroundThrottling: false,
    },
  });

  mainWindow.loadFile('index.html');

  mainWindow.webContents.on('did-finish-load', updateUIStatus);

  // Intercepta o fechamento — nunca encerra, apenas esconde
  mainWindow.on('close', (event) => {
    if (!app.isQuitting) {
      event.preventDefault();
      hideWindow();
    }
  });

  // ── Tray ──────────────────────────────────────────────────────────────────

  tray = new Tray(path.join(__dirname, 'icon.png'));
  tray.setToolTip('ATMO Remote Service');

  const buildTrayMenu = () => Menu.buildFromTemplate([
    { label: 'Abrir Painel', click: showWindow },
    { type: 'separator' },
    {
      label: 'Sair', click: () => {
        app.isQuitting = true;
        app.quit();
      },
    },
  ]);

  tray.setContextMenu(buildTrayMenu());
  tray.on('double-click', showWindow);

  // ── IPC ───────────────────────────────────────────────────────────────────

  ipcMain.on('send-webrtc-offer', (_, { hash, offer }) => {
    if (socket) socket.emit('webrtc-offer', { hash, offer });
  });

  ipcMain.on('send-webrtc-ice-candidate', (_, { hash, candidate }) => {
    if (socket) socket.emit('webrtc-ice-candidate-from-player', { hash, candidate });
  });

  ipcMain.on('webrtc-state-update', (_, { active }) => {
    isWebRTCActive = active;
    updateUIStatus();
  });

  ipcMain.on('control-event', (_, action) => {
    enqueueControlAction([action]);
  });

  ipcMain.handle('get-desktop-sources', async () => {
    const sources = await desktopCapturer.getSources({ types: ['screen'] });
    return sources.map(s => ({ id: s.id, name: s.name, display_id: s.display_id }));
  });

  tryInitSocket();
};

// ── Ciclo de vida ───────────────────────────────────────────────────────────

app.whenReady().then(async () => {
  await applyProxyConfig(loadProxyConfig());
  createMainWindow();
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createMainWindow();
  else showWindow();
});

// Mantém o processo vivo mesmo sem janelas visíveis (tray mode)
app.on('window-all-closed', () => { /* mantém no tray */ });
