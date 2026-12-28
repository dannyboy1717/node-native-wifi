const { getNative } = require('./native');
const { toNetwork, requireNames } = require('./native-transform');

const scan = async config => {
  const networks = await getNative().scan(config.iface);
  await requireNames(networks, toNetwork);
  return networks.map(toNetwork);
};

module.exports = scan;
