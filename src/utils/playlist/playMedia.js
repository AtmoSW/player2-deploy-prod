const { mediaInfo } = require('./mediaInfo');
const { createElement, removeElement } = require('./elements');
const { getSkipMedia, setSkipMedia, getSkipMediaError, setSkipMediaError } = require('../../globalState');
const { errorLog } = require('../loggers');
const { verifyDate, isTodayActive } = require('../verifyDate');
const { logPlay } = require('../playLogService');
const home = require('os').homedir();
const fs = require('fs');

function formatarData(data) {
  const dia = String(data.getDate()).padStart(2, '0');
  const mes = String(data.getMonth() + 1).padStart(2, '0');
  const ano = data.getFullYear();
  return `${dia}/${mes}/${ano}`;
}

function objectExistsInArray(array, target) {
  return array.some(item => 
    item.media_id === target.media_id && item.data_schedule === target.data_schedule
  );
}


const playMedia = async (media) => {
  let wasSkipped = false;
  try {
    const mediaInfoObj = await mediaInfo(media);
    const isDateInRange = verifyDate(media.periodo.horario_inicio, media.periodo.horario_fim);

    // Fora do agendamento: pula imediatamente sem passar pelo timer
    if (isDateInRange === false || !isTodayActive(media.periodo.dias)) {
      return 'intentional';
    }

    if (media?.periodo?.single_play) {
      const filePath = `${home}/.playerv2/outros/singlePlayMedias.json`;
      const dataAtual = new Date();
      const dataFormatada = formatarData(dataAtual);
      const targetObject = {
        media_id: media.id,
        data_schedule: dataFormatada + ' ' + media.periodo.horario_inicio.split(' ')[1]
      };

      if (!fs.existsSync(filePath)) {
        fs.writeFileSync(filePath, JSON.stringify([targetObject]));
        await createElement(mediaInfoObj.tag, mediaInfoObj.src, media.id, media?.real_time);
      } else {
        try {
          const jsonArray = JSON.parse(fs.readFileSync(filePath, 'utf8'));
          if (objectExistsInArray(jsonArray, targetObject)) {
            console.log('Mídia single_play já reproduzida hoje, pulando.');
            return 'intentional';
          }
          await createElement(mediaInfoObj.tag, mediaInfoObj.src, media.id, media?.real_time);
          jsonArray.push(targetObject);
          fs.writeFileSync(filePath, JSON.stringify(jsonArray, null, 2));
        } catch (parseErr) {
          console.error('Erro ao processar arquivo single_play:', parseErr);
          return 'intentional';
        }
      }
    } else {
      await createElement(mediaInfoObj.tag, mediaInfoObj.src, media.id, media?.real_time);
    }

    console.log(`rodando a midia ${media.filename} do ID ${media.id} que tem ${media.duracao} segundos`);
    wasSkipped = await new Promise((resolve) => {
      const timer = setTimeout(() => {
        clearInterval(checkSkip);
        resolve('played');
      }, media.duracao * 1000);

      const checkSkip = setInterval(() => {
        // Verifica se o horário fim foi atingido durante a execução
        if (media?.periodo?.horario_fim) {
          const stillActive = verifyDate(media.periodo.horario_inicio, media.periodo.horario_fim);
          if (!stillActive) {
            clearTimeout(timer);
            clearInterval(checkSkip);
            resolve('intentional');
            return;
          }
        }

        const skipMedia = getSkipMedia();
        if (skipMedia) {
          clearTimeout(timer);
          clearInterval(checkSkip);
          console.log('chamando a próxima mídia...');
          setSkipMedia(false);
          const isError = getSkipMediaError();
          setSkipMediaError(false);
          if (isError) {
            // Aguarda antes de passar para a próxima para evitar loop acelerado
            setTimeout(() => resolve('error'), 2000);
          } else {
            resolve('intentional');
          }
        }
      }, 100);
    });
    console.log(`saiu do timeout da midia ${media.id}`);

    // Registra o log de play (proof of play)
    if (wasSkipped === 'played') logPlay(media);

    removeElement(media.id, media?.real_time);
  } catch (e) {
    wasSkipped = 'error';
    setSkipMedia(false);
    setSkipMediaError(false);
    console.error(`Erro ao reproduzir a mídia: ${e}`);
    errorLog(`Erro ao reproduzir mídia: ${e.message}`);
  }
  return wasSkipped;
};

const playPrioritaryMedia = async (media) => {
  const mediaInfoObj = await mediaInfo(media);

  const intervalo = setInterval(async () => {
    console.log(`rodando a midia ${media.filename} que tem ${media.duracao} segundos`);
    createElement(mediaInfoObj.tag, mediaInfoObj.src, media.id, media?.real_time);
    await new Promise((resolve) => setTimeout(resolve, media.duracao * 1000));
    removeElement(media.id);
    // console.log(`saiu do timeout da midia que tem ${media.duracao} segundos`);
  }, media.duracao * 1000);

  await new Promise((resolve) => setTimeout(() => {
    clearInterval(intervalo);
    resolve();
  }, media.timePeriod * 1000));
};

module.exports = { playMedia, playPrioritaryMedia };
