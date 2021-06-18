const fs = require('fs');

const isTemplateWithWebcam = async (templatePath) => {
  const htmlText = await fs.promises.readFile(templatePath, 'utf-8');
  const templateKeywords = ['getUserMedia({video: true})', 'getUserMedia({ video: true })', 'id="camera"', 'id="webcam"'];
  return templateKeywords.some((keyword) => htmlText.search(keyword) !== -1);
};

const isWebcamEnabled = () => new Promise((resolve) => {
  navigator.getUserMedia({ video: true }, () => resolve(true), () => resolve(false));
});

module.exports = { isTemplateWithWebcam, isWebcamEnabled };
