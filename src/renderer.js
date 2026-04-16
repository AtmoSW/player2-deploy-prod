const { ipcRenderer } = require('electron');
const {
  getInitialHash, saveHash, getPlaylistIsUpdated, getRunPrioritaryPlaylist, setSkipMedia,
  setRunPrioritaryPlaylist, setSkipMediaError, getRealTimeMediaPlaying,
} = require('./globalState');
const { verificaArquivos } = require('./utils/verificaArquivos');
const { createModal } = require('./utils/createModal');
const { startJobs } = require('./jobs/jobs');
const { playerCommands } = require('./commands/commands');
const { playMedia, playPrioritaryMedia } = require('./utils/playlist/playMedia');
const { mediaInfo } = require('./utils/playlist/mediaInfo');
const { initializeSocket } = require('./utils/socketManager');
const { infoLog, errorLog } = require('./utils/loggers');

// Mídia sendo reproduzida no momento (usada para atualizar template em tempo real)
let currentPlayingMedia = null;

// Comandos
playerCommands();

ipcRenderer.on('system-resume', async () => {
  infoLog('Retorno da suspensão detectado. Reinicializando conexão Socket.IO...');
  const hasHash = await getInitialHash();
  if (hasHash) {
    await initializeSocket(hasHash);
    ipcRenderer.send('check-new-medias');
  }
});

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

      const salvaArquivo = await saveHash(hashInput);

      if (salvaArquivo) {
        document.querySelector('#blur').remove();
        document.querySelector('#modalForm').remove();

        await initializeSocket(hashInput);

        ipcRenderer.send('set-hash', hashInput);
        ipcRenderer.send('download-medias', hashInput);
      }
    });
  } else {
    await initializeSocket(hasHash);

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
  // Se há um template em reprodução, verifica se seus parâmetros mudaram
  if (currentPlayingMedia) {
    ipcRenderer.send('get-updated-current-media', currentPlayingMedia.id);
  }
});

// Recebe os dados atualizados da mídia em reprodução e recarrega o iframe se necessário
ipcRenderer.on('current-media-updated', async (_event, updatedMedia) => {
  if (!updatedMedia || !currentPlayingMedia) return;

  const paramsChanged = JSON.stringify(updatedMedia.parametros) !== JSON.stringify(currentPlayingMedia.parametros);
  if (!paramsChanged) return;

  const element = document.querySelector(`#player-${updatedMedia.id}`);
  if (element && element.tagName === 'IFRAME') {
    const { src } = await mediaInfo(updatedMedia);
    infoLog(`Atualizando template em reprodução (ID ${updatedMedia.id}) com novos parâmetros`);
    element.src = src;
    currentPlayingMedia = { ...currentPlayingMedia, parametros: updatedMedia.parametros };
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
    if (!media) continue;

    // Aguarda se uma mídia real_time está sendo reproduzida via socket
    while (getRealTimeMediaPlaying()) {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }

    currentPlayingMedia = media;
    await playMedia(media);
    currentPlayingMedia = null;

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

// Pula para a próxima mídia quando um subframe (iframe/template) falha ao carregar
ipcRenderer.on('subframe-load-failed', () => {
  setSkipMediaError(true);
  setSkipMedia(true);
});

// Remove elementos do DOM quando mídias são removidas da playlist
ipcRenderer.on('remove-media-elements', (event, removedIds) => {
  const { removeElement } = require('./utils/playlist/elements');
  removedIds.forEach((id) => {
    removeElement(id, false);
  });
  infoLog(`Elementos removidos do DOM: ${removedIds.join(', ')}`);
});

// * Rotinas (buffer de health é criado ao carregar jobs/health e reforçado aqui)
startJobs().catch((err) => {
  errorLog(`startJobs: ${err && err.message ? err.message : err}`);
});
