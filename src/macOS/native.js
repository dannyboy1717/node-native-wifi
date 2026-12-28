const { getNative } = require('../utils/native');

// Location status is only extra detail for an error message: never let
// reading it turn into a failure of its own.
const locationAuthorization = async () => {
  try {
    return await getNative().locationAuthorization();
  } catch {
    return undefined;
  }
};

// Also true when it cannot be read, so that connecting is still tried.
const isPoweredOn = iface => {
  try {
    return getNative().isPoweredOn(iface) !== false;
  } catch {
    return true;
  }
};

module.exports = { getNative, isPoweredOn, locationAuthorization };
