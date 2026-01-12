const home = require('os').homedir();
const rimraf = require('rimraf');
const path = require('path');
const { promisify } = require('util');
const { infoLog, errorLog } = require('./loggers');

const rimrafAsync = promisify(rimraf);

/**
 * Deleta todas as pastas relacionadas ao player (.playerv2)
 * Inclui conteúdos baixados, configurações e caches
 */
const deletePlayerData = async () => {
  const playerDir = path.join(home, '.playerv2');
  
  try {
    infoLog('Iniciando limpeza de dados do player...');
    await rimrafAsync(playerDir);
    infoLog('Dados do player deletados com sucesso');
    return true;
  } catch (err) {
    errorLog(`Erro ao deletar dados do player: ${err.message}`);
    return false;
  }
};

/**
 * Deleta apenas as pastas de conteúdo baixado, mantendo configurações
 */
const deleteDownloadedContent = async () => {
  const folders = [
    '.playerv2/imagens',
    '.playerv2/templates_html5',
    '.playerv2/playlist_cache',
    '.playerv2/screenshots',
    '.playerv2/videos',
    '.playerv2/audio',
    '.playerv2/video_recorder',
  ];

  const homeDir = home;
  let success = true;

  try {
    infoLog('Iniciando limpeza de conteúdos baixados...');
    
    for (const folder of folders) {
      try {
        const folderPath = path.join(homeDir, folder);
        await rimrafAsync(folderPath);
        infoLog(`Pasta ${folder} deletada com sucesso`);
      } catch (err) {
        errorLog(`Erro ao deletar pasta ${folder}: ${err.message}`);
        success = false;
      }
    }
    
    return success;
  } catch (err) {
    errorLog(`Erro ao limpar conteúdos baixados: ${err.message}`);
    return false;
  }
};

/**
 * Deleta configurações do player
 */
const deleteConfig = async () => {
  const configPath = path.join(home, '.playerv2/config');
  
  try {
    infoLog('Deletando configurações do player...');
    await rimrafAsync(configPath);
    infoLog('Configurações deletadas com sucesso');
    return true;
  } catch (err) {
    errorLog(`Erro ao deletar configurações: ${err.message}`);
    return false;
  }
};

module.exports = {
  deletePlayerData,
  deleteDownloadedContent,
  deleteConfig,
};
