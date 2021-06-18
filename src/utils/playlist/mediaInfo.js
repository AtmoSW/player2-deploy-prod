const home = require('os').homedir();
const { getData, serialize } = require('./playlistDataConverter');
const { errorLog } = require('../loggers');

exports.mediaInfo = async (item) => {
  let mediaDir;
  let tag;
  const appDir = `${home}/.playerv2`;
  let variables;
  let src;
  switch (item.type) {
    case 'jpg':
    case 'png':
    case 'jpeg':
    case 'gif':
      mediaDir = 'imagens';
      tag = 'img';
      src = `${appDir}/${mediaDir}/${item.filename}.${item.type}`;
      break;
    case 'zip':
      mediaDir = 'templates_html5';
      variables = `${serialize(item.parametros)}&${await getData()}`;
      src = `${appDir}/${mediaDir}/${item.filename}/index.html?${variables}`;
      tag = 'iframe';
      break;
    case 'mp4':
      mediaDir = 'videos';
      tag = 'video';
      src = `${appDir}/${mediaDir}/${item.filename}.${item.type}`;
      break;
    default:
      errorLog(`UNKNOWN FILE TYPE: ${item.type}`);
      throw new Error('UNKNOWN FILE TYPE');
  }

  const mediaInfoObj = {
    tag,
    src,
  };

  return mediaInfoObj;
};
