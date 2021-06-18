const assignReferenceFiles = (arr) => {
  const referenceFilesArr = [];
  arr.forEach((item) => {
    const placeholderArr = item.split(',');
    const placeholderObj = {
      cdnReference: placeholderArr[0],
      date: placeholderArr[1],
      filename: placeholderArr[2].split('.')[0],
      type: placeholderArr[2].split('.')[1],
      md5Hash: placeholderArr[3],
    };
    referenceFilesArr.push(placeholderObj);
  });
  return referenceFilesArr;
};

module.exports = { assignReferenceFiles };
