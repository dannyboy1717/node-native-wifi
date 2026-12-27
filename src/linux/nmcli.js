const execute = require('../utils/executer');

// Helpers for nmcli's terse output (--terse): one record per line, fields
// separated by ':', with ':' and '\' inside a value escaped as '\:' and '\\'.

const WIFI_FIELDS = [
  'active',
  'ssid',
  'bssid',
  'mode',
  'chan',
  'freq',
  'signal',
  'security',
  'wpa-flags',
  'rsn-flags'
];

const splitTerseLine = line => {
  const fields = [];
  let current = '';
  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (char === '\\' && i + 1 < line.length) {
      current += line[++i];
    } else if (char === ':') {
      fields.push(current);
      current = '';
    } else {
      current += char;
    }
  }
  fields.push(current);
  return fields;
};

// Records as objects keyed by field name. Lines that are not records of the
// requested shape (blank lines, a "$ nmcli ..." header) are skipped.
const parseTerse = (stdout, fieldNames) =>
  stdout
    .split('\n')
    .filter(line => line.trim() !== '')
    .map(splitTerseLine)
    .filter(values => values.length === fieldNames.length)
    .map(values =>
      fieldNames.reduce(
        (record, name, i) => Object.assign(record, { [name]: values[i] }),
        {}
      )
    );

const isBssid = value => /^([0-9A-F]{2}:){5}[0-9A-F]{2}$/i.test(value);

// nmcli prints its errors as "Error: ...", on stderr and sometimes stdout.
const errorFromOutput = output => {
  if (output && output.includes('Error: ')) {
    const error = new Error(output.replace('Error: ', '').trim());
    if (error.message.includes('Secrets were required')) {
      error.code = 'WIFI_AUTH_FAILED';
    }
    return error;
  }
  return null;
};

const notAvailable = message =>
  Object.assign(new Error(message), { code: 'WIFI_NOT_AVAILABLE' });

// nmcli's exit codes
const TIMEOUT = 3;
const NOT_RUNNING = 8;

const explain = error => {
  if (error.code === 'ENOENT') {
    return notAvailable(
      'nmcli was not found. Install NetworkManager (the network-manager ' +
        'package on Debian and Ubuntu).'
    );
  }
  if (error.code === NOT_RUNNING) {
    return notAvailable('NetworkManager is not running.');
  }
  const explained =
    errorFromOutput(error.stderr) || errorFromOutput(error.stdout) || error;
  if (error.code === TIMEOUT) explained.code = 'WIFI_TIMEOUT';
  return explained;
};

// Runs a command and resolves with its stdout, or rejects with what nmcli said.
const run = command =>
  execute(command).catch(error => {
    throw explain(error);
  });

module.exports = {
  run,
  WIFI_FIELDS,
  splitTerseLine,
  parseTerse,
  isBssid,
  errorFromOutput
};
