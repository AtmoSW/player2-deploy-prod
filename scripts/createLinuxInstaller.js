const fs = require('fs').promises;
const { fileExists } = require('../src/utils/checkIfFileExists');

const createLinuxInstaller = async () => {
  const distInstaller = `${__dirname}/../dist/installer`;
  const distInstallerExists = await fileExists(distInstaller);

  if (!distInstallerExists) await fs.mkdir(distInstaller);

  await fs.copyFile(
    `${__dirname}/createLinuxShortcut.js`,
    `${distInstaller}/createLinuxShortcut.js`,
  );
  await fs.copyFile(
    `${__dirname}/../src/utils/checkIfFileExists.js`,
    `${distInstaller}/checkIfFileExists.js`,
  );
  await fs.copyFile(`${__dirname}/linuxInstaller.js`, `${distInstaller}/linuxInstaller.js`);
  await fs.copyFile(
    `${__dirname}/../src/img/logo_atmo_256_transparente.png`,
    `${distInstaller}/logo_atmo_256_transparente.png`,
  );

  await fs.chmod(`${__dirname}/installer.sh`, 400);
  await fs.chmod(`${__dirname}/uninstall.sh`, 400);
  await fs.copyFile(`${__dirname}/installer.sh`, `${distInstaller}/installer.sh`);
  await fs.copyFile(`${__dirname}/uninstall.sh`, `${distInstaller}/uninstall.sh`);
  console.log('Instalador criado com sucesso!');
  console.log();
  console.log('Para instalar o player basta executar o arquivo installer.sh');
};

createLinuxInstaller();
