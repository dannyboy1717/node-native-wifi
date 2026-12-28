const { wifiError } = require('../utils/errors');
const { getNative } = require('../utils/native');
const { readEach, requireRadios } = require('./interfaces');
const { withLocationError } = require('./location');
const {
  buildProfile,
  isProfileFor,
  pickNetwork,
  profileName
} = require('./profile');
const { ssidToHex } = require('./ssid');

// The first interface that sees the network, with everything it offers under
// that name.
const findNetwork = async (interfaces, ssid) => {
  const found = await readEach(interfaces, async ({ id }) => ({
    id,
    networks: (await getNative().networks(id)).filter(
      network => network.ssid === ssid
    )
  }));
  return found.find(({ networks }) => networks.length > 0);
};

// Windows overwrites a profile with the same name, and the user can have given
// this name to the profile of another network.
const freeProfileName = async (id, ssid) => {
  const others = (await getNative().profiles(id))
    .filter(profile => !isProfileFor(profile, ssid))
    .map(profile => profile.name);
  const wanted = profileName(ssid);
  let name = wanted;
  for (let i = 2; others.includes(name); i++) name = `${wanted} (${i})`;
  return name;
};

const connect = (config, accessPoint) =>
  withLocationError(async () => {
    const native = getNative();
    const { password } = accessPoint;
    const ssid = ssidToHex(accessPoint.ssid);
    const interfaces = await requireRadios(config);

    let found = await findNetwork(interfaces, ssid);
    if (!found) {
      await native.scan(interfaces.map(({ id }) => id));
      found = await findNetwork(interfaces, ssid);
    }
    if (!found) {
      throw wifiError(
        'WIFI_NOT_FOUND',
        `The network "${accessPoint.ssid}" was not found`
      );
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
    await native.connect(id, {
      ssid,
      profile: buildProfile(network, password),
      temporary: true,
      adhoc: network.adhoc
    });

    try {
      const name = saved ? saved.profile : await freeProfileName(id, ssid);
      await native.saveProfile(
        id,
        buildProfile(network, password, { name, autoConnect: true })
      );
    } catch {
      // Connected all the same. A device policy can forbid saving networks.
    }
  });

module.exports = connect;
