const axios = require('axios');
const https = require('https');

axios.interceptors.request.use((config) => {
  config.httpsAgent = new https.Agent({ rejectUnauthorized: false });
  return config;
});
const { getConfigKey } = require('../../config/getConfigKey');

exports.verifyHash = async (hash) => {
  try {
    const cacheEndpoint = await getConfigKey('listaCacheEndpoint');
    const response = await axios.get(`${cacheEndpoint}/${hash}`);
    return response.status;
  } catch (e) {
    if (e.message === 'Network Error') return 500;
    return e.response.status;
  }
};
