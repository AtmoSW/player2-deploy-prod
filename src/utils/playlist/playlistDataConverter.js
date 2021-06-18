/* eslint-disable no-prototype-builtins */
const fs = require('fs').promises;
const home = require('os').homedir();

const cachePath = `${home}/.playerv2/playlist_cache/playlist.json`;

const insertDataInJson = async (data) => {
  try {
    const playlistCache = JSON.stringify(data);

    await fs.writeFile(cachePath, playlistCache);
  } catch (e) {
    console.log(e);
  }
};

const insertPlaylistInJson = async (data) => {
  try {
    const playlistJson = JSON.stringify(data);
    const playlistPath = `${home}/.playerv2/playlist_cache/saved-playlist.json`;
    await fs.writeFile(playlistPath, playlistJson);
  } catch (e) {
    console.log(e);
  }
};

const convertToQueryString = (name, arr) => {
  let data = '';
  for (let i = 0; i < arr.length; i += 1) {
    if (name === 'acao') {
      if (i !== arr.length - 1) {
        data += `${serialize(alterarKey(arr[i], i, name))}&`;
      } else {
        data += `${serialize(alterarKey(arr[i], i, name))}`;
      }
    } else {
      data += `${serialize(alterarKey(arr[i], i, name))}&`;
    }
  }
  return data;
};

const getData = async () => {
  const playlistCacheJson = await fs.readFile(cachePath);
  const playlistCache = JSON.parse(playlistCacheJson);

  const { clima } = playlistCache;
  const arrClima = Object.keys(clima);

  const acoes = convertToQueryString('acao', playlistCache.acao);
  const cotacoes = convertToQueryString('moeda', playlistCache.cambio);
  const bolsas = convertToQueryString('bolsa', playlistCache.bolsas);
  let climaData = '';
  if (clima[arrClima]) {
    climaData = convertToQueryString('clima', clima[arrClima]);
  }

  const data = `${acoes}${cotacoes}${bolsas}${climaData}`;
  return data;
};

const serialize = (obj) => {
  const str = [];
  for (const p in obj) {
    if (obj.hasOwnProperty(p)) {
      str.push(`${p}=${obj[p]}`);
    }
  }

  return str.join('&');
};

function alterarKey(entry, i, nome) {
  return Object.keys(entry).reduce((obj, key) => {
    const value = entry[key]; // ler o valor
    key = `${key}_${nome}${i}`; // mudar o nome da chave
    obj[key] = value;
    return obj;
  }, {});
}

module.exports = {
  insertDataInJson,
  insertPlaylistInJson,
  getData,
  serialize,
};
