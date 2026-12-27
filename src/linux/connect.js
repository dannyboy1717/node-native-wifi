const { run, errorFromOutput } = require('./nmcli');
const { listSaved, filterBySsid, deleteSaved } = require('./saved');

// After a refused password NetworkManager waits about 10 seconds before it
// tries that network again, so a second attempt needs more than that.
const TIMEOUT_SECONDS = 30;

const command = (config, accessPoint) => {
  const args = [
    '-w',
    String(TIMEOUT_SECONDS),
    'device',
    'wifi',
    'connect',
    accessPoint.ssid
  ];
  if (accessPoint.password !== undefined && accessPoint.password !== null) {
    args.push('password', accessPoint.password);
  }
  if (config.iface) {
    args.push('ifname', config.iface);
  }
  return { cmd: 'nmcli', args };
};

// nmcli saves the network before it tries to join it, and leaves it there when
// that fails: with a wrong password, for example.
const removeLeftovers = async (savedBefore, ssid) => {
  const added = (await listSaved()).filter(uuid => !savedBefore.includes(uuid));
  const leftovers = await filterBySsid(added, ssid);
  if (leftovers.length > 0) await deleteSaved(leftovers);
};

const connect = async (config, accessPoint) => {
  const savedBefore = await listSaved();
  try {
    const stdout = await run(command(config, accessPoint));
    // Some versions report a failure but still exit with 0.
    const error = errorFromOutput(stdout);
    if (error) throw error;
  } catch (error) {
    // Why it could not connect matters more than a failed clean-up.
    await removeLeftovers(savedBefore, accessPoint.ssid).catch(() => {});
    throw error;
  }
};

module.exports = connect;
module.exports.command = command;
