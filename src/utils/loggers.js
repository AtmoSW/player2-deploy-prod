const winston = require('winston');
const home = require('os').homedir();

const { format } = winston;
const { combine, timestamp, printf } = format;

const myFormat = printf(({ level, message, timestamp }) => {
  const date = new Date(timestamp);
  const day = date.getDate() < 10 ? `0${date.getDate()}` : date.getDate();
  const month = date.getMonth() < 10 ? `0${Number(date.getMonth() + 1)}` : Number(date.getMonth() + 1);
  const hours = date.getHours() < 10 ? `0${date.getHours()}` : date.getHours();
  const minutes = date.getMinutes() < 10 ? `0${date.getMinutes()}` : date.getMinutes();
  const seconds = date.getSeconds() < 10 ? `0${date.getSeconds()}` : date.getSeconds();
  return `${day}/${Number(month)}/${date.getFullYear()} ${hours}:${minutes}:${seconds} [${level.toUpperCase()}]: ${message}`;
});

const appDir = `${home}/.playerv2`;
const infoLogPath = `${appDir}/info_logs/info.log`;
const executionLogPath = `${appDir}/execution_logs/execution.log`;
const errorLogPath = `${appDir}/errors_logs/errors.log`;
const bootLogPath = `${appDir}/boot_logs/boot.log`;
const memoryLogPath = `${appDir}/memory_logs/memory.log`;

const loggerFactory = (loggerName, loggerPath) => {
  winston.loggers.add(loggerName, {
    format: combine(
      timestamp(),
      myFormat,
    ),
    transports: [
      new winston.transports.Console({ level: loggerName }),
      new winston.transports.File({ filename: loggerPath }),
    ],
  });
};

loggerFactory('info', infoLogPath);
loggerFactory('execution', executionLogPath);
loggerFactory('error', errorLogPath);
loggerFactory('boot', bootLogPath);
loggerFactory('memory', memoryLogPath);

const info = winston.loggers.get('info');
const execution = winston.loggers.get('execution');
const error = winston.loggers.get('error');
const boot = winston.loggers.get('boot');
const memory = winston.loggers.get('memory');

const infoLog = (log) => {
  info.info(log);
};

const executionLog = (log) => {
  execution.info(log);
};

const errorLog = (log) => {
  error.info(log);
};

const bootLog = (log) => {
  boot.info(log);
};

const memoryLog = (log) => {
  memory.info(log);
};

module.exports = {
  infoLog,
  executionLog,
  errorLog,
  bootLog,
  memoryLog,
};
