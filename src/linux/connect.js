const { run, errorFromOutput } = require('./nmcli');
const { listSaved, filterBySsid, deleteSaved } = require('./saved');

// After a refused password NetworkManager waits about 10 seconds before it
// tries that network again, so a second attempt needs more than that.
const TIMEOUT_SECONDS = 30;

const waitArgs = ['-w', String(TIMEOUT_SECONDS)];

const savedCommand = (config, uuid) => ({
  cmd: 'nmcli',
  args: [
    ...waitArgs,
    'connection',
    'up',
    'uuid',
    uuid,
    ...(config.iface ? ['ifname', config.iface] : [])
  ]
});

const command = (config, accessPoint) => {
  const args = [...waitArgs, 'device', 'wifi', 'connect', accessPoint.ssid];
  if (accessPoint.password !== undefined && accessPoint.password !== null) {
    args.push('password', accessPoint.password);
  }
  if (config.iface) {
    args.push('ifname', config.iface);
  }
  return { cmd: 'nmcli', args };
};

const runConnect = async nmcliCommand => {
  // Some versions report a failure but still exit with 0.
  const error = errorFromOutput(await run(nmcliCommand));
  if (error) throw error;
};

// Resolves with whether a saved connection worked. When none did, the password
// given can still help, unless there is none or the network does not answer.
const connectSaved = async (config, uuids, hasPassword) => {
  for (const [index, uuid] of uuids.entries()) {
    try {
      await runConnect(savedCommand(config, uuid));
      return true;
    } catch (error) {
      const isLast = index === uuids.length - 1;
      if (error.code === 'WIFI_TIMEOUT' || (isLast && !hasPassword)) {
        throw error;
      }
    }
  }
  return false;
};

// nmcli saves the network before it tries to join it, and leaves it there when
// that fails: with a wrong password, for example.
const removeLeftovers = async (savedBefore, ssid) => {
  const added = (await listSaved()).filter(uuid => !savedBefore.includes(uuid));
  const leftovers = await filterBySsid(added, ssid);
  if (leftovers.length > 0) await deleteSaved(leftovers);
};

const connect = async (config, accessPoint) => {
  const { ssid, password } = accessPoint;
  const savedBefore = await listSaved();

  // Saved connections come first, because connecting with a password makes
  // nmcli overwrite the saved one, even when the new one turns out wrong.
  const saved = await filterBySsid(savedBefore, ssid);
  if (await connectSaved(config, saved, Boolean(password))) return;

  try {
    await runConnect(command(config, accessPoint));
  } catch (error) {
    // Why it could not connect matters more than a failed clean-up.
    await removeLeftovers(savedBefore, ssid).catch(() => {});
    throw error;
  }
};

module.exports = connect;
module.exports.command = command;
