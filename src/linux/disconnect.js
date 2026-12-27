const { run, parseTerse } = require('./nmcli');

const FIELDS = ['device', 'type', 'state'];

const listCommand = () => ({
  cmd: 'nmcli',
  args: ['--terse', '--fields', FIELDS.join(','), 'device', 'status']
});

const command = devices => ({
  cmd: 'nmcli',
  args: ['device', 'disconnect', ...devices]
});

// nmcli needs to be told what to disconnect. Without an interface from init(),
// that is every Wi-Fi device in use, but never a wired one.
const connectedDevices = stdout =>
  parseTerse(stdout, FIELDS)
    .filter(({ type, state }) => type === 'wifi' && /^connect/.test(state))
    .map(({ device }) => device);

const disconnect = async config => {
  const devices = config.iface
    ? [config.iface]
    : connectedDevices(await run(listCommand()));
  if (devices.length > 0) await run(command(devices));
};

module.exports = disconnect;
