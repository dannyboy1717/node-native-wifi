const execute = require('../src/utils/executer');
const { command } = require('../src/linux/access-points');

module.exports = name => {
  if (process.platform !== 'linux') {
    console.error(`No ${name} command to capture on ${process.platform}.`);
    process.exitCode = 1;
    return;
  }

  const cmd = 'nmcli';
  const args = command(
    { iface: process.env.WIFI_IFACE || null },
    { rescan: name === 'scan' }
  );
  console.log(`$ ${cmd} ${args.join(' ')}`);
  execute({ cmd, args })
    .then(output => console.log(output))
    .catch(error => console.error(error));
};
