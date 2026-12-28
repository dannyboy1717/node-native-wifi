const { wifiError } = require('./errors');

const MAX_SSID_BYTES = 32;

const invalid = message => wifiError('WIFI_INVALID_ARGUMENT', message);

const checkSsid = accessPoint => {
  const ssid = accessPoint && accessPoint.ssid;
  if (typeof ssid !== 'string' || ssid === '') {
    throw invalid('The network needs an ssid: { ssid: "name" }');
  }
  if (Buffer.byteLength(ssid) > MAX_SSID_BYTES || ssid.includes('\0')) {
    throw invalid('The ssid must be at most 32 bytes long, without null bytes');
  }
  return ssid;
};

// An empty password is what a form sends for an open network, so it counts as
// none. The error never repeats the password.
const checkPassword = ({ password }) => {
  if (password === undefined || password === null || password === '') {
    return undefined;
  }
  // eslint-disable-next-line no-control-regex
  if (typeof password !== 'string' || /[\u0000-\u001f]/.test(password)) {
    throw invalid('The password must be text without control characters');
  }
  return password;
};

const toSavedNetwork = accessPoint => ({ ssid: checkSsid(accessPoint) });

const toAccessPoint = accessPoint => ({
  ssid: checkSsid(accessPoint),
  password: checkPassword(accessPoint)
});

module.exports = { toAccessPoint, toSavedNetwork };
