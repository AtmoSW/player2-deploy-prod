/* eslint-disable prefer-const */
const home = require('os').homedir();
const fs = require('fs').promises;
const fsSync = require('fs');
const { readFileAsJson } = require('./utils/readFileAsJson');
const { verifyHash } = require('./utils/verifyHash');
const { errorLog } = require('./utils/loggers');

const configPath = `${home}/.playerv2/config/config.json`;
const resolucaoPath = `${home}/.playerv2/config/resolucao.json`;

// ! Videos
const videosAReproduzir = [];

const getVideos = () => videosAReproduzir;

const insertVideo = (video) => videosAReproduzir.push(video);

// ! Hash
let hash = '';

const getHash = () => hash;

const setHash = (newHash) => {
  hash = newHash;
};


const getAltura = async () => {
  try {
    await fs.access(resolucaoPath);
  } catch {
    return null;
  }

  try {
    const fileJson = await readFileAsJson(resolucaoPath);
    const file = JSON.parse(fileJson);
    const altura = file.altura;

    const resolucao = altura;
   
   return resolucao;
   
  } catch (e) {
    errorLog('Erro ao tentar recuperar a resolução');
    return null;
  }
}

const getLargura = async () => {
  try {
    await fs.access(resolucaoPath);
  } catch {
    return null;
  }

  try {
    const fileJson = await readFileAsJson(resolucaoPath);
    const file = JSON.parse(fileJson);
    const largura = file.largura;

    const resolucao = largura;
   
   
   return resolucao;
   
  } catch (e) {
    errorLog('Erro ao tentar recuperar a resolução');
    return null;
  }
}

const getInitialHash = async () => {
  try {
    await fs.access(configPath);
  } catch {
    return null;
  }

  try {
    const fileJson = await readFileAsJson(configPath);
    const file = JSON.parse(fileJson);
    const initialHash = file.hash;
    setHash(initialHash);

    const hashRequest = await verifyHash(hash);
    if (hashRequest === 401 || hashRequest === 403) return null;

    return initialHash;
  } catch (e) {
    errorLog('Erro ao tentar recuperar o hash');
    return null;
  }
};

const saveHash = async (newHash) => {
  const hashObj = { hash: newHash };

  const hashRequest = await verifyHash(newHash);

  if (hashRequest === 200) {
    try {
      await fs.writeFile(configPath, JSON.stringify(hashObj), 'utf8');
      console.log('Hash salvo');
      hash = newHash;
      return true;
    } catch (err) {
      errorLog(`Erro ao salvar hash: ${err.message}`);
      throw err;
    }
  }

  const errorMsg = document.querySelector('#errorMsg');
  if (errorMsg) {
    if (hashRequest === 401) {
      errorMsg.innerHTML = 'Hash inválido!';
    } else if (hashRequest === 403) {
      errorMsg.innerHTML = 'Máquina bloqueada. Desbloqueie no painel ou contate o suporte.';
    } else if (hashRequest === 500) {
      errorMsg.innerHTML = 'Ocorreu um erro inesperado, tente novamente mais tarde!';
    }
  }
  return false;
};

// ! playlist array
let playlist = [];

const getPlaylist = () => [...playlist];

const pushElementPlaylist = (obj) => playlist.push(obj);

const setPlaylist = (newPlaylist) => {
  playlist = newPlaylist;
};

let playlistIndex = 0;

const getPlaylistIndex = () => playlistIndex;

const setPlaylistIndex = (index) => {
  playlistIndex = index;
};

let playlistIsUpdated = false;

const getPlaylistIsUpdated = () => playlistIsUpdated;

const setPlaylistIsUpdated = (bool) => {
  playlistIsUpdated = bool;
};

let skipMedia = false;

const getSkipMedia = () => skipMedia;

const setSkipMedia = (bool) => {
  skipMedia = bool;
};

// Indica se o skip foi causado por erro (arquivo não encontrado, template falhou, etc.)
// Usado para distinguir de skips intencionais (fora do agendamento, single_play, real_time)
let skipMediaError = false;

const getSkipMediaError = () => skipMediaError;

const setSkipMediaError = (bool) => {
  skipMediaError = bool;
};

// Indica que uma mídia real_time está sendo reproduzida via socket (scheduledPub)
// O loop da playlist deve aguardar antes de iniciar o próximo item
let realTimeMediaPlaying = false;

const getRealTimeMediaPlaying = () => realTimeMediaPlaying;

const setRealTimeMediaPlaying = (bool) => {
  realTimeMediaPlaying = bool;
};

// Prioritary playlist
const prioritaryPlaylist = [];

const getPrioritaryPlaylist = () => prioritaryPlaylist;

const pushElementPrioritaryPlaylist = (obj) => prioritaryPlaylist.push(obj);

let prioritaryMedia = {};

const getPrioritaryMedia = () => prioritaryMedia;

const setPrioritaryMedia = (obj) => {
  prioritaryMedia = obj;
};

let runPrioritaryPlaylist = false;

const getRunPrioritaryPlaylist = () => runPrioritaryPlaylist;

const setRunPrioritaryPlaylist = (bool) => {
  runPrioritaryPlaylist = bool;
};

module.exports = {
  hash,
  getVideos,
  insertVideo,
  getHash,
  setHash,
  saveHash,
  getInitialHash,
  getAltura,
  getLargura,
  getPlaylist,
  pushElementPlaylist,
  setPlaylist,
  getPlaylistIndex,
  setPlaylistIndex,
  getPlaylistIsUpdated,
  setPlaylistIsUpdated,
  getSkipMedia,
  setSkipMedia,
  getSkipMediaError,
  setSkipMediaError,
  getPrioritaryPlaylist,
  pushElementPrioritaryPlaylist,
  getRunPrioritaryPlaylist,
  setRunPrioritaryPlaylist,
  getPrioritaryMedia,
  setPrioritaryMedia,
  getRealTimeMediaPlaying,
  setRealTimeMediaPlaying,
};
