const electronInstaller = require('electron-winstaller');

const windowsInstaller = electronInstaller.createWindowsInstaller({
  appDirectory: './builds/ds2-win32-ia32',
  outputDirectory: './player-winstaller',
  exe: './DSPlayer2Name.exe',
  title: 'DS Player II',
  name: 'ds2',
  setupIcon: `${__dirname}/img/logo_atmo.ico`,
  setupExe: 'DS2 Player Setup.exe',
  setupMsi: 'DS2 Player Setup.msi',
  description: 'Digital Signage Player 2 Atmo Digital',
  authors: 'Atmo Digital',
});

windowsInstaller.then(
  () => console.log('O instalador da sua aplicação foi criado com sucesso!'),
  (e) => console.log(`Houve um problema: ${e.message}`),
);
