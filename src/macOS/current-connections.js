const { getNative, locationAuthorization } = require('./native');
const {
  transformConnection,
  isRedacted,
  locationPermissionError
} = require('./native-transform');

const getCurrentConnections = config =>
  Promise.resolve()
    .then(() => getNative().currentConnections(config.iface || null))
    .then(connections => {
      const result = connections.map(transformConnection);
      if (isRedacted(connections)) {
        return locationAuthorization().then(authorization => {
          throw locationPermissionError(result, authorization);
        });
      }
      return result;
    });

module.exports = getCurrentConnections;
