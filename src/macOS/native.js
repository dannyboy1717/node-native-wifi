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
      `The native Wi-Fi addon could not be loaded on ${process.platform}-${process.arch}.\n` +
        loadError.message
    );
  }
  return native;
};

// Location status is only extra detail for an error message: never let
// reading it turn into a failure of its own.
const locationAuthorization = () =>
  Promise.resolve()
    .then(() => getNative().locationAuthorization())
    .catch(() => undefined);

module.exports = { getNative, locationAuthorization };
