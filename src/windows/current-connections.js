const { getNative } = require('../utils/native');
const { selectInterfaces } = require('./interfaces');
const { withLocationError } = require('./location');
const { transformConnection } = require('./transform');

const readConnection = async iface => {
  const native = getNative();
  const connection = await native.currentConnection(iface.id);
  if (!connection) return [];
  return [
    transformConnection(iface, connection, await native.bssList(iface.id))
  ];
};

const getCurrentConnections = config =>
  withLocationError(async () => {
    const interfaces = await selectInterfaces(config);
    const connections = await Promise.all(
      interfaces.filter(({ connected }) => connected).map(readConnection)
    );
    return connections.flat();
  });

module.exports = getCurrentConnections;
