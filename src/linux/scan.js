const { createNetwork } = require('../utils/network');
const { listAccessPoints } = require('./access-points');
const { requireWifi } = require('./devices');

const scan = async config => {
  const accessPoints = await listAccessPoints(config, { rescan: true }).catch(
    async error => {
      await requireWifi(config);
      throw error;
    }
  );
  if (accessPoints.length === 0) await requireWifi(config);
  return accessPoints.map(({ network }) => createNetwork(network));
};

module.exports = scan;
