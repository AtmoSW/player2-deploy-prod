const cron = require('node-cron');
const { setPrioritaryMedia } = require('../../globalState');

const setMediaCronjob = (media, window) => {
  const { initialPeriod } = media;

  const hours = initialPeriod.split(':')[0];
  const minutes = initialPeriod.split(':')[1];
  const today = new Date().getDay();

  // Seta o cronjob para o período específico da mídia
  const expression = `${minutes} ${hours} * * ${today}`;
  const mediaJob = cron.schedule(expression, () => {
    setPrioritaryMedia(media);
    window.webContents.send('skip-media', true);
    window.webContents.send('set-run-prioritary', true);
    mediaJob.destroy();
  }, {
    timezone: 'America/Sao_Paulo',
    scheduled: true,
  });
};

module.exports = { setMediaCronjob };
