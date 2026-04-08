const { mediaInfo } = require('./mediaInfo');
const { createElement, removeElement } = require('./elements');
const { getSkipMedia, setSkipMedia, getSkipMediaError, setSkipMediaError } = require('../../globalState');
const { errorLog } = require('../loggers');
const { verifyDate } = require('../verifyDate');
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

function isTodayActive(schedule) {
  if (!schedule) return true;

  // Se todos os dias estão como 0, não há restrição de dia configurada
  const hasActiveDays = Object.values(schedule).some(v => v === 1);
  if (!hasActiveDays) return true;

  const today = new Date();
  const dayOfWeek = today.getDay();
  const dayMap = {
    0: 'domingo',
    1: 'segunda',
    2: 'terca',
    3: 'quarta',
    4: 'quinta',
    5: 'sexta',
    6: 'sabado'
  };

  const dayName = dayMap[dayOfWeek];
  return schedule[dayName] === 1;
}

const playMedia = async (media) => {
  let wasSkipped = false;
  try {
    const mediaInfoObj = await mediaInfo(media);
    const isDateInRange = verifyDate(media.periodo.horario_inicio, media.periodo.horario_fim);

    if (isDateInRange !== false && isTodayActive(media.periodo.dias)) {
      if (media?.periodo?.single_play) {
        const filePath = `${home}/.playerv2/outros/singlePlayMedias.json`;

        const dataAtual = new Date();
        const dataFormatada = formatarData(dataAtual);

        const targetObject = {
          media_id: media.id,
          data_schedule: dataFormatada + ' ' + media.periodo.horario_inicio.split(' ')[1]
        };

        if (!fs.existsSync(filePath)) {
          const initialContent = [targetObject]

          fs.writeFileSync(filePath, JSON.stringify(initialContent));

          createElement(mediaInfoObj.tag, mediaInfoObj.src, media.id, media?.real_time);
        } else {
          fs.readFile(filePath, 'utf8', (err, data) => {
            if (err) {
              console.error('Erro ao ler o arquivo de mídias single play:', err);
            }

            try {
              const jsonArray = JSON.parse(data);
              const exists = objectExistsInArray(jsonArray, targetObject);

              if (exists) {
                console.log('O objeto existe no arquivo JSON.');
                setSkipMedia(true);
              } else {
                console.log('O objeto não existe no arquivo JSON. Adicionando...');

                createElement(mediaInfoObj.tag, mediaInfoObj.src, media.id, media?.real_time);

                jsonArray.push(targetObject);

                fs.writeFile(filePath, JSON.stringify(jsonArray, null, 2), 'utf8', (writeErr) => {
                  if (writeErr) {
                    console.error('Erro ao escrever no arquivo:', writeErr);
                    return;
                  }
                  console.log('Objeto adicionado e arquivo salvo com sucesso.');
                });
              }
            } catch (parseErr) {
              console.error('Erro ao analisar o arquivo JSON:', parseErr);
            }
          });
        }
      } else if (media?.periodo?.real_time) {
        setSkipMedia(true);
      } else {
        await createElement(mediaInfoObj.tag, mediaInfoObj.src, media.id, media?.real_time);
      }
    } else {
      setSkipMedia(true);
    }

    console.log(`rodando a midia ${media.filename} do ID ${media.id} que tem ${media.duracao} segundos`);
    wasSkipped = await new Promise((resolve) => {
      const timer = setTimeout(() => {
        clearInterval(checkSkip);
        resolve('played');
      }, media.duracao * 1000);

      const checkSkip = setInterval(() => {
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
