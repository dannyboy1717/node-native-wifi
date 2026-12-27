const { getNative } = require('../utils/native');

// Location status is only extra detail for an error message: never let
// reading it turn into a failure of its own.
const locationAuthorization = () =>
  Promise.resolve()
    .then(() => getNative().locationAuthorization())
    .catch(() => undefined);

module.exports = { getNative, locationAuthorization };
