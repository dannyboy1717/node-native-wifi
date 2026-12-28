const { getNative } = require('../utils/native');
const { readEach, selectInterfaces } = require('./interfaces');
const { isLocationRefusal, toStatus } = require('./location');

const ANSWER_TIMEOUT_MS = 60000;
const POLL_MS = 500;

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

// What counts is whether Windows lists networks, so try it when there is an
// adapter to try it with. Older Windows versions always allow it.
const readStatus = async config => {
  const native = getNative();
  let refused = false;
  try {
    const lists = await readEach(await selectInterfaces(config), ({ id }) =>
      native.networks(id)
    );
    if (lists.length > 0) return 'authorized';
  } catch (error) {
    // Other failures, such as Wi-Fi being off, say nothing about location.
    refused = isLocationRefusal(error);
  }
  const status = toStatus(await native.wifiAccess());
  return refused && status === 'authorized' ? 'unknown' : status;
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
