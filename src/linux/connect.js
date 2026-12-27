const { run, errorFromOutput } = require('./nmcli');

const command = (config, accessPoint) => {
  const args = ['-w', '10', 'device', 'wifi', 'connect', accessPoint.ssid];
  if (accessPoint.password !== undefined && accessPoint.password !== null) {
    args.push('password', accessPoint.password);
  }
  if (config.iface) {
    args.push('ifname', config.iface);
  }
  return { cmd: 'nmcli', args };
};

const connect = (config, accessPoint) =>
  run(command(config, accessPoint)).then(stdout => {
    // Some versions report a failure but still exit with 0.
    const error = errorFromOutput(stdout);
    if (error) throw error;
  });

module.exports = connect;
module.exports.command = command;
