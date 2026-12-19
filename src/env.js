// Environment for child processes: force English output so parsers can rely
// on it. A copy, so the host application's process.env is left untouched.
module.exports = {
  ...process.env,
  LANG: 'en_US.UTF-8',
  LC_ALL: 'en_US.UTF-8',
  LC_MESSAGES: 'en_US.UTF-8'
};
