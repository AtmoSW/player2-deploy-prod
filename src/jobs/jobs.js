const { ipcRenderer } = require('electron');
const cron = require('node-cron');
const { recordVideo } = require('./recordVideo');
const { getConfigKey } = require('../../config/getConfigKey');
const { recordWebcam } = require('./recordWebcam');
const { recordAudio } = require('./recordMicrophone');
const { infosys } = require('./infosys');
const { infoLog } = require('../utils/loggers');

const relaunchAppJob = async () => {
  const cronString = await getConfigKey('relaunchAppJobCronString') ?? '0 0 * * *';
  infoLog(`Job agendado - ${cronString}`);

  cron.schedule(cronString, () => {
    infoLog(`Emitido evento de relaunch`);
    ipcRenderer.send('relaunch-app');
  });
};

const screenshot = async () => {
  const time = await getConfigKey('screenshotTime');
  setInterval(() => {
    ipcRenderer.send('screenshot');
  }, time);
};

const infosysJob = async () => {
  const time = await getConfigKey('infosysTime');
  setInterval(async () => {
    await infosys();
  }, time);
};

const recordVideoJob = async () => {
  const time = await getConfigKey('recordVideoTime');
  setInterval(() => {
    recordVideo();
  }, time);
};

const recordAudioJob = async () => {
  const time = await getConfigKey('recordAudioTime');
  setInterval(() => {
    recordAudio();
  }, time);
};

const recordWebcamJob = async () => {
  const time = await getConfigKey('recordWebcamTime');
  setInterval(() => {
    recordWebcam();
  }, time);
};

const checkNewMedias = async () => {
  const time = await getConfigKey('checkNewMediasTime');
  setInterval(() => {
    ipcRenderer.send('check-new-medias');
  }, time);
};

const startJobs = async () => {
  await screenshot();
  await checkNewMedias();
  // await recordWebcamJob();
  await relaunchAppJob();
  // await recordVideoJob();
  // await infosysJob();
  // await recordAudioJob();
};

module.exports = { startJobs };
