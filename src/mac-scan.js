const promiser = require('./utils/promiser');
const { getNative, locationAuthorization } = require('./macOS/native');
const {
  transformNetwork,
  isRedacted,
  locationPermissionError
} = require('./macOS/native-transform');

const scanWifi = config =>
  Promise.resolve()
    .then(() => getNative().scan(config.iface || null))
    .then(networks => {
      const result = networks.map(transformNetwork);
      if (isRedacted(networks)) {
        throw locationPermissionError(result, locationAuthorization());
      }
      return result;
    });

module.exports = promiser(scanWifi);
