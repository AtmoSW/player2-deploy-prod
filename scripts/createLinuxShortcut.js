const fs = require('fs').promises;

const createLinuxShortcut = async (path) => {
  const fileData = `[Desktop Entry]
  Name=DSPlayer2
  Comment=DSPlayer2
  Exec=${__dirname}/../DSPlayer2.AppImage
  Icon=${__dirname}/logo_atmo_256_transparente.png
  Terminal=false
  Type=Application
  StartupNotify=true`;
  await fs.writeFile(path, fileData);
};

module.exports = { createLinuxShortcut };
