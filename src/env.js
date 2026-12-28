// Environment for child processes: force English output so parsers can rely
// on it. A copy, so the host application's process.env is left untouched.

// Always installed: minimal Linux systems have no en_US, older Macs no C.UTF-8.
const LOCALE = process.platform === 'darwin' ? 'en_US.UTF-8' : 'C.UTF-8';

module.exports = {
  ...process.env,
  LANG: LOCALE,
  LC_ALL: LOCALE,
  LC_MESSAGES: LOCALE,
  // Desktops set this too, and translations prefer it over the others.
  LANGUAGE: ''
};
