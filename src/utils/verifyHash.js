const axios = require('../http/axiosConfig');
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
