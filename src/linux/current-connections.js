const { createConnection } = require('../utils/network');
const { listAccessPoints } = require('./access-points');
const { requireDevices } = require('./devices');

const getCurrentConnections = async config => {
  // Without a named interface, having none just means no connections.
  if (config.iface) await requireDevices(config);
  const accessPoints = await listAccessPoints(config, { rescan: false });
  return accessPoints
    .filter(({ isActive }) => isActive)
    .map(({ device, network }) => createConnection(device, network));
};

module.exports = getCurrentConnections;
