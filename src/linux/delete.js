const { listSaved, filterBySsid, deleteSaved } = require('./saved');

const deleteConnection = async (config, accessPoint) => {
  const matching = await filterBySsid(await listSaved(), accessPoint.ssid);
  if (matching.length === 0) {
    throw new Error(`"${accessPoint.ssid}" is not a saved network`);
  }
  await deleteSaved(matching);
};

module.exports = deleteConnection;
