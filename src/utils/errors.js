// Every error an app gets has one of these codes, on every system.
const CODES = [
  'WIFI_ACCESS_DENIED', // the user or a policy does not allow it
  'WIFI_AUTH_FAILED', // the password was refused, or is missing
  'WIFI_FAILED', // anything else
  'WIFI_INVALID_ARGUMENT', // the app passed something unusable
  'WIFI_LOCATION_PERMISSION', // names are hidden without Location permission
  'WIFI_NOT_AVAILABLE', // no adapter, or no Wi-Fi service
  'WIFI_NOT_FOUND', // no such network in range
  'WIFI_NOT_SAVED', // no such saved network
  'WIFI_NOT_SUPPORTED', // this system or this kind of network is not
  'WIFI_OFF', // Wi-Fi is switched off
  'WIFI_TIMEOUT' // the network did not answer in time
];

const wifiError = (code, message, options) =>
  Object.assign(new Error(message, options), { code });

const isWifiError = error => Boolean(error) && CODES.includes(error.code);

const toWifiError = error =>
  isWifiError(error)
    ? error
    : wifiError('WIFI_FAILED', (error && error.message) || String(error), {
        cause: error
      });

const notSaved = ssid =>
  wifiError('WIFI_NOT_SAVED', `"${ssid}" is not a saved network`);

const wifiOff = () => wifiError('WIFI_OFF', 'Wi-Fi is switched off');

module.exports = {
  CODES,
  wifiError,
  isWifiError,
  toWifiError,
  notSaved,
  wifiOff
};
