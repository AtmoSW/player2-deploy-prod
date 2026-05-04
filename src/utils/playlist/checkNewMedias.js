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
const { isSupportedMediaPath } = require('../mediaExtensions');

const checkNewMedias = async () => {
  try {
    infoLog('Entrou na rotina que faz a checagem por novas mídias');
    const hash = getHash();
    const referenceFiles = await referenceFilesRequest(hash);
    
    // Validação: se referenceFiles for null ou vazio, não pode processar
    if (!referenceFiles || !Array.isArray(referenceFiles) || referenceFiles.length === 0) {
      errorLog('Reference files não disponíveis ou vazios, pulando atualização da playlist');
      return { hasChanged: false, removedIds: [] };
    }
    
    const playlistMedias = await playlistData(hash);

    for (let i = 0; i < playlistMedias.length; i += 1) {
      const media = playlistMedias[i];
      
      // Validação: verificar se media.arquivo existe e é uma string válida
      if (!media || !media.arquivo || typeof media.arquivo !== 'string') {
        errorLog(`Mídia ${i} inválida: arquivo não definido ou inválido`);
        continue;
      }
      
      const arquivoParts = media.arquivo.split('/');
      if (arquivoParts.length < 2) {
        errorLog(`Mídia ${i} inválida: formato de arquivo incorreto (${media.arquivo})`);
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

                let homePath = home;
                if (platform === 'win32') {
                  if (dir !== 'videos') {
                    homePath = homePath.replace('Users', 'Users\\').replace(/(\s+)/g, '\\$1');
                  }
                }

                const localPath = `${homePath}/.playerv2/${dir}/${refParametro.filename}.${refParametro.type}`;
                // Muda o parâmetro baixado para o caminho que o mesmo está localizado no computador.
                media.parametros[parametro] = localPath;
              } else {
                errorLog(`Parâmetro ${parametro} com formato inválido: ${parametroValue}`);
                continue;
              }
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
    
    // Comparação: verifica tamanho, IDs, MD5Hash, arquivo, duração, horário agendado e parâmetros de template
    const hasChanged = currentPlaylist.length !== playlistMedias.length
      || !currentPlaylist.every((currentMedia, index) => {
        const newMedia = playlistMedias[index];
        if (!newMedia) return false;
        if (currentMedia.id !== newMedia.id) return false;
        if (currentMedia.md5Hash !== newMedia.md5Hash) return false;
        if (currentMedia.arquivo !== newMedia.arquivo) return false;
        if (currentMedia.duracao !== newMedia.duracao) return false;
        if (JSON.stringify(currentMedia.periodo) !== JSON.stringify(newMedia.periodo)) return false;
        if (JSON.stringify(currentMedia.parametros) !== JSON.stringify(newMedia.parametros)) return false;
        return true;
      });
    
    if (hasChanged) {
      // Identifica mídias removidas (presentes na playlist atual mas não na nova)
      const currentIds = new Set(currentPlaylist.map(media => media.id));
      const newIds = new Set(playlistMedias.map(media => media.id));
      const removedIds = currentPlaylist
        .filter(media => !newIds.has(media.id))
        .map(media => media.id);
      
      setPlaylist(playlistMedias);
      insertPlaylistInJson(playlistMedias);
      infoLog('Atualizando as mídias da playlist');
      
      // Retorna informações sobre as mudanças para que o main process possa notificar o renderer
      return { hasChanged: true, removedIds };
    } else {
      infoLog('Não houve mudanças na playlist');
      return { hasChanged: false, removedIds: [] };
    }
  } catch (e) {
    errorLog(`Erro ao tentar atualizar a playlist: ${e.message}`);
    return { hasChanged: false, removedIds: [] };
  }
};

module.exports = { checkNewMedias };
