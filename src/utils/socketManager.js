const { ipcRenderer } = require('electron');
const { io } = require('socket.io-client');
const { getConfigKey } = require('../../config/getConfigKey');
const { getDirectory } = require('./getDirectory');
const { playMedia } = require('./playlist/playMedia');
const { isSupportedMediaPath, getExtensionFromPath } = require('./mediaExtensions');
const { getSkipMedia, setSkipMedia, setRealTimeMediaPlaying } = require('../globalState');
const home = require('os').homedir();

let socketInstance = null;

/**
 * Inicializa e configura o Socket.io com os event listeners necessários
 * @param {string} hash - Hash do player para subscribe
 * @returns {object} Instância do socket configurada
 */
const initializeSocket = async (hash) => {
  try {
    // Se já existe uma instância, desconecta antes de criar uma nova
    if (socketInstance) {
      socketInstance.disconnect();
      socketInstance = null;
    }

    const socketEndPoint = await getConfigKey('realTimePlaylistEndpoint');
    console.log('Inicializando Socket.IO com endpoint:', socketEndPoint);
    
    if (!socketEndPoint) {
      console.error('Socket.IO: Endpoint não encontrado na configuração!');
      return null;
    }
    
    // Permite fallback para polling caso websocket não funcione (comum em builds Linux)
    const socket = io(socketEndPoint, { 
      transports: ['websocket', 'polling'],
      upgrade: true,
      rememberUpgrade: false,
      timeout: 20000,
      reconnection: true,
      reconnectionDelay: 1000,
      reconnectionAttempts: 5,
    });

    // Event listeners do socket
    socket.on('connect', () => {
      console.log('Socket.IO conectado com sucesso! Transport:', socket.io.engine.transport.name);
    });

    socket.on('exitApp', () => {
      ipcRenderer.send('close-app');
    });

    socket.on('forcePlaylist', () => {
      // Força atualização completa da playlist (recarrega tudo)
      ipcRenderer.send('reload');
    });

    socket.on('updatePlaylist', () => {
      // Atualiza playlist em background sem reiniciar o player
      console.log('Socket.IO: Evento updatePlaylist recebido, iniciando download de novas mídias...');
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
          if (isSupportedMediaPath(parametroValue)) {
            const dir = getDirectory(getExtensionFromPath(parametroValue));

            let homePath = home;
            if (dir !== 'videos') {
              homePath = homePath.replace('Users', 'Users\\').replace(/(\s+)/g, '\\$1');
            }

            const localPath = `${homePath}/.playerv2/${dir}/${parametroValue}`;

            mediaObj.parametros[parametro] = localPath;
          }
        }
      }

      // Sinaliza que uma mídia real_time vai interromper a playlist
      setRealTimeMediaPlaying(true);

      // Interrompe a mídia que está tocando no momento
      setSkipMedia(true);

      // Aguarda o skip ser processado pelo checkSkip interval (max 500ms)
      await new Promise((resolve) => {
        if (!getSkipMedia()) return resolve();
        const check = setInterval(() => {
          if (!getSkipMedia()) {
            clearInterval(check);
            resolve();
          }
        }, 50);
        setTimeout(() => { clearInterval(check); resolve(); }, 500);
      });

      await playMedia(mediaObj);

      // Libera o loop da playlist para continuar
      setRealTimeMediaPlaying(false);

      // Força rebuild do playlist para incluir o item real_time na rotação normal
      // (caso o player tenha iniciado antes do horario_inicio do item)
      ipcRenderer.send('check-new-medias');
    });

    socket.on('connect_error', (error) => {
      console.error('Erro ao conectar socket:', error);
    });

    socket.on('disconnect', (reason) => {
      console.log('Socket desconectado:', reason);
    });

    socket.emit('subscribe', hash);
    console.log('Socket.IO: Subscribe enviado com hash:', hash);

    socketInstance = socket;
    return socket;
  } catch (error) {
    console.error('Socket.IO: Erro ao inicializar socket:', error);
    return null;
  }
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
