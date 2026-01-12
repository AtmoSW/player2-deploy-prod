const { readFileAsJson } = require('../src/utils/readFileAsJson');
const fs = require('fs').promises;

let configCache = null;
let configLastModified = null;
const configPath = `${__dirname}/config.json`;

/**
 * Obtém uma chave específica do arquivo de configuração
 * Implementa cache em memória para evitar múltiplas leituras do disco
 * @param {string} key - Chave da configuração desejada
 * @returns {Promise<any>} Valor da configuração
 */
const getConfigKey = async (key) => {
  try {
    // Verifica se o arquivo foi modificado desde a última leitura
    const stats = await fs.stat(configPath);
    
    if (!configCache || !configLastModified || stats.mtime > configLastModified) {
      // Recarrega o cache se não existir ou se o arquivo foi modificado
      const configJson = await readFileAsJson(configPath);
      configCache = JSON.parse(configJson);
      configLastModified = stats.mtime;
    }
    
    return configCache[key];
  } catch (error) {
    console.error(`Erro ao ler configuração: ${error.message}`);
    throw error;
  }
};

/**
 * Limpa o cache de configuração (útil para testes ou atualizações forçadas)
 */
const clearConfigCache = () => {
  configCache = null;
  configLastModified = null;
};

module.exports = { getConfigKey, clearConfigCache };
