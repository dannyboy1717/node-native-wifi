const { wifiError, wifiOff } = require('../utils/errors');
const { getNative } = require('../utils/native');
const { isLocationRefusal } = require('./location');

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
    throw wifiError(
      'WIFI_NOT_AVAILABLE',
      `No Wi-Fi interface is called "${config.iface}"`
    );
  }
  return selected;
};

const requireInterfaces = async config => {
  const interfaces = await selectInterfaces(config);
  if (interfaces.length === 0) {
    throw wifiError('WIFI_NOT_AVAILABLE', 'No Wi-Fi adapter was found');
  }
  return interfaces;
};

// Those that are switched on.
const requireRadios = async config => {
  const interfaces = (await requireInterfaces(config)).filter(
    ({ radioOn }) => radioOn
  );
  if (interfaces.length === 0) throw wifiOff();
  return interfaces;
};

// Reads something from every interface and resolves with what worked, so that
// one unusable adapter does not hide the others. Rejects if none worked, or if
// Windows refused because of location, which applies to all of them.
const readEach = async (interfaces, read) => {
  const outcomes = await Promise.allSettled(interfaces.map(read));
  const errors = outcomes
    .filter(({ status }) => status === 'rejected')
    .map(({ reason }) => reason);
  const refusal = errors.find(isLocationRefusal);
  if (refusal) throw refusal;
  if (errors.length > 0 && errors.length === outcomes.length) throw errors[0];
  return outcomes
    .filter(({ status }) => status === 'fulfilled')
    .map(({ value }) => value);
};

module.exports = {
  selectInterfaces,
  requireInterfaces,
  requireRadios,
  readEach
};
