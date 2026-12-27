// Saved Wi-Fi connections. Each has a name of its own, which only starts out as
// the SSID: the user can rename it, and a second one becomes "Home 1". So look
// inside for the SSID, and use the uuid to refer to it.

const { run, parseTerse } = require('./nmcli');

const FIELDS = ['uuid', 'type'];
const WIFI_TYPE = '802-11-wireless';

const listSaved = async () => {
  const stdout = await run({
    cmd: 'nmcli',
    args: ['--terse', '--fields', FIELDS.join(','), 'connection', 'show']
  });
  return parseTerse(stdout, FIELDS)
    .filter(({ type }) => type === WIFI_TYPE)
    .map(({ uuid }) => uuid);
};

const readSsid = async uuid => {
  const stdout = await run({
    cmd: 'nmcli',
    args: [
      '--escape',
      'no',
      '--get-values',
      `${WIFI_TYPE}.ssid`,
      'connection',
      'show',
      'uuid',
      uuid
    ]
  });
  return stdout.replace(/\n$/, '');
};

const filterBySsid = async (uuids, ssid) => {
  const matching = [];
  for (const uuid of uuids) {
    if ((await readSsid(uuid)) === ssid) matching.push(uuid);
  }
  return matching;
};

const deleteSaved = uuids =>
  run({
    cmd: 'nmcli',
    args: ['connection', 'delete', ...uuids.flatMap(uuid => ['uuid', uuid])]
  });

module.exports = { listSaved, filterBySsid, deleteSaved };
