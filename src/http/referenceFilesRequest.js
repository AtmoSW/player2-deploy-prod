const axios = require('axios');
const https = require('https');

axios.interceptors.request.use((config) => {
  config.httpsAgent = new https.Agent({ rejectUnauthorized: false });
  return config;
});

const { assignReferenceFiles } = require('../utils/assignReferenceFiles');
const { errorLog } = require('../utils/loggers');
const { getConfigKey } = require('../../config/getConfigKey');

const referenceFilesRequest = async (hash) => {
  try {
    const referenceEndpoint = await getConfigKey('listaCacheEndpoint');
    const referenceEndpointWithHash = `${referenceEndpoint}/${hash}`;

    const response = await axios.get(referenceEndpointWithHash);
    const { data } = response;

    const requestReferenceFiles = data.split('\n');

    const filteredReferenceFiles = requestReferenceFiles.filter((item) => !item.includes('.swf') && item !== '');

    const referenceFilesArr = assignReferenceFiles(filteredReferenceFiles);

    return referenceFilesArr;
  } catch (error) {
    errorLog(`erro ao fazer a requisição que obtém os dados dos arquivos: ${error.message}`);
    return null;
  }
};

module.exports = { referenceFilesRequest };
