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
    return new Error(output.replace('Error: ', '').trim());
  }
  return null;
};

module.exports = {
  WIFI_FIELDS,
  splitTerseLine,
  parseTerse,
  isBssid,
  errorFromOutput
};
