const verifyDate = (initialDateStr, finalDateStr) => {
  if (!finalDateStr) return true;
  const initialDate = formatDate(initialDateStr);
  const finalDate = formatDate(finalDateStr);
  const now = new Date();
  return now > initialDate && finalDate > now;
};

const formatDate = (dateStr) => {
  const date = dateStr.split(' ')[0];
  const day = date.split('/')[0];
  const month = Number(date.split('/')[1]) - 1;
  const year = date.split('/')[2];
  const time = dateStr.split(' ')[1];
  const hour = time.split(':')[0];
  const minutes = time.split(':')[1];
  const seconds = time.split(':')[2];

  const formattedDate = new Date(year, month, day, hour, minutes, seconds);
  return formattedDate;
};

module.exports = { verifyDate };
