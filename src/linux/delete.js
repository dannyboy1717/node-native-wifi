const { notSaved } = require('../utils/errors');
const { listSaved, filterBySsid, deleteSaved } = require('./saved');

const deleteConnection = async (config, { ssid }) => {
  const matching = await filterBySsid(await listSaved(), ssid);
  if (matching.length === 0) throw notSaved(ssid);
  await deleteSaved(matching);
};

module.exports = deleteConnection;
