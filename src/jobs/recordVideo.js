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
const { getHash } = require('../globalState');
const { getConfigKey } = require('../../config/getConfigKey');

let mediaRecorder;
const recordedChunks = [];
const section = document.querySelector('section');

const recordVideo = () => {
  desktopCapturer.getSources({ types: ['window', 'screen'] }).then(async (sources) => {
    for (const source of sources) {
      if (source.name === 'Player2') {
        try {
          const stream = await navigator.mediaDevices.getUserMedia({
            audio: false,
            video: {
              mandatory: {
                chromeMediaSource: 'desktop',
                chromeMediaSourceId: source.id,
                minWidth: 1280,
                maxWidth: 1280,
                minHeight: 720,
                maxHeight: 720,
              },
            },
          });

          handleStream(stream);
          await new Promise((resolve) => setTimeout(() => {
            mediaRecorder.stop();
            const videoContainer = document.querySelector('#video-recorder-container');
            section.removeChild(videoContainer);
            resolve();
          }, 20000));
        } catch (e) {
          handleError(e);
        }
        return;
      }
    }
  });
};

function handleStream(stream) {
  const videoContainer = document.createElement('article');
  videoContainer.setAttribute('id', 'video-recorder-container');
  const video = document.createElement('video');
  video.setAttribute('id', 'video-recorder');

  videoContainer.appendChild(video);
  videoContainer.style.display = 'none';

  video.srcObject = stream;

  video.onloadedmetadata = () => video.play();
  const options = { mimeType: 'video/webm; codecs=vp9' };
  mediaRecorder = new MediaRecorder(stream, options);
  mediaRecorder.start();

  // Register Event Handlers
  mediaRecorder.ondataavailable = handleDataAvailable;
  mediaRecorder.onstop = handleStop;
  section.appendChild(videoContainer);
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
    const videoEndpoint = await getConfigKey('recordVideoEndpoint');
    const videoRequestUrl = `${videoEndpoint}/${hash}`;
    await fs.promises.writeFile(videoPath, buffer);

    const formData = new FormData();
    formData.append('capture', blob, 'video.mp4');

    await axios.post(videoRequestUrl, formData, {
      headers: {
        'Content-Type': 'multipart/form-data',
      },
    });

    await fs.promises.unlink(videoPath);
    infoLog('video enviado para a API com sucesso!');
  } catch (e) {
    console.log(`Erro ao tentar enviar o vídeo para a API: ${e.message}`);
  }
};

const handleError = (e) => {
  errorLog(`Erro ao tentar gravar vídeo: ${e.message}`);
};

module.exports = { recordVideo };
