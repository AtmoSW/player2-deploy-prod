/* eslint-disable no-loop-func */
const axios = require('axios');
const https = require('https');

axios.interceptors.request.use((config) => {
  config.httpsAgent = new https.Agent({ rejectUnauthorized: false });
  return config;
});
const { desktopCapturer } = require('electron');
const fs = require('fs');
const home = require('os').homedir();
const { errorLog, infoLog } = require('../utils/loggers');
const { getHash } = require('../globalState');
const { getConfigKey } = require('../../config/getConfigKey');

let mediaRecorder;
const recordedChunks = [];

const recordWebcam = () => {
  desktopCapturer.getSources({ types: ['window', 'screen'] }).then(async (sources) => {
    for (const source of sources) {
      if (source.name === 'Player2') {
        try {
          const stream = await navigator.mediaDevices.getUserMedia({
            video: true,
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

  mediaRecorder.ondataavailable = handleDataAvailable;
  mediaRecorder.onstop = handleStop;
}

const handleDataAvailable = (e) => recordedChunks.push(e.data);

const handleStop = async () => {
  try {
    const blob = new Blob(recordedChunks, {
      type: 'video/mp4; codecs=vp9',
    });
    const buffer = Buffer.from(await blob.arrayBuffer());

    const timestamp = new Date().getTime();
    const videoPath = `${home}/.playerv2/video_recorder/${timestamp}.mp4`;

    const hash = getHash();
    const webcamEndpoint = await getConfigKey('recordWebcamEndpoint');
    const webcamRequestUrl = `${webcamEndpoint}/${hash}`;

    await fs.promises.writeFile(videoPath, buffer);

    const formData = new FormData();
    formData.append('capture', blob, 'webcam.mp4');

    await axios.post(webcamRequestUrl, formData, {
      headers: {
        'Content-Type': 'multipart/form-data',
      },
    });

    await fs.promises.unlink(videoPath);

    infoLog('video da webcam enviado para a API com sucesso!');
  } catch (e) {
    console.log(`Erro ao tentar enviar o vídeo da webcam para a API: ${e.message}`);
  }
};

const handleError = (e) => {
  errorLog(`Erro ao tentar gravar audio: ${e}`);
};

module.exports = { recordWebcam };
