const home = require('os').homedir();
const platform = require('os').platform();
const { getDirectory } = require('../getDirectory');
const { setPlaylist, getPlaylist } = require('../../globalState');
const { referenceFilesRequest } = require('../../http/referenceFilesRequest');
const { playlistData } = require('../../http/playlistData');
const { getHash } = require('../../globalState');
const { saveReferenceFile } = require('../../http/downloadReferenceFile');
const { infoLog, errorLog } = require('../loggers');
const { insertPlaylistInJson } = require('./playlistDataConverter');

const checkNewMedias = async () => {
  try {
    infoLog('Entrou na rotina que faz a checagem por novas mídias');
    const hash = getHash();
    const referenceFiles = await referenceFilesRequest(hash);
    const playlistMedias = await playlistData(hash);

    for (let i = 0; i < playlistMedias.length; i += 1) {
      const media = playlistMedias[i];
      const arquivo = media.arquivo.split('/')[1].split('.')[0];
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
            if (parametroValue.match(/jpg|jpeg|png|gif|webm|mp4|mp3/g)) {
              const file = parametroValue.split('/')[3].split('.')[0];
              const refParametro = referenceFiles.find((media) => media.filename === file);
              if (!refParametro) continue;

              await saveReferenceFile(refParametro);
              const dir = getDirectory(refParametro.type);

              let homePath = home;
              if (platform === 'win32') {
                if (dir !== 'videos') {
                  homePath = homePath.replace('Users', 'Users\\').replace(/(\s+)/g, '\\$1');
                }
              }

              const localPath = `${homePath}/.playerv2/${dir}/${refParametro.filename}.${refParametro.type}`;
              // Muda o parâmetro baixado para o caminho que o mesmo está localizado no computador.
              media.parametros[parametro] = localPath;
            }
          }
        }

        await saveReferenceFile(media);
      } catch (e) {
        if (e.message === 'NETWORK_ERROR' || e.message === 'INVALID_MD5_HASH') {
          if (i !== playlistMedias.length - 1) {
            console.log('indo pra próxima mídia... !');
            continue;
          } else {
            console.log('saindo do for por ser a ultima midia');
            break;
          }
        }
      }
    }

    const currentPlaylist = getPlaylist();
    if (JSON.stringify(currentPlaylist) !== JSON.stringify(playlistMedias)) {
      setPlaylist(playlistMedias);
      insertPlaylistInJson(playlistMedias);
      infoLog('Atualizando as mídias da playlist');
    } else {
      infoLog('Não houve mudanças na playlist');
    }
  } catch (e) {
    errorLog(`Erro ao tentar atualizar a playlist: ${e.message}`);
  }
};

module.exports = { checkNewMedias };
