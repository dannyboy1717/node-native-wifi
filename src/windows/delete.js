const { notSaved } = require('../utils/errors');
const { getNative } = require('../utils/native');
const { requireInterfaces } = require('./interfaces');
const { isProfileFor } = require('./profile');
const { ssidToHex } = require('./ssid');

const deleteConnection = async (config, accessPoint) => {
  const native = getNative();
  const ssid = ssidToHex(accessPoint.ssid);
  let found = false;

  for (const { id } of await requireInterfaces(config)) {
    for (const profile of await native.profiles(id)) {
      if (isProfileFor(profile, ssid)) {
        await native.deleteProfile(id, profile.name);
        found = true;
      }
    }
  }
  if (!found) throw notSaved(accessPoint.ssid);
};

module.exports = deleteConnection;
