const { getNative } = require('../utils/native');
const { requireInterfaces } = require('./interfaces');

const disconnect = async config => {
  const interfaces = await requireInterfaces(config);
  await Promise.all(
    interfaces
      .filter(({ connected }) => connected)
      .map(({ id }) => getNative().disconnect(id))
  );
};

module.exports = disconnect;
