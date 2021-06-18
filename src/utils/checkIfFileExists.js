const fs = require('fs');

exports.fileExists = (filePath) => new Promise((resolve) => {
  fs.access(filePath, fs.constants.F_OK, (err) => {
    if (err && err.code === 'ENOENT') {
      resolve(false);
    } else {
      resolve(true);
    }
  });
});
