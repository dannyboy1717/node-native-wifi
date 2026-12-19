const { getNative } = require('./native');

const disconnect = config =>
  Promise.resolve().then(() => {
    getNative().disconnect(config.iface || null);
  });

module.exports = disconnect;
