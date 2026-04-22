const { readFileAsJson } = require('../src/utils/readFileAsJson');
const fs = require('fs').promises;

let configCache = null;
let configLastModified = null;
const configPath = `${__dirname}/config.json`;

const DEFAULT_HEALTH = {
  healthCollectTime: 600000,
  healthFlushTime: 600000,
};

/**
 * Corrige URLs salvas com "http:/" ou "https:/" em vez de "//".
 */
const fixMalformedUrls = (obj) => {
  if (!obj || typeof obj !== 'object') return;
  Object.keys(obj).forEach((key) => {
    const v = obj[key];
    if (typeof v !== 'string') return;
    if (v.startsWith('https:/') && !v.startsWith('https://')) {
      obj[key] = `https://${v.slice('https:/'.length)}`;
    } else if (v.startsWith('http:/') && !v.startsWith('http://')) {
      obj[key] = `http://${v.slice('http:/'.length)}`;
    }
  });
};

/**
 * Deriva o endpoint de health a partir do listaCacheEndpoint (mesmo host /api/publicador).
 */
const deriveHealthEndpoint = (listaCacheEndpoint) => {
  if (!listaCacheEndpoint || typeof listaCacheEndpoint !== 'string') return null;
  const m = listaCacheEndpoint.match(/^(https?:\/\/[^/]+\/api\/publicador)\//i);
  if (m) {
    return `${m[1]}/maquina/health`;
  }
  return null;
};

/**
 * Garante chaves de health mesmo em config antigo sem esses campos.
 */
const applyHealthDefaults = (config) => {
  fixMalformedUrls(config);
  if (!config.healthEndpoint) {
    const derived = deriveHealthEndpoint(config.listaCacheEndpoint);
    if (derived) {
      config.healthEndpoint = derived;
    }
  }
  if (config.healthCollectTime == null) {
    config.healthCollectTime = DEFAULT_HEALTH.healthCollectTime;
  }
  if (config.healthFlushTime == null) {
    config.healthFlushTime = DEFAULT_HEALTH.healthFlushTime;
  }
};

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
      applyHealthDefaults(configCache);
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
