const { mediaInfo } = require('./mediaInfo');
const { createElement, removeElement } = require('./elements');
const { getSkipMedia, setSkipMedia } = require('../../globalState');
const { errorLog } = require('../loggers');

const playMedia = async (media) => {
  try {
    const mediaInfoObj = await mediaInfo(media);

    createElement(mediaInfoObj.tag, mediaInfoObj.src);

    console.log(`rodando a midia ${media.filename} do ID ${media.id} que tem ${media.duracao} segundos`);
    await new Promise((resolve) => {
      const timer = setTimeout(() => {
        clearInterval(checkSkip);
        resolve();
      }, media.duracao * 1000);

      const checkSkip = setInterval(() => {
        const skipMedia = getSkipMedia();
        if (skipMedia) {
          clearTimeout(timer);
          clearInterval(checkSkip);
          console.log('chamando a próxima mídia...');
          setSkipMedia(false);
          resolve();
        }
      }, 1000);
    });
    console.log(`saiu do timeout da midia que tem ${media.duracao} segundos`);

    removeElement(mediaInfoObj.tag);
  } catch (e) {
    console.error(`Erro ao reproduzir a mídia: ${e}`);
    errorLog(`Erro ao reproduzir mídia: ${e.message}`);
  }
};

const playPrioritaryMedia = async (media) => {
  const mediaInfoObj = await mediaInfo(media);

  const intervalo = setInterval(async () => {
    console.log(`rodando a midia ${media.filename} que tem ${media.duracao} segundos`);
    createElement(mediaInfoObj.tag, mediaInfoObj.src);
    await new Promise((resolve) => setTimeout(resolve, media.duracao * 1000));
    removeElement(mediaInfoObj.tag);
    // console.log(`saiu do timeout da midia que tem ${media.duracao} segundos`);
  }, media.duracao * 1000);

  await new Promise((resolve) => setTimeout(() => {
    clearInterval(intervalo);
    resolve();
  }, media.timePeriod * 1000));
};

module.exports = { playMedia, playPrioritaryMedia };
