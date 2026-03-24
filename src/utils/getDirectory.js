const { errorLog } = require('./loggers');
const {
  isSupportedImageExtension,
  isSupportedVideoExtension,
  isSupportedAudioExtension,
  isSupportedTemplateExtension,
} = require('./mediaExtensions');

const getDirectory = (fileType) => {
  let dir;
  const normalized = typeof fileType === 'string' ? fileType.toLowerCase() : fileType;

  if (isSupportedImageExtension(normalized)) dir = 'imagens';
  else if (isSupportedTemplateExtension(normalized)) dir = 'templates_html5';
  else if (isSupportedVideoExtension(normalized)) dir = 'videos';
  else if (isSupportedAudioExtension(normalized)) dir = 'audio';
  else {
    errorLog(`UNKNOWN FILE TYPE: ${fileType}`);
    throw new Error('UNKNOWN FILE TYPE');
  }
  return dir;
};

module.exports = { getDirectory };
