const { getNative } = require('./native');

// Shows the macOS Location dialog if the app has not asked before, and
// resolves with the answer. The app must declare NSLocationUsageDescription in
// its Info.plist and, with the hardened runtime or the App Sandbox, have the
// com.apple.security.personal-information.location entitlement. If either is
// missing, macOS shows nothing and the status stays 'notDetermined'.
const requestLocationPermission = () =>
  Promise.resolve().then(() => getNative().requestLocationPermission());

module.exports = requestLocationPermission;
