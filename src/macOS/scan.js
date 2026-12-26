const { getNative, locationAuthorization } = require('./native');
const {
  transformNetwork,
  isRedacted,
  locationPermissionError
} = require('./native-transform');

const scan = config =>
  Promise.resolve()
    .then(() => getNative().scan(config.iface || null))
    .then(networks => {
      const result = networks.map(transformNetwork);
      if (isRedacted(networks)) {
        return locationAuthorization().then(authorization => {
          throw locationPermissionError(result, authorization);
        });
      }
      return result;
    });

module.exports = scan;
