const home = require('os').homedir();
const fs = require('fs');
const axios = require('axios');
const https = require('https');

axios.interceptors.request.use((config) => {
  config.httpsAgent = new https.Agent({ rejectUnauthorized: false });
  return config;
});
const AdmZip = require('adm-zip');
const { verificarMd5 } = require('../utils/verificaArquivos');
const { fileExists } = require('../utils/checkIfFileExists');
const { getDirectory } = require('../utils/getDirectory');
const { infoLog, errorLog } = require('../utils/loggers');

const downloadReferenceFile = async (fileUrl, fileName, type, md5Hash) => {
  try {
    const dir = getDirectory(type);
    const filePath = `${home}/.playerv2/${dir}/${fileName}`;

    const response = await axios({
      method: 'GET',
      url: fileUrl,
      responseType: 'stream',
      headers: {
        'Content-Type': 'multipart/form-data',
      }
    });

    const writer = fs.createWriteStream(filePath);

    infoLog(`baixando o arquivo ${fileName}....`);
    await response.data.pipe(writer);

    let error = false;
    return new Promise((resolve, reject) => {
      const timeInMs = (60 * 10) * 1000;
      const downloadTimeout = setTimeout(() => {
        errorLog('Network error on download');
        reject(Error('TIMEOUT_ERROR'));
        error = true;
        writer.close();
      }, timeInMs);

      response.data.on('error', (err) => {
        infoLog('Erro ao tentar baixar o arquivo');
        reject(err);
      });

      response.data.on('end', async () => {
        infoLog(`Verificando hash md5 do arquivo ${fileName}`);
        // Verifica MD5
        const isValidMd5 = verificarMd5(md5Hash, filePath);

        if (type === 'zip') {
          if (isValidMd5) {
            infoLog(`Hash md5 do arquivo ${fileName} está válido!`);
            clearTimeout(downloadTimeout);
          } else {
            errorLog(`Hash invalido! (arquivo: ${filePath})`);
            error = true;
            errorMD5 = true;
            reject(Error('INVALID_MD5_HASH'));
          }
        }

        if (!error) {
          if (type === 'zip') {
            const zip = AdmZip(filePath);
            const zipPath = `${home}/.playerv2/${dir}/${fileName.split('.')[0]}`;
            // Cria diretório com o nome do arquivo zip
            await fs.promises.mkdir(zipPath, { recursive: true });
            await zip.extractAllTo(zipPath);
          }
          resolve();
        } else {
          await fs.promises.unlink(filePath);
          clearTimeout(downloadTimeout);
          reject();
        }
      });
    });
  } catch (e) {
    console.log(`Erro ao tentar baixar a mídia: ${e.message}`);
    throw new Error(e);
  }
};

const saveReferenceFile = async (media) => {
  const filePath = `${media.filename}.${media.type}`;
  const fileUrl = `${media.cdnReference}${media.date}/${filePath}`;
  const dir = getDirectory(media.type);
  const checkFile = await fileExists(`${home}/.playerv2/${dir}/${filePath}`);

  if (!checkFile) {
    await downloadReferenceFile(fileUrl, filePath, media.type, media.md5Hash);
  }
};

module.exports = { downloadReferenceFile, saveReferenceFile };
