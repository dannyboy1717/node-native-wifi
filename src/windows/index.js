// The Windows modules keep their original shape, config => (...args, callback),
// and return a promise when no callback is given. Adapt them to the shape the
// other platforms use: (config, ...args) => Promise.
const adapt =
  factory =>
  (config, ...args) =>
    factory(config)(...args);

module.exports = {
  scan: adapt(require('./scan')),
  connect: adapt(require('./connect')),
  disconnect: adapt(require('./disconnect')),
  getCurrentConnections: adapt(require('./current-connections'))
};
