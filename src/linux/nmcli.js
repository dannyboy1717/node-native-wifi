const execute = require('../utils/executer');
const { wifiError } = require('../utils/errors');

// Helpers for nmcli's terse output (--terse): one record per line, fields
// separated by ':', with ':' and '\' inside a value escaped as '\:' and '\\'.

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

const CODES_BY_MESSAGE = [
  [/Secrets were required/, 'WIFI_AUTH_FAILED'],
  [/No network with SSID|Wi-Fi network could not be found/, 'WIFI_NOT_FOUND'],
  [/not authorized|insufficient privileges/i, 'WIFI_ACCESS_DENIED']
];

// nmcli prints its errors as "Error: ...", on stderr and sometimes stdout.
const errorFromOutput = output => {
  if (!output || !output.includes('Error: ')) return null;
  const message = output
    .replace('Error: ', '')
    .replace(/^Hint: .*$/m, '') // how to read the system's log
    .trim();
  const [, code = 'WIFI_FAILED'] =
    CODES_BY_MESSAGE.find(([pattern]) => pattern.test(message)) || [];
  return wifiError(code, message);
};

// nmcli's exit codes
const TIMEOUT = 3;
const NOT_RUNNING = 8;

const explain = error => {
  if (error.code === 'ENOENT') {
    return wifiError(
      'WIFI_NOT_AVAILABLE',
      'nmcli was not found. Install NetworkManager (the network-manager ' +
        'package on Debian and Ubuntu).'
    );
  }
  if (error.code === NOT_RUNNING) {
    return wifiError('WIFI_NOT_AVAILABLE', 'NetworkManager is not running.');
  }
  const explained =
    errorFromOutput(error.stderr) || errorFromOutput(error.stdout) || error;
  if (error.code === TIMEOUT) explained.code = 'WIFI_TIMEOUT';
  return explained;
};

// Runs nmcli and resolves with its stdout, or rejects with what it said.
const run = (args, input) =>
  execute({ cmd: 'nmcli', args, input }).catch(error => {
    throw explain(error);
  });

module.exports = { run, splitTerseLine, parseTerse, errorFromOutput };
