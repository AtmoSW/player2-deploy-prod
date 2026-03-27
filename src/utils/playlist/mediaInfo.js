const home = require('os').homedir();
const { getData, serialize } = require('./playlistDataConverter');
const { errorLog } = require('../loggers');
const {
  isSupportedImageExtension,
  isSupportedVideoExtension,
  isSupportedTemplateExtension,
  isSupportedAudioExtension,
} = require('../mediaExtensions');

exports.mediaInfo = async (item) => {
  let mediaDir;
  let tag;
  const appDir = `${home}/.playerv2`;
  let variables;
  let src;
  const type = typeof item?.type === 'string' ? item.type.toLowerCase() : item?.type;

  if (isSupportedImageExtension(type)) {
    mediaDir = 'imagens';
    tag = 'img';
    src = `${appDir}/${mediaDir}/${item.filename}.${type}`;
  } else if (isSupportedTemplateExtension(type)) {
    mediaDir = 'templates_html5';
    variables = `${serialize(item.parametros)}&${await getData()}`;
    src = `${appDir}/${mediaDir}/${item.filename}/index.html?${variables}`;
    tag = 'iframe';
  } else if (isSupportedVideoExtension(type)) {
    mediaDir = 'videos';
    tag = 'video';
    src = `${appDir}/${mediaDir}/${item.filename}.${type}`;
  } else if (isSupportedAudioExtension(type)) {
    mediaDir = 'audio';
    tag = 'audio';
    src = `${appDir}/${mediaDir}/${item.filename}.${type}`;
  } else {
    errorLog(`UNKNOWN FILE TYPE: ${item?.type}`);
    throw new Error('UNKNOWN FILE TYPE');
  }

  const mediaInfoObj = {
    tag,
    src,
  };

  return mediaInfoObj;
};
