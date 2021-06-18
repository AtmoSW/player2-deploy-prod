const formatTime = (time) => {
  const hour = time.split(':')[0];
  const minutes = time.split(':')[1];
  const seconds = time.split(':')[2];

  const date = new Date();
  date.setHours(hour);
  date.setMinutes(minutes);
  date.setSeconds(seconds);

  return date;
};

module.exports = { formatTime };
