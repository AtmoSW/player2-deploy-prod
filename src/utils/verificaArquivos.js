const home = require('os').homedir();
const fs = require('fs');
const md5File = require('md5-file');

const { fileExists } = require('./checkIfFileExists');
const { errorLog } = require('./loggers');

const appDir = `${home}/.playerv2`;

exports.verificaArquivos = async function verificaArquivos() {
  try {
    const appSubDirs = ['audio', 'boot_logs', 'config', 'errors_logs', 'execution_logs',
      'imagens', 'info_logs', 'logs', 'memory_logs', 'outros', 'playlist_cache',
      'screenshots', 'templates_html5', 'video_recorder', 'videos'];

    for (const subDir of appSubDirs) {
      const checkFile = await fileExists(`${appDir}/${subDir}`);
      if (!checkFile) {
        fs.mkdirSync(`${appDir}/${subDir}`);
        console.log(`Diretório ${appDir}/${subDir} criado com sucesso!`);
      } else {
        console.log(`Diretório ${appDir}/${subDir} já existe`);
      }
    }

    // Cria o json que os templates leem para ter acesso aos dados enviados pela API
    await criaPlaylistCache();
    await criaArquivoResolucao();
  } catch (e) {
    errorLog(`Erro ao tentar verificar os arquivos: ${e}`);
  }
};

const criaPlaylistCache = async () => {
  const playlistCachePath = `${appDir}/playlist_cache/playlist.json`;
  try {
    const checkFile = await fileExists(playlistCachePath);

    if (!checkFile) {
      await fs.promises.writeFile(playlistCachePath, JSON.stringify({}));
    }
  } catch (e) {
    console.log(e);
  }
};

const criaArquivoResolucao = async () => {
  const configPath = `${appDir}/config/resolucao.json`;
  try {
    const checkFile = await fileExists(configPath);

    if (!checkFile) {
      await fs.promises.writeFile(configPath, JSON.stringify({"largura":"1920","altura":"1080"}));
      app.relaunch();
    }
  } catch (e) {
    console.log(e);
  }
};

exports.verificarMd5 = (md5Hash, file) => md5File.sync(file) === md5Hash;
