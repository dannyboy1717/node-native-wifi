// Every function takes the config from init() first and returns a promise.
module.exports = {
  scan: require('./scan'),
  connect: require('./connect'),
  disconnect: require('./disconnect'),
  deleteConnection: require('./delete'),
  getCurrentConnections: require('./current-connections'),
  // Linux has no such permission. Present so apps can call it on any platform.
  requestLocationPermission: () => Promise.resolve({ status: 'notRequired' })
};
