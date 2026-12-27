const { getNative } = require('../utils/native');

// Resolves with the Wi-Fi interfaces to use: the one named in init(), or all.
// The name is what Windows shows, such as "Wi-Fi"; the interface id and the
// adapter's description work too.
const selectInterfaces = async config => {
  const all = await getNative().interfaces();
  if (!config.iface) return all;

  const wanted = config.iface.toLowerCase();
  const selected = all.filter(({ id, name, description }) =>
    [id, name, description].some(value => value.toLowerCase() === wanted)
  );
  if (selected.length === 0) {
    throw new Error(`No Wi-Fi interface is called "${config.iface}"`);
  }
  return selected;
};

const requireInterfaces = async config => {
  const interfaces = await selectInterfaces(config);
  if (interfaces.length === 0) throw new Error('No Wi-Fi adapter was found');
  return interfaces;
};

module.exports = { selectInterfaces, requireInterfaces };
