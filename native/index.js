// Finds a local build (native/build) first, then the prebuilt binary for this
// platform (native/prebuilds). It never compiles anything.
module.exports = require('node-gyp-build')(__dirname);
