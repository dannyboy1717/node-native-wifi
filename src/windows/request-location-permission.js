const { getNative } = require('../utils/native');
const { selectInterfaces } = require('./interfaces');
const { isLocationRefusal, toStatus } = require('./location');

const ANSWER_TIMEOUT_MS = 60000;
const POLL_MS = 500;

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

// What counts is whether Windows lists networks, so try it when there is an
// adapter to try it with. Older Windows versions always allow it.
const readStatus = async config => {
  const native = getNative();
  const [iface] = await selectInterfaces(config);
  if (!iface) return toStatus(await native.wifiAccess());
  try {
    await native.networks(iface.id);
    return 'authorized';
  } catch (error) {
    if (!isLocationRefusal(error)) throw error;
  }
  const status = toStatus(await native.wifiAccess());
  return status === 'authorized' ? 'unknown' : status;
};

// Shows the Windows location dialog if the app has not asked before, and
// resolves with the answer.
const requestLocationPermission = async config => {
  const native = getNative();
  const deadline = Date.now() + ANSWER_TIMEOUT_MS;
  await native.requestWifiAccess();

  // The request can return while the dialog is still open.
  let status = await readStatus(config);
  while (status === 'notDetermined' && Date.now() < deadline) {
    await sleep(POLL_MS);
    if ((await native.wifiAccess()) !== 'promptRequired') {
      status = await readStatus(config);
    }
  }
  return { status };
};

module.exports = requestLocationPermission;
