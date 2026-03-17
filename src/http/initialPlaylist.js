/* eslint-disable consistent-return */
const home = require('os').homedir();
const platform = require('os').platform();
const {
  pushElementPlaylist, getPrioritaryPlaylist, getHash, getPlaylist,
} = require('../globalState');
const { referenceFilesRequest } = require('./referenceFilesRequest');
const { playlistData } = require('./playlistData');
const { setMediaCronjob } = require('../utils/playlist/setMediaCronjob');
const { saveReferenceFile } = require('./downloadReferenceFile');
const { executionLog, infoLog } = require('../utils/loggers');
const { getDirectory } = require('../utils/getDirectory');
const { insertPlaylistInJson } = require('../utils/playlist/playlistDataConverter');
const { readFileAsJson } = require('../utils/readFileAsJson');
const { isSupportedMediaPath } = require('../utils/mediaExtensions');

const initialPlaylist = async (window) => {
  try {
    const hash = getHash();
    const referenceFiles = await referenceFilesRequest(hash);
    
    // Validação: se referenceFiles for null ou vazio, não pode processar
    if (!referenceFiles || !Array.isArray(referenceFiles) || referenceFiles.length === 0) {
      errorLog('Reference files não disponíveis ou vazios, não é possível carregar playlist inicial');
      throw new Error('Reference files não disponíveis');
    }
    
    const playlistMedias = await playlistData(hash);
    const prioritaryPlaylist = getPrioritaryPlaylist();
    if (prioritaryPlaylist) {
      prioritaryPlaylist.forEach((media) => playlistMedias.push(media));
    }

    for (let i = 0; i < playlistMedias.length; i += 1) {
      const media = playlistMedias[i];
      
      // Validação: verificar se media.arquivo existe e é uma string válida
      if (!media || !media.arquivo || typeof media.arquivo !== 'string') {
        infoLog(`Mídia ${i} inválida: arquivo não definido ou inválido`);
        continue;
      }
      
      const arquivoParts = media.arquivo.split('/');
      if (arquivoParts.length < 2) {
        infoLog(`Mídia ${i} inválida: formato de arquivo incorreto (${media.arquivo})`);
        continue;
      }
      
      const arquivo = arquivoParts[1].split('.')[0];
      const refFile = referenceFiles.find((media) => media.filename === arquivo);

      if (!refFile) continue;

      media.cdnReference = refFile.cdnReference;
      media.date = refFile.date;
      media.filename = refFile.filename;
      media.type = refFile.type;
      media.md5Hash = refFile.md5Hash;

      try {
        if (media.parametros) {
          for (const parametro of Object.keys(media.parametros)) {
            const parametroValue = media.parametros[parametro];
            if (parametroValue && typeof parametroValue === 'string' && isSupportedMediaPath(parametroValue)) {
              const parametroParts = parametroValue.split('/');
              if (parametroParts.length >= 4) {
                const file = parametroParts[3].split('.')[0];
                const refParametro = referenceFiles.find((media) => media.filename === file);
                if (!refParametro) continue;

                await saveReferenceFile(refParametro);
                const dir = getDirectory(refParametro.type);
                // Muda o parâmetro baixado para o caminho que o mesmo está localizado no computador.
                let homePath = home;
                if (platform === 'win32') {
                  if (dir !== 'videos') {
                    homePath = homePath.replace('Users', 'Users\\').replace(/(\s+)/g, '\\$1');
                  }
                }

                const localPath = `${homePath}/.playerv2/${dir}/${refParametro.filename}.${refParametro.type}`;

                media.parametros[parametro] = localPath;
              } else {
                infoLog(`Parâmetro ${parametro} com formato inválido: ${parametroValue}`);
                continue;
              }
            }
          }
        }

        await saveReferenceFile(media);

        if (media.origem === '3') {
          setMediaCronjob(media, window);
          continue;
        }
        pushElementPlaylist(media);

        if (i === 0) {
          window.webContents.send('downloaded-first');
          executionLog(`Disparou o evento pra iniciar a playlist, adicionando a mídia ${media.filename}`);
        } else {
          window.webContents.send('updated-playlist');
          executionLog(`Adicionou a midia ${media.filename} na playlist`);
        }
      } catch (e) {
        console.log('ERRRRR00 =>>', e.message);
        if (e.message === 'NETWORK_ERROR' || e.message === 'INVALID_MD5_HASH') {
          if (i !== playlistMedias.length - 1) {
            infoLog('indo pra próxima mídia... !');
            continue;
          } else {
            infoLog('saindo do for por ser a ultima midia');
            break;
          }
        } else if (e.message === 'Error: Request failed with status code 404') {
          infoLog('pulando mídia que não existe na cdn');
          continue;
        } else {
          throw new Error(e);
        }
      }
    }

    const playlist = getPlaylist();
    await insertPlaylistInJson(playlist);
  } catch (e) {
    // Retornar playlist em caso de erro
    console.log(`Erro ao tentar recuperar a playlist: ${e.message}`);
    const playlistPath = `${home}/.playerv2/playlist_cache/saved-playlist.json`;
    const playlistJson = await readFileAsJson(playlistPath);
    const playlist = JSON.parse(playlistJson);
    playlist.map((item) => pushElementPlaylist(item));
    window.webContents.send('downloaded-first');
  }
};

module.exports = {
  initialPlaylist,
};
