// Every function takes the config from init() first and returns a promise.
module.exports = {
  scan: require('./scan'),
  connect: require('./connect'),
  disconnect: require('./disconnect'),
  deleteConnection: require('./delete'),
  getCurrentConnections: require('./current-connections'),
  requestLocationPermission: require('./request-location-permission')
};
