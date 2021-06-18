const fs = require('fs');

exports.readFileAsJson = (filePath) => new Promise((resolve, reject) => {
  fs.readFile(filePath, (error, data) => {
    if (error) {
      return reject(error);
    }

    return resolve(data);
  });
});
