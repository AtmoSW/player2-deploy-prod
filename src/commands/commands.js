const Mousetrap = require('mousetrap');
const { ipcRenderer, shell } = require('electron');
const { executeCommand } = require('../utils/executeCommand');
const { setSkipMedia } = require('../globalState');
const { infoLog } = require('../utils/loggers');
const { sendHealthNow } = require('../jobs/health');

const down = () => {
  infoLog('executando o comando down');
  ipcRenderer.send('check-new-medias');
};

const next = () => {
  infoLog('executando o comando next');
  setSkipMedia(true);
};

const exit = () => {
  infoLog('executando o comando sair');
  ipcRenderer.send('exit-app');
};

const monitorOn = () => {
  infoLog('ligando monitor');
  if (process.platform === 'linux') {
    executeCommand('sleep 1 && xset dpms force on');
  } else if (process.platform === 'win32') {
    const path = `${__dirname}/../../scripts/turn-on-monitor.bat`;
    shell.openPath(path);
  }
};

const monitorOff = async () => {
  infoLog('desligando monitor');
  if (process.platform === 'linux') {
    executeCommand('sleep 1 && xset dpms force off');
  } else if (process.platform === 'win32') {
    const path = `${__dirname}/../../scripts/turn-off-monitor.bat`;
    shell.openPath(path);
  }
};

const logout = () => {
  infoLog('executando comando logout');
  ipcRenderer.send('logout');
};

const saude = () => {
  infoLog('executando comando saude');
  sendHealthNow();
};

const forceUpdate = () => {
  infoLog('executando comando update');
  ipcRenderer.send('force-update');
};

const playerCommands = () => {
  Mousetrap.bind('d o w n', down);
  Mousetrap.bind('n e x t', next);
  Mousetrap.bind('s a i r', exit);
  Mousetrap.bind('m o n', monitorOn);
  Mousetrap.bind('m o f f', monitorOff);
  Mousetrap.bind('l o g o u t', logout);
  Mousetrap.bind('s a u d e', saude);
  Mousetrap.bind('u p d a t e', forceUpdate);
};

module.exports = {
  monitorOff,
  playerCommands,
};
