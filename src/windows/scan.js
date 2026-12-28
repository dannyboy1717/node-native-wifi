const { getNative } = require('../utils/native');
const { readEach, requireRadios } = require('./interfaces');
const { withLocationError } = require('./location');
const { toNetwork } = require('./transform');

const scan = config =>
  withLocationError(async () => {
    const native = getNative();
    const interfaces = await requireRadios(config);
    await native.scan(interfaces.map(({ id }) => id));
    const lists = await readEach(interfaces, ({ id }) => native.bssList(id));
    return lists.flat().map(toNetwork);
  });

module.exports = scan;
