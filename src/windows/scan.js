const { getNative } = require('../utils/native');
const { requireInterfaces } = require('./interfaces');
const { withLocationError } = require('./location');
const { transformNetwork } = require('./transform');

const scan = config =>
  withLocationError(async () => {
    const native = getNative();
    const ids = (await requireInterfaces(config)).map(({ id }) => id);
    await native.scan(ids);
    const lists = await Promise.all(ids.map(id => native.bssList(id)));
    return lists.flat().map(transformNetwork);
  });

module.exports = scan;
