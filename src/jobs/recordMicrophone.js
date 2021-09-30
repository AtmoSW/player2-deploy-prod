/* eslint-disable no-loop-func */
const { desktopCapturer } = require('electron');
const fs = require('fs');
const axios = require('axios');
const https = require('https');

axios.interceptors.request.use((config) => {
  config.httpsAgent = new https.Agent({ rejectUnauthorized: false });
  return config;
});
const home = require('os').homedir();
const { errorLog, infoLog } = require('../utils/loggers');
const { getConfigKey } = require('../../config/getConfigKey');
const { getHash } = require('../globalState');

let mediaRecorder;
const recordedChunks = [];

const recordAudio = () => {
  desktopCapturer.getSources({ types: ['window', 'screen'] }).then(async (sources) => {
    for (const source of sources) {
      if (source.name === 'Player2') {
        try {
          const stream = await navigator.mediaDevices.getUserMedia({
            audio: true,
          });

          handleStream(stream);
          await new Promise((resolve) => setTimeout(() => {
            mediaRecorder.stop();
            resolve();
          }, 10000));
        } catch (e) {
          handleError(e);
        }
        return;
      }
    }
  });
};

function handleStream(stream) {
  mediaRecorder = new MediaRecorder(stream);
  mediaRecorder.start();

  // Register Event Handlers
  mediaRecorder.ondataavailable = handleDataAvailable;
  mediaRecorder.onstop = handleStop;
}

const handleDataAvailable = (e) => recordedChunks.push(e.data);

const handleStop = async () => {
  try {
    const blob = new Blob(recordedChunks, {
      type: 'audio/mpeg',
    });
    const buffer = Buffer.from(await blob.arrayBuffer());

    const timestamp = new Date().getTime();
    const audioPath = `${home}/.playerv2/audio/${timestamp}.mp3`;
    await fs.promises.writeFile(audioPath, buffer);
    const formData = new FormData();

    formData.append('capture', blob, 'audio.mp3');

    const hash = getHash();
    const audioEndpoint = await getConfigKey('recordAudioEndpoint');
    const audioRequestUrl = `${audioEndpoint}/${hash}`;

    await axios.post(audioRequestUrl, formData, {
      headers: {
        'Content-Type': 'multipart/form-data',
      },
    });
    await fs.promises.unlink(audioPath);
    infoLog('enviou o áudio para a API com sucesso!');
  } catch (e) {
    console.log(`Erro ao tentar enviar o áudio para a API ${e.message}`);
  }
};

const handleError = (e) => {
  errorLog(`Erro ao tentar gravar audio: ${e.message}`);
};

module.exports = { recordAudio };
