// Loads the native addon once. A load failure is reported when a function
// that needs it is called, not at require time, so an app can still start and
// use the functions that work without it.

const { wifiError } = require('./errors');

let native = null;
let loadError = null;

try {
  native = require('../../native');
} catch (e) {
  loadError = e;
}

const getNative = () => {
  if (loadError) {
    throw wifiError(
      'WIFI_NOT_SUPPORTED',
      `The native Wi-Fi addon could not be loaded on ${process.platform}-${process.arch}.\n` +
        loadError.message
    );
  }
  return native;
};

module.exports = { getNative };
