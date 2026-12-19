const execute = require('../src/utils/executer');

const FOLDERS = { linux: 'linux' };

module.exports = name => {
  const folder = FOLDERS[process.platform];
  const command = folder && require(`../src/${folder}/${name}`).command;
  if (!command) {
    console.error(`No ${name} command to capture on ${process.platform}.`);
    process.exitCode = 1;
    return;
  }

  const { cmd, args } = command({ iface: process.env.WIFI_IFACE || null });
  console.log(`$ ${cmd} ${args.join(' ')}`);
  execute({ cmd, args })
    .then(output => console.log(output))
    .catch(error => console.error(error));
};
