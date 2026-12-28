const { getNative } = require('./native');
const { toConnection, requireNames } = require('./native-transform');

const getCurrentConnections = async config => {
  const connections = await getNative().currentConnections(config.iface);
  await requireNames(connections, toConnection);
  return connections.map(toConnection);
};

module.exports = getCurrentConnections;
