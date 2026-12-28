const { getNative } = require('./native');

const disconnect = async config => {
  getNative().disconnect(config.iface);
};

module.exports = disconnect;
