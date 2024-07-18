const { ipcRenderer } = require('electron');
const {
  getInitialHash, saveHash, getPlaylistIsUpdated, getRunPrioritaryPlaylist, setSkipMedia,
  setRunPrioritaryPlaylist,
} = require('./globalState');
const { verificaArquivos } = require('./utils/verificaArquivos');
const { createModal } = require('./utils/createModal');
const { getDirectory } = require('./utils/getDirectory');
const { startJobs } = require('./jobs/jobs');
const { playerCommands } = require('./commands/commands');
const { playMedia, playPrioritaryMedia } = require('./utils/playlist/playMedia');
const { io } = require('socket.io-client');
const { getConfigKey } = require('../config/getConfigKey');
const home = require('os').homedir();

// Comandos
playerCommands();

ipcRenderer.on('verifica-arquivos', async () => {
  await verificaArquivos();
});

// O fluxo começa com o check-hash, ele é disparado ao iniciar a aplicação
// Então checamos com o getInitialHash se existe algum hash salvo nos arquivos do app
// Se não existir criamos uma modal e pedimos para que o usuario insira um hash válida
// Se alguma das validações for verdadeira (getInitialHash ou saveHash) começa o fluxo normal do app
ipcRenderer.on('check-hash', async () => {
  const hasHash = await getInitialHash();

  if (!hasHash) {
    createModal();

    const modalForm = document.querySelector('#modalForm');
    modalForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const hashInput = document.querySelector('#formInput').value;

      //eventos socket
      const socketEndPoint = await getConfigKey('realTimePlaylistEndpoint')
      const socket = io(socketEndPoint, { transports: ['websocket'] })

      socket.on('exitApp', () => {
        ipcRenderer.send('close-app');
      })

      socket.on('forcePlaylist', () => {
        ipcRenderer.send('reload');
      })
  
      socket.on('updatePlaylist', () => {
        ipcRenderer.send('reload');
      })

      socket.on('logout', () => {
        ipcRenderer.send('removeFolder', `.playerv2/imagens`);
        ipcRenderer.send('removeFolder', `.playerv2/templates_html5`);
        ipcRenderer.send('removeFolder', `.playerv2/config`);
        ipcRenderer.send('removeFolder', `.playerv2/playlist_cache`);
        ipcRenderer.send('removeFolder', `.playerv2/screenshots`);
        ipcRenderer.send('removeFolder', `.playerv2/videos`);
        ipcRenderer.send('close-app');
      })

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

        await playMedia(mediaObj)
      })

      socket.emit('subscribe', hashInput)

      const salvaArquivo = await saveHash(hashInput);

      if (salvaArquivo) {
        document.querySelector('#blur').remove();
        document.querySelector('#modalForm').remove();

        ipcRenderer.send('set-hash', hashInput);
        ipcRenderer.send('download-medias', hashInput);
      }
    });
  } else {
    //eventos socket
    const socketEndPoint = await getConfigKey('realTimePlaylistEndpoint')
    const socket = io(socketEndPoint, { transports: ['websocket'] })

    socket.on('exitApp', () => {
      ipcRenderer.send('close-app');
    })

    socket.on('forcePlaylist', () => {
      ipcRenderer.send('reload');
    })

    socket.on('updatePlaylist', () => {
      ipcRenderer.send('reload');
    })

    socket.on('logout', () => {
      ipcRenderer.send('removeFolder', `.playerv2/imagens`);
      ipcRenderer.send('removeFolder', `.playerv2/templates_html5`);
      ipcRenderer.send('removeFolder', `.playerv2/config`);
      ipcRenderer.send('removeFolder', `.playerv2/playlist_cache`);
      ipcRenderer.send('removeFolder', `.playerv2/screenshots`);
      ipcRenderer.send('removeFolder', `.playerv2/videos`);
      ipcRenderer.send('close-app');
    })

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

      await playMedia(mediaObj)
    })

    socket.emit('subscribe', hasHash)

    ipcRenderer.send('set-hash', hasHash);
    ipcRenderer.send('download-medias', hasHash);
  }
});

// Sinaliza que a primeira mídia foi baixada, fazendo com que comece a reprodução da mesma
ipcRenderer.on('downloaded-first', () => {
  ipcRenderer.send('get-playlist');
});

// Atualiza o estado global, informando que a playlist foi atualizada
ipcRenderer.on('updated-playlist', () => {
  if (!getPlaylistIsUpdated()) {
    ipcRenderer.send('update-playlist', true);
  }
});

ipcRenderer.on('skip-media', (event, bool) => {
  setSkipMedia(bool);
});

ipcRenderer.on('set-run-prioritary', (event, bool) => {
  setRunPrioritaryPlaylist(bool);
});

ipcRenderer.on('play-media', async function play(event, playlistObj) {
  const logoAtmo = document.querySelector('#logo_principal');
  if (logoAtmo) logoAtmo.remove();

  const { playlist } = playlistObj;
  const { index } = playlistObj;
  const { isUpdated } = playlistObj;

  ipcRenderer.send('set-playlist-index', playlist.length);

  console.log('Playlist =>> ', playlist);
  for (let i = 0; i < playlist.length; i += 1) {
    // Se a playlist foi atualizada, pula o que já foi reproduzido
    if (i === 0 && isUpdated) {
      i = index;
      ipcRenderer.send('update-playlist', false);
    }
    const media = playlist[i];

    await playMedia(media);

    // verifica se precisa rodar a midia prioritária nesse momento
    if (getRunPrioritaryPlaylist()) {
      ipcRenderer.send('play-prioritary');
      setRunPrioritaryPlaylist(false);
      return;
    }
  }

  ipcRenderer.send('get-playlist');
});

// Roda a mídia prioritária que está no periodo definido pelo cronjob
ipcRenderer.on('play-prioritary-media', async (event, media) => {
  await playPrioritaryMedia(media);

  ipcRenderer.send('get-playlist');
});

// * Rotinas
startJobs();
