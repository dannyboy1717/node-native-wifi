const { getNative } = require('./native');

// Shows the macOS Location dialog if the app has not asked before, and
// resolves with the answer. The app must declare NSLocationUsageDescription,
// otherwise macOS shows nothing and the status stays 'notDetermined'.
const requestLocationPermission = () =>
  Promise.resolve().then(() => getNative().requestLocationPermission());

module.exports = requestLocationPermission;
