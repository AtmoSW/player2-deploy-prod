const { setSkipMedia, setSkipMediaError } = require('../../globalState');
const { errorLog } = require('../loggers');
const { isTemplateWithWebcam, isWebcamEnabled } = require('../checkWebcam');

const removeElement = (id, realTime = false) => {
  const element = document.querySelector(`#player-${id}`);

  if (element !== null && !realTime) {
    element.remove();
  }
};

const createElement = async (tag, src, id, realTime = false) => {
  try {
    const section = document.querySelector('section');
    const element = document.createElement(tag);
    element.setAttribute('id', `player-${id}`);
    
    if (realTime) {
      element.setAttribute('class', `player-${tag} realTimePub`);
    } else {
      element.setAttribute('class', `player-${tag}`);

      const elementRealTime = document.querySelector('.realTimePub');

      if (elementRealTime !== null) {
        elementRealTime.remove();
      }
    }

    element.src = src;

    if (tag === 'iframe') {
      element.setAttribute('allow', 'compute-pressure; autoplay; fullscreen; encrypted-media');
    }

    if (tag === 'img') {
      element.onerror = () => {
        errorLog(`Imagem falhou ao carregar: ${src}`);
        setSkipMediaError(true);
        setSkipMedia(true);
      };
    }

    // if (tag === 'iframe') {
    //   const srcWithoutQueryString = src.split('?')[0];
    //   const templateWithWebcam = await isTemplateWithWebcam(srcWithoutQueryString);
    //   const webcamEnabled = await isWebcamEnabled();

    //   // Se o template conter webcam e o pc não tiver webcam, pula pra próxima mídia
    //   if (templateWithWebcam && !webcamEnabled) {
    //     throw new Error('Webcam is not enabled');
    //   }
    // }

    if (tag === 'video' || tag === 'audio') {
      element.load();
      await element.play();
    }

    section.appendChild(element);

    return element;
  } catch (e) {
    errorLog(`Erro ao tentar criar o elemento: ${e.message}`);
    setSkipMediaError(true);
    setSkipMedia(true);
    throw new Error(e);
  }
};

module.exports = {
  createElement,
  removeElement,
};
