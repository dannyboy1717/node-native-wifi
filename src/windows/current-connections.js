const { getNative } = require('../utils/native');
const { readEach, selectInterfaces } = require('./interfaces');
const { withLocationError } = require('./location');
const { toConnection } = require('./transform');

const readConnection = async iface => {
  const native = getNative();
  const connection = await native.currentConnection(iface.id);
  if (!connection) return [];
  // Only for its frequency, so the connection counts without it too.
  const accessPoints = await native.bssList(iface.id).catch(() => []);
  return [toConnection(iface, connection, accessPoints)];
};

const getCurrentConnections = config =>
  withLocationError(async () => {
    const interfaces = await selectInterfaces(config);
    const connections = await readEach(
      interfaces.filter(({ connected }) => connected),
      readConnection
    );
    return connections.flat();
  });

module.exports = getCurrentConnections;
