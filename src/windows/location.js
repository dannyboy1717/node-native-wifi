// Since Windows 11 24H2, Windows refuses to list networks to an app until the
// user lets it use their location.

const { getNative } = require('../utils/native');

const LOCATION_PERMISSION_CODE = 'WIFI_LOCATION_PERMISSION';

// Only these calls depend on location. Others can be refused too, such as
// using a profile that belongs to an administrator, for other reasons.
const NEEDS_LOCATION = [
  'WlanScan',
  'WlanGetAvailableNetworkList',
  'WlanGetNetworkBssList',
  'WlanQueryInterface'
];

const isLocationRefusal = error =>
  error.code === 'WIFI_ACCESS_DENIED' &&
  NEEDS_LOCATION.includes(error.operation);

// Same names as on macOS.
const toStatus = access => {
  switch (access) {
    case 'allowed':
      return 'authorized';
    case 'promptRequired':
      return 'notDetermined';
    case 'deniedByUser':
    case 'deniedBySystem':
      return 'denied';
    default:
      return 'unknown';
  }
};

const locationPermissionError = status => {
  const error = new Error(
    'Windows does not let this app see Wi-Fi networks without access to the ' +
      `location (status: ${status}). The user can allow it in Settings > ` +
      'Privacy & security > Location, including "Let desktop apps access ' +
      'your location".'
  );
  error.code = LOCATION_PERMISSION_CODE;
  error.networks = [];
  error.locationAuthorization = { status };
  return error;
};

// Runs work and explains a refusal that is about location.
const withLocationError = async work => {
  try {
    return await work();
  } catch (error) {
    if (!isLocationRefusal(error)) throw error;
    const access = await getNative()
      .wifiAccess()
      .catch(() => 'unknown');
    // Windows just refused, so "allowed" here would only be confusing.
    const status = access === 'allowed' ? 'unknown' : toStatus(access);
    throw locationPermissionError(status);
  }
};

module.exports = {
  LOCATION_PERMISSION_CODE,
  isLocationRefusal,
  toStatus,
  withLocationError
};
