/* eslint-disable no-useless-escape */
/* eslint-disable import/no-unresolved */
const os = require('os');

const home = os.homedir();
const fs = require('fs').promises;
const { createLinuxShortcut } = require('./createLinuxShortcut');
const { fileExists } = require('./checkIfFileExists');

const linuxInstaller = async () => {
  try {
    if (os.platform() === 'linux') {
      const linuxPath = `${home}/.local/share/applications/DSPlayer2.desktop`;
      const autostartPath = `${home}/.config/autostart/dsplayer2.desktop`;

      await createLinuxShortcut(linuxPath);
      await fs.chmod(linuxPath, '755');

      const desktopDirExists = await fileExists(`${home}/Desktop`);
      const desktopDir = desktopDirExists ? 'Desktop' : 'Área\ de \Trabalho';

      await fs.copyFile(linuxPath, `${home}/${desktopDir}/DSPlayer2.desktop`);
      await fs.chmod(`${home}/${desktopDir}/DSPlayer2.desktop`, '755');

      const autostartExists = await fileExists(autostartPath);
      if (!autostartExists) await createLinuxShortcut(autostartPath);
    }
    console.log('Aplicativo instalado com sucesso!');
  } catch (e) {
    console.log(`Erro ao instalar o aplicativo: ${e}`);
  }
};

linuxInstaller();
