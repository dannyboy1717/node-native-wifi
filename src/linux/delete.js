const { run, parseTerse } = require('./nmcli');

const FIELDS = ['uuid', 'type'];
const WIFI_TYPE = '802-11-wireless';

const listCommand = () => ({
  cmd: 'nmcli',
  args: ['--terse', '--fields', FIELDS.join(','), 'connection', 'show']
});

const ssidCommand = uuid => ({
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

const deleteCommand = uuids => ({
  cmd: 'nmcli',
  args: ['connection', 'delete', ...uuids.flatMap(uuid => ['uuid', uuid])]
});

// A saved connection has a name of its own, which only starts out as the SSID:
// the user can rename it, and a second one becomes "Home 1". So look inside.
const deleteConnection = async (config, accessPoint) => {
  const saved = parseTerse(await run(listCommand()), FIELDS).filter(
    ({ type }) => type === WIFI_TYPE
  );
  const matching = [];
  for (const { uuid } of saved) {
    const ssid = (await run(ssidCommand(uuid))).replace(/\n$/, '');
    if (ssid === accessPoint.ssid) matching.push(uuid);
  }
  if (matching.length === 0) {
    throw new Error(`"${accessPoint.ssid}" is not a saved network`);
  }
  await run(deleteCommand(matching));
};

module.exports = deleteConnection;
