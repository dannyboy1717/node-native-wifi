const { getNative } = require('./native');
const { toNetwork, requireNames } = require('./native-transform');

const BUSY_ATTEMPTS = 10;
const BUSY_RETRY_MS = 1000;

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

// macOS refuses to scan while it uses the Wi-Fi hardware itself, such as right
// after the user allows Location or while it joins a network.
const scanWhenFree = async iface => {
  for (let attempt = 1; ; attempt++) {
    try {
      return await getNative().scan(iface);
    } catch (error) {
      if (error.code !== 'EBUSY' || attempt === BUSY_ATTEMPTS) throw error;
    }
    await sleep(BUSY_RETRY_MS);
  }
};

const scan = async config => {
  const networks = await scanWhenFree(config.iface);
  await requireNames(networks, toNetwork);
  return networks.map(toNetwork);
};

module.exports = scan;
