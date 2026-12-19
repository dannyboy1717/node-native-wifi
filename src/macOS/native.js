// Loads the CoreWLAN addon once. A load failure is reported when a function
// that needs it is called, not at require time, so the rest of the module
// (connect, delete) keeps working without a native build.

let native = null;
let loadError = null;

try {
  native = require('../../native');
} catch (e) {
  loadError = e;
}

const getNative = () => {
  if (loadError) {
    throw new Error(
      'Native wifi module not available. Run "npm run build:native" to build it.\n' +
        loadError.message
    );
  }
  return native;
};

// Location status is only extra detail for an error message: never let
// reading it turn into a failure of its own.
const locationAuthorization = () => {
  try {
    return getNative().locationAuthorization();
  } catch (e) {
    return undefined;
  }
};

module.exports = { getNative, locationAuthorization };
