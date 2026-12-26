const promiser = require('./utils/promiser');

const FUNCTIONS = [
  'scan',
  'connect',
  'disconnect',
  'deleteConnection',
  'getCurrentConnections',
  'requestLocationPermission'
];

// Required on demand, so a platform's modules only load on that platform.
const PLATFORMS = {
  darwin: () => require('./macOS'),
  linux: () => require('./linux'),
  win32: () => require('./windows')
};

const notAvailable = () => {
  throw new Error('ERROR : not available for this OS');
};

const useInitBefore = () => {
  throw new Error('ERROR : use init before');
};

// Each function accepts an optional trailing callback and returns a promise
// when none is given.
function init(options = {}) {
  const loadPlatform = PLATFORMS[process.platform];
  if (!loadPlatform) {
    throw new Error('ERROR : UNRECOGNIZED OS');
  }
  const platform = loadPlatform();

  const config = {
    debug: Boolean(options.debug),
    iface: options.iface || null
  };

  FUNCTIONS.forEach(name => {
    exports[name] = platform[name]
      ? promiser(platform[name])(config)
      : notAvailable;
  });
}

exports.init = init;
FUNCTIONS.forEach(name => {
  exports[name] = useInitBefore;
});
