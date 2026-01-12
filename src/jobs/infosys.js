const si = require('systeminformation');
const axios = require('../http/axiosConfig');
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
    infoLog('Acabou a memoria');
  }

  if (infosData.currentLoad.currentLoad > 90) {
    infoLog('CPU maior que 90%');
  }

  if (infosData.fsSize[0].use > 90) {
    infoLog('Disco esgotando espaço (mais de 90%)');
  }

  const infosJson = JSON.stringify(infosData);
  const hash = getHash();
  const infosysEndpoint = await getConfigKey('infosysEndpoint');

  await axios.post(`${infosysEndpoint}/${hash}`, infosJson, {
    headers: {
      'Content-Type': 'application/json',
    },
  });
  infoLog('Informações da máquina enviadas com sucesso para a API!');
};

module.exports = { infosys };
