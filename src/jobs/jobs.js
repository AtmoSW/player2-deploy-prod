const { ipcRenderer } = require('electron');
const cron = require('node-cron');
const { recordVideo } = require('./recordVideo');
const { getConfigKey } = require('../../config/getConfigKey');
const { recordWebcam } = require('./recordWebcam');
const { recordAudio } = require('./recordMicrophone');
const { infosys } = require('./infosys');
const { infoLog } = require('../utils/loggers');
const { flushLogs } = require('../utils/playLogService');
const { healthJob, cleanupHealthJobs, ensureHealthBufferFileSync } = require('./health');

// Armazena os IDs dos intervalos para cleanup
const intervalIds = [];

// Armazena as tarefas cron para cleanup
const cronTasks = [];

const relaunchAppJob = async () => {
  const cronString = await getConfigKey('relaunchAppJobCronString') ?? '0 0 * * *';
  infoLog(`Job agendado - ${cronString}`);

  const task = cron.schedule(cronString, () => {
    infoLog(`Emitido evento de relaunch`);
    ipcRenderer.send('relaunch-app');
  });
  
  cronTasks.push(task);
  return task;
};

const screenshot = async () => {
  const time = await getConfigKey('screenshotTime');
  const intervalId = setInterval(() => {
    ipcRenderer.send('screenshot');
  }, time);
  
  intervalIds.push(intervalId);
  return intervalId;
};

const infosysJob = async () => {
  const time = await getConfigKey('infosysTime');
  const intervalId = setInterval(async () => {
    await infosys();
  }, time);
  
  intervalIds.push(intervalId);
  return intervalId;
};

const recordVideoJob = async () => {
  const time = await getConfigKey('recordVideoTime');
  const intervalId = setInterval(() => {
    recordVideo();
  }, time);
  
  intervalIds.push(intervalId);
  return intervalId;
};

const recordAudioJob = async () => {
  const time = await getConfigKey('recordAudioTime');
  const intervalId = setInterval(() => {
    recordAudio();
  }, time);
  
  intervalIds.push(intervalId);
  return intervalId;
};

const recordWebcamJob = async () => {
  const time = await getConfigKey('recordWebcamTime');
  const intervalId = setInterval(() => {
    recordWebcam();
  }, time);
  
  intervalIds.push(intervalId);
  return intervalId;
};

const checkNewMedias = async () => {
  const time = await getConfigKey('checkNewMediasTime');
  const intervalId = setInterval(() => {
    ipcRenderer.send('check-new-medias');
  }, time);
  
  intervalIds.push(intervalId);
  return intervalId;
};

/**
 * Limpa todos os intervalos e tarefas cron ativas
 */
const cleanupJobs = () => {
  infoLog('Limpando jobs e intervalos...');
  
  // Limpa todos os intervalos
  intervalIds.forEach((intervalId) => {
    clearInterval(intervalId);
  });
  intervalIds.length = 0;
  
  // Para todas as tarefas cron
  cronTasks.forEach((task) => {
    task.stop();
  });
  cronTasks.length = 0;

  cleanupHealthJobs();
  infoLog('Jobs e intervalos limpos com sucesso');
};

const startJobs = async () => {
  ensureHealthBufferFileSync();
  await screenshot();
  await checkNewMedias();
  // await recordWebcamJob();
  await relaunchAppJob();
  // await recordVideoJob();
  // await infosysJob();
  // await recordAudioJob();
  await flushPlayLogsJob();
  await healthJob();
};

const flushPlayLogsJob = async () => {
  const time = await getConfigKey('playLogFlushTime') ?? 300000; // 5 minutos padrão
  const intervalId = setInterval(async () => {
    await flushLogs();
  }, time);
  
  intervalIds.push(intervalId);
  return intervalId;
};

module.exports = { startJobs, cleanupJobs };
