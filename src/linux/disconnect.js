const { requireDevices } = require('./devices');
const { run } = require('./nmcli');

// nmcli needs to be told what to disconnect, and fails for a device that is not
// connected. Never a wired one: requireDevices only finds Wi-Fi.
const disconnect = async config => {
  const inUse = (await requireDevices(config))
    .filter(({ state }) => /^connect/.test(state))
    .map(({ device }) => device);
  if (inUse.length > 0) await run(['device', 'disconnect', ...inUse]);
};

module.exports = disconnect;
