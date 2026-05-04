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

const isTodayActive = (schedule) => {
  if (!schedule) return true;

  // Se todos os dias estão como 0, não há restrição de dia configurada
  const hasActiveDays = Object.values(schedule).some(v => v === 1);
  if (!hasActiveDays) return true;

  const today = new Date();
  const dayOfWeek = today.getDay();
  const dayMap = {
    0: 'domingo',
    1: 'segunda',
    2: 'terca',
    3: 'quarta',
    4: 'quinta',
    5: 'sexta',
    6: 'sabado',
  };

  const dayName = dayMap[dayOfWeek];
  return schedule[dayName] === 1;
};

module.exports = { verifyDate, isTodayActive };
