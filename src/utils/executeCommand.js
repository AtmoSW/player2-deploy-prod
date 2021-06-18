/* eslint-disable consistent-return */
const { exec } = require('child_process');

const executeCommand = (command) => {
  exec(command, (error) => {
    if (error) return console.log('Error ao executar comando', error);
  });
};

module.exports = { executeCommand };
