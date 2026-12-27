const { getNative } = require('../utils/native');
const { requireInterfaces } = require('./interfaces');
const { withLocationError } = require('./location');
const { buildProfile, pickNetwork, profileName } = require('./profile');
const { ssidToHex } = require('./ssid');

// The first interface that sees the network, with everything it offers under
// that name.
const findNetwork = async (interfaces, ssid) => {
  for (const { id } of interfaces) {
    const networks = (await getNative().networks(id)).filter(
      network => network.ssid === ssid
    );
    if (networks.length > 0) return { id, networks };
  }
  return null;
};

const connect = (config, accessPoint) =>
  withLocationError(async () => {
    const native = getNative();
    const { password } = accessPoint;
    const ssid = ssidToHex(accessPoint.ssid);
    const interfaces = await requireInterfaces(config);

    let found = await findNetwork(interfaces, ssid);
    if (!found) {
      await native.scan(interfaces.map(({ id }) => id));
      found = await findNetwork(interfaces, ssid);
    }
    if (!found) {
      throw new Error(`The network "${accessPoint.ssid}" was not found`);
    }
    const { id, networks } = found;

    const current = await native.currentConnection(id);
    if (current && current.ssid === ssid) return;

    const saved = networks.find(network => network.profile);
    if (saved) {
      try {
        await native.connect(id, {
          ssid,
          profile: saved.profile,
          temporary: false,
          adhoc: saved.adhoc
        });
        return;
      } catch (error) {
        // The saved password may be out of date: try the one given.
        if (error.code !== 'WIFI_AUTH_FAILED' || !password) throw error;
      }
    }

    // Join with a temporary profile and save it only once it works, so a wrong
    // password never replaces a good one or leaves anything behind.
    const network = pickNetwork(networks) || networks[0];
    const profile = buildProfile(network, password);
    await native.connect(id, {
      ssid,
      profile,
      temporary: true,
      adhoc: network.adhoc
    });

    const name = saved ? saved.profile : profileName(ssid);
    await native
      .saveProfile(
        id,
        buildProfile(network, password, { name, autoConnect: true })
      )
      // Connected all the same. A device policy can forbid saving networks.
      .catch(() => {});
  });

module.exports = connect;
