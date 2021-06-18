exports.orderPlaylist = (sequenceObj, noticiaObj) => {
  try {
    const sequenceArr = sequenceObj.itens;
    const noticiaArr = noticiaObj.itens;

    let sequenceIndex = 0;
    let noticiaIndex = 0;
    let finishedSequence = false;
    let finishedNoticia = false;

    const orderedPlaylist = [];

    const mediasLength = sequenceArr.length + noticiaArr.length;

    for (let i = 0; i < mediasLength; i += 1) {
      // // Se não existir mais nenhuma mídia, sai do loop
      if (finishedSequence && finishedNoticia) break;

      // checa se a mídia existe
      let sequenceRange = sequenceIndex + sequenceObj.contents;
      const currentSequence = sequenceArr.slice(sequenceIndex, sequenceRange);
      if (currentSequence.length !== 0) {
        orderedPlaylist.push(currentSequence);
        sequenceIndex += sequenceObj.contents;
      } else {
        finishedSequence = true;
        if (finishedSequence && finishedNoticia) break;
        sequenceIndex = 0;
        sequenceRange = sequenceIndex + sequenceObj.contents;
        orderedPlaylist.push(sequenceArr.slice(sequenceIndex, sequenceRange));
        sequenceIndex += sequenceObj.contents;
      }

      let noticiaRange = noticiaIndex + noticiaObj.contents;
      const currentNoticia = noticiaArr.slice(noticiaIndex, noticiaRange);

      if (currentNoticia.length !== 0) {
        orderedPlaylist.push(currentNoticia);
        noticiaIndex += noticiaObj.contents;
      } else {
        finishedNoticia = true;
        if (finishedSequence && finishedNoticia) break;
        noticiaIndex = 0;
        noticiaRange = noticiaIndex + noticiaObj.contents;
        orderedPlaylist.push(noticiaArr.slice(noticiaIndex, noticiaRange));
        noticiaIndex += noticiaObj.contents;
      }
    }
    return orderedPlaylist.flat();
  } catch (e) {
    console.log(`Erro ao ordenar a playlist: ${e.message}`);
    throw new Error('Erro ao tentar ordenar a playlist!');
  }
};

exports.orderMedias = (mediasObj) => {
  const orderedMedias = [];
  const mediasArr = mediasObj.itens; // [{medias: [], qtd: 1}, {[], qtd: 2}]
  const filteredMedias = mediasArr.filter((arr) => arr.medias.length);

  if (filteredMedias.length === 1) {
    return filteredMedias[0].medias.flat();
  }

  const indexState = initialState(filteredMedias);
  const mediasLength = getBiggestSubArray(filteredMedias);
  for (let index = 0; index < mediasLength; index += 1) {
    filteredMedias.forEach((mediasObj, index) => {
      const mediaIndex = indexState[index];
      let mediaRange = mediaIndex + mediasObj.qtd;
      const { medias } = mediasObj;
      let media = medias.slice(mediaIndex, mediaRange);
      if (media.length > 0) {
        orderedMedias.push(media);
      } else {
        indexState[index] = 0;
        mediaRange = indexState[index] + mediasObj.qtd;
        media = medias.slice(indexState[index], mediaRange);
        orderedMedias.push(media);
      }
      indexState[index] += mediasObj.qtd;
    });
  }
  return orderedMedias.flat();
};

// Inicia o estado dos subarrays
const initialState = (arr) => {
  const state = {};
  for (let i = 0; i < arr.length; i += 1) {
    state[i] = 0;
  }
  return state;
};

// Pega o subarray com o maior tamanho
const getBiggestSubArray = (arr) => {
  let biggest = arr[0].medias.length;
  for (const subArr of arr) {
    if (subArr.medias.length > biggest) {
      biggest = subArr.medias.length;
    }
  }
  return biggest;
};
