const { ipcRenderer } = require('electron');
const { io } = require('socket.io-client');
const { getConfigKey } = require('../../config/getConfigKey');
const { getDirectory } = require('./getDirectory');
const { playMedia } = require('./playlist/playMedia');
const home = require('os').homedir();

let socketInstance = null;

/**
 * Inicializa e configura o Socket.io com os event listeners necessários
 * @param {string} hash - Hash do player para subscribe
 * @returns {object} Instância do socket configurada
 */
const initializeSocket = async (hash) => {
  // Se já existe uma instância, desconecta antes de criar uma nova
  if (socketInstance) {
    socketInstance.disconnect();
    socketInstance = null;
  }

  const socketEndPoint = await getConfigKey('realTimePlaylistEndpoint');
  const socket = io(socketEndPoint, { transports: ['websocket'] });

  // Event listeners do socket
  socket.on('exitApp', () => {
    ipcRenderer.send('close-app');
  });

  socket.on('forcePlaylist', () => {
    // Força atualização completa da playlist (recarrega tudo)
    ipcRenderer.send('reload');
  });

  socket.on('updatePlaylist', () => {
    // Atualiza playlist em background sem reiniciar o player
    ipcRenderer.send('check-new-medias');
  });

  socket.on('logout', () => {
    const folders = [
      '.playerv2/imagens',
      '.playerv2/templates_html5',
      '.playerv2/config',
      '.playerv2/playlist_cache',
      '.playerv2/screenshots',
      '.playerv2/videos',
    ];

    folders.forEach((folder) => {
      ipcRenderer.send('removeFolder', folder);
    });
    ipcRenderer.send('close-app');
  });

  socket.on('scheduledPub', async ({ mediaObj }) => {
    if (mediaObj.parametros) {
      for (const parametro of Object.keys(mediaObj.parametros)) {
        const parametroValue = mediaObj.parametros[parametro];
        if (parametroValue.match(/jpg|jpeg|png|gif|webm|mp4|mp3/g)) {
          const dir = getDirectory(parametroValue.split('.')[1]);

          let homePath = home;
          if (dir !== 'videos') {
            homePath = homePath.replace('Users', 'Users\\').replace(/(\s+)/g, '\\$1');
          }

          const localPath = `${homePath}/.playerv2/${dir}/${parametroValue}`;

          mediaObj.parametros[parametro] = localPath;
        }
      }
    }

    await playMedia(mediaObj);
  });

  socket.on('connect_error', (error) => {
    console.error('Erro ao conectar socket:', error);
  });

  socket.on('disconnect', (reason) => {
    console.log('Socket desconectado:', reason);
  });

  socket.emit('subscribe', hash);

  socketInstance = socket;
  return socket;
};

/**
 * Desconecta o socket atual e limpa a instância
 */
const disconnectSocket = () => {
  if (socketInstance) {
    socketInstance.disconnect();
    socketInstance = null;
  }
};

/**
 * Retorna a instância atual do socket (se existir)
 * @returns {object|null} Instância do socket ou null
 */
const getSocket = () => socketInstance;

module.exports = {
  initializeSocket,
  disconnectSocket,
  getSocket,
};
