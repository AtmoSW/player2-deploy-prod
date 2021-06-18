const { readFileAsJson } = require('../src/utils/readFileAsJson');

const getConfigKey = async (key) => {
  const configJson = await readFileAsJson(`${__dirname}/config.json`);
  const configFile = JSON.parse(configJson);
  return configFile[key];
};

module.exports = { getConfigKey };
