const { errorLog } = require('./loggers');

const getDirectory = (fileType) => {
  let dir;
  switch (fileType) {
    case 'jpg':
    case 'png':
    case 'jpeg':
    case 'gif':
      dir = 'imagens';
      break;
    case 'zip':
      dir = 'templates_html5';
      break;
    case 'mp4':
    case 'webm':
      dir = 'videos';
      break;
    case 'mp3':
      dir = 'audio';
      break;
    default:
      errorLog(`UNKNOWN FILE TYPE: ${fileType}`);
      throw new Error('UNKNOWN FILE TYPE');
  }
  return dir;
};

module.exports = { getDirectory };
