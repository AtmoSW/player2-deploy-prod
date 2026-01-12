const assignReferenceFiles = (arr) => {
  const referenceFilesArr = [];
  const { errorLog } = require('./loggers');
  
  if (!Array.isArray(arr)) {
    errorLog('assignReferenceFiles: arr deve ser um array');
    return referenceFilesArr;
  }
  
  arr.forEach((item, index) => {
    if (!item || typeof item !== 'string') {
      errorLog(`assignReferenceFiles: item ${index} inválido`);
      return;
    }
    
    const placeholderArr = item.split(',');
    
    // Validação: verificar se tem pelo menos 4 elementos (cdnReference, date, filename, md5Hash)
    if (placeholderArr.length < 4 || !placeholderArr[2]) {
      errorLog(`assignReferenceFiles: item ${index} com formato incorreto: ${item}`);
      return;
    }
    
    const filenameParts = placeholderArr[2].split('.');
    if (filenameParts.length < 2) {
      errorLog(`assignReferenceFiles: filename ${placeholderArr[2]} sem extensão`);
      return;
    }
    
    const placeholderObj = {
      cdnReference: placeholderArr[0],
      date: placeholderArr[1],
      filename: filenameParts[0],
      type: filenameParts[1],
      md5Hash: placeholderArr[3],
    };
    referenceFilesArr.push(placeholderObj);
  });
  return referenceFilesArr;
};

module.exports = { assignReferenceFiles };
