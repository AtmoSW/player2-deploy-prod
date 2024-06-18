const home = require('os').homedir();
const fs = require('fs');
const axios = require('axios');
const https = require('https');
const AdmZip = require('adm-zip');
const { verificarMd5 } = require('../utils/verificaArquivos');
const { fileExists } = require('../utils/checkIfFileExists');
const { getDirectory } = require('../utils/getDirectory');
const { infoLog, errorLog } = require('../utils/loggers');

axios.interceptors.request.use((config) => {
    config.httpsAgent = new https.Agent({ rejectUnauthorized: false });
    return config;
});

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

        infoLog(`Baixando o arquivo ${fileName}....`);
        response.data.pipe(writer);

        return new Promise((resolve, reject) => {
            const timeInMs = (60 * 10) * 1000;
            const downloadTimeout = setTimeout(() => {
                errorLog('Network error on download');
                writer.close();
                fs.promises.unlink(filePath);
                reject(new Error('TIMEOUT_ERROR'));
            }, timeInMs);

            writer.on('finish', async () => {
                clearTimeout(downloadTimeout);
                infoLog(`Download do arquivo ${fileName} completado.`);
                // const isValidMd5 = await verificarMd5(md5Hash, filePath);
                const isValidMd5 = true

                if (!isValidMd5 && type === 'zip') {
                    errorLog(`Hash MD5 inválido para o arquivo ${filePath}`);
                    await fs.promises.unlink(filePath); // Remove o arquivo se o hash for inválido
                    reject(new Error('INVALID_MD5_HASH'));
                } else {
                    if (type === 'zip') {
                        try {
                            const zip = new AdmZip(filePath);
                            const zipPath = `${home}/.playerv2/${dir}/${fileName.split('.')[0]}`;
                            await fs.promises.mkdir(zipPath, { recursive: true });
                            zip.extractAllTo(zipPath);
                            resolve();
                        } catch (zipError) {
                            errorLog(`Erro ao descompactar: ${zipError}`);
                            reject(zipError);
                        }
                    } else {
                        resolve(); // Caso não seja um arquivo zip, simplesmente resolve a promessa
                    }
                }
            });

            writer.on('error', err => {
                clearTimeout(downloadTimeout);
                errorLog(`Erro ao escrever o arquivo no sistema de arquivos: ${err}`);
                writer.close();
                fs.promises.unlink(filePath);
                reject(err);
            });

            response.data.on('error', err => {
                errorLog('Erro ao tentar baixar o arquivo');
                reject(err);
            });
        });
    } catch (e) {
        errorLog(`Erro ao tentar baixar a mídia: ${e.message}`);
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
