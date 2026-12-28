const { requireWifi } = require('./devices');
const { run, errorFromOutput } = require('./nmcli');
const { listSaved, filterBySsid, deleteSaved } = require('./saved');

// After a refused password NetworkManager waits about 10 seconds before it
// tries that network again, so a second attempt needs more than that.
const waitArgs = ['--wait', '30'];

const ifnameArgs = ({ iface }) => (iface ? ['ifname', iface] : []);

// Some versions report a failure but still exit with 0.
const throwIfFailed = stdout => {
  const error = errorFromOutput(stdout);
  if (error) throw error;
};

const joinSaved = async (config, uuid) =>
  throwIfFailed(
    await run([
      ...waitArgs,
      'connection',
      'up',
      'uuid',
      uuid,
      ...ifnameArgs(config)
    ])
  );

// With --ask nmcli reads the password from its input, where other users of the
// computer cannot see it. It does not ask for open networks.
const joinNew = async (config, { ssid, password }) => {
  const args = [
    ...waitArgs,
    'device',
    'wifi',
    'connect',
    ssid,
    ...ifnameArgs(config)
  ];
  throwIfFailed(
    await (password ? run(['--ask', ...args], `${password}\n`) : run(args))
  );
};

// Resolves with whether a saved connection worked. The password given is only
// worth trying when every saved one was refused: after any other failure, such
// as no address from the router, the saved one may well be right.
const connectSaved = async (config, uuids, password) => {
  let failure = null;
  for (const uuid of uuids) {
    try {
      await joinSaved(config, uuid);
      return true;
    } catch (error) {
      if (error.code === 'WIFI_TIMEOUT') throw error;
      if (!failure || error.code !== 'WIFI_AUTH_FAILED') failure = error;
    }
  }
  if (failure && !(password && failure.code === 'WIFI_AUTH_FAILED')) {
    throw failure;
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

const join = async (config, accessPoint) => {
  const { ssid, password } = accessPoint;
  const savedBefore = await listSaved();

  // Saved connections come first, because connecting with a password makes
  // nmcli overwrite the saved one, even when the new one turns out wrong.
  const saved = await filterBySsid(savedBefore, ssid);
  if (await connectSaved(config, saved, password)) return;

  try {
    await joinNew(config, accessPoint);
  } catch (error) {
    // Why it could not connect matters more than a failed clean-up.
    await removeLeftovers(savedBefore, ssid).catch(() => {});
    throw error;
  }
};

const connect = async (config, accessPoint) => {
  try {
    await join(config, accessPoint);
  } catch (error) {
    if (!['WIFI_AUTH_FAILED', 'WIFI_TIMEOUT'].includes(error.code)) {
      await requireWifi(config);
    }
    throw error;
  }
};

module.exports = connect;
