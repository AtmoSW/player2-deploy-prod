const { pushElementPrioritaryPlaylist } = require('../../globalState');
const { verifyDate } = require('../verifyDate');
const { formatTime } = require('../formatTime');

const prioritaryMedias = async (prioritaryObj) => {
  for (const conteudo of Object.keys(prioritaryObj)) {
    const counteudoObj = prioritaryObj[conteudo];
    for (const media of counteudoObj.itens) {
      const isDateInRange = verifyDate(media.inicio, media.fim);
      if (!isDateInRange) continue;

      const periodObj = handlePeriod(media.periodo);
      media.timePeriod = periodObj.time;
      media.initialPeriod = periodObj.initial;
      if (!media.timePeriod || !media.initialPeriod) {
        return;
      }
      media.origem = '3';
      pushElementPrioritaryPlaylist(media);
    }
  }
};

const handlePeriod = (period) => {
  const today = new Date().getDay();
  let time;
  let initial;
  for (const day of period) {
    if (day.diaP === 'seg' && today === 1) {
      time = timeDiff(day);
      initial = day.iniP;
    } else if (day.diaP === 'ter' && today === 2) {
      time = timeDiff(day);
      initial = day.iniP;
    } else if (day.diaP === 'qua' && today === 3) {
      time = timeDiff(day);
      initial = day.iniP;
    } else if (day.diaP === 'qui' && today === 4) {
      time = timeDiff(day);
      initial = day.iniP;
    } else if (day.diaP === 'sex' && today === 5) {
      time = timeDiff(day);
      initial = day.iniP;
    }
  }
  return { time, initial };
};

const timeDiff = (day) => {
  const initialTime = formatTime(day.iniP);
  const finalTime = formatTime(day.fimP);
  const hours = finalTime.getHours() - initialTime.getHours();
  const minutes = finalTime.getMinutes() - initialTime.getMinutes();
  const seconds = finalTime.getSeconds() - initialTime.getSeconds();

  const time = (hours * 60) * 60 + minutes * 60 + seconds;
  return time;
};

module.exports = { prioritaryMedias };
