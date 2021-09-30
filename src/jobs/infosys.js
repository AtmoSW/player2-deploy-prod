const si = require('systeminformation');
const axios = require('axios');
const https = require('https');

axios.interceptors.request.use((config) => {
  config.httpsAgent = new https.Agent({ rejectUnauthorized: false });
  return config;
});
const { getConfigKey } = require('../../config/getConfigKey');
const { infoLog } = require('../utils/loggers');
const { getHash } = require('../globalState');

const infosys = async () => {
  const infos = {
    cpu: 'brand',
    cpuTemperature: 'main, max',
    system: 'model, manufacturer, version',
    osInfo: 'arch, distro, platform, release, serial',
    networkInterfaces: 'ip4, ip4subnet, ip6, ip6subnet, mac, type',
    mem: 'total, free, used',
    currentLoad: 'currentLoad, currentLoadUser, currentLoadSystem',
    diskLayout: 'device, interfaceType, name, serialNum, size, type, vendor',
    fsSize: '*',
  };
  const infosData = await si.get(infos);

  if (infosData.mem.free === infosData.mem.used) {
    console.log('Acabou a memoria');
  }

  if (infosData.currentLoad.currentLoad > 90) {
    console.log('CPU maior que 10');
  }

  if (infosData.fsSize[0].use > 90) {
    console.log('Disco esgotando espaço');
  }

  const infosJson = JSON.stringify(infosData);
  const hash = getHash();
  const infosysEndpoint = await getConfigKey('infosysEndpoint');

  await axios.post(`${infosysEndpoint}/${hash}`, infosJson, {
    headers: {
      'Content-Type': 'multipart/form-data',
    },
  });
  infoLog('Informações da máquina enviadas com sucesso para a API!');
};

module.exports = { infosys };
