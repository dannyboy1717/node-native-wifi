const promiser = require('./utils/promiser');
const { getNative, locationAuthorization } = require('./macOS/native');
const {
  transformConnection,
  isRedacted,
  locationPermissionError
} = require('./macOS/native-transform');

const currentConnectionsWifi = config =>
  Promise.resolve()
    .then(() => getNative().currentConnections(config.iface || null))
    .then(connections => {
      const result = connections.map(transformConnection);
      if (isRedacted(connections)) {
        throw locationPermissionError(result, locationAuthorization());
      }
      return result;
    });

module.exports = promiser(currentConnectionsWifi);
