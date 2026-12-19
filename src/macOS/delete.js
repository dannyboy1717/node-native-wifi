const execute = require('../utils/executer');
const { interfaceName, deleteCommand, parseDelete } = require('./networksetup');

const deleteConnection = (config, accessPoint) =>
  Promise.resolve()
    .then(() => execute(deleteCommand(interfaceName(config), accessPoint)))
    .then(parseDelete);

module.exports = deleteConnection;
