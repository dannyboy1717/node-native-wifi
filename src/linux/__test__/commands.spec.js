jest.mock('../../utils/executer', () => jest.fn());

const execute = require('../../utils/executer');
const connect = require('../connect');
const disconnect = require('../disconnect');
const deleteConnection = require('../delete');

afterEach(() => execute.mockReset());

describe('linux connect', () => {
  it('builds the command with password and interface', () => {
    expect(
      connect.command({ iface: 'wlan0' }, { ssid: 'Home', password: 'secret' })
    ).toEqual({
      cmd: 'nmcli',
      args: [
        '-w',
        '10',
        'device',
        'wifi',
        'connect',
        'Home',
        'password',
        'secret',
        'ifname',
        'wlan0'
      ]
    });
  });

  it('leaves out the password for open networks', () => {
    expect(connect.command({}, { ssid: 'Cafe' }).args).toEqual([
      '-w',
      '10',
      'device',
      'wifi',
      'connect',
      'Cafe'
    ]);
  });

  it('resolves on success', async () => {
    execute.mockResolvedValue('Device wlan0 successfully activated\n');
    await expect(connect({}, { ssid: 'Home' })).resolves.toBeUndefined();
  });

  it('rejects with the nmcli message from stderr', async () => {
    const error = Object.assign(new Error('Command failed'), {
      stdout: '',
      stderr: 'Error: Connection activation failed: Secrets were required.\n'
    });
    execute.mockRejectedValue(error);

    await expect(connect({}, { ssid: 'Home' })).rejects.toThrow(
      'Connection activation failed: Secrets were required.'
    );
  });

  it('rejects with the nmcli message even when it exits 0', async () => {
    execute.mockResolvedValue("Error: No network with SSID 'foo' found.\n");
    await expect(connect({}, { ssid: 'foo' })).rejects.toThrow(
      "No network with SSID 'foo' found."
    );
  });

  it('passes other failures through', async () => {
    const error = Object.assign(new Error('nmcli failed: stopped by SIGKILL'), {
      stdout: '',
      stderr: ''
    });
    execute.mockRejectedValue(error);
    await expect(connect({}, { ssid: 'Home' })).rejects.toBe(error);
  });
});

const args = () => execute.mock.calls.map(([command]) => command.args);

describe('linux disconnect', () => {
  const STATUS =
    'eth0:ethernet:connected\nwlan0:wifi:connected\n' +
    'wlan1:wifi:disconnected\nwlan2:wifi:connecting (getting IP configuration)\n' +
    'p2p-dev-wlan0:wifi-p2p:connected\nlo:loopback:connected (externally)\n';

  it('disconnects the interface from init', async () => {
    execute.mockResolvedValue('');
    await expect(disconnect({ iface: 'wlan0' })).resolves.toBeUndefined();
    expect(args()).toEqual([['device', 'disconnect', 'wlan0']]);
  });

  it('finds the Wi-Fi devices in use, and leaves wired ones alone', async () => {
    execute.mockResolvedValueOnce(STATUS).mockResolvedValueOnce('');
    await disconnect({});
    expect(args()[1]).toEqual(['device', 'disconnect', 'wlan0', 'wlan2']);
  });

  it('does nothing when no Wi-Fi is connected', async () => {
    execute.mockResolvedValue('eth0:ethernet:connected\n');
    await expect(disconnect({})).resolves.toBeUndefined();
    expect(execute).toHaveBeenCalledTimes(1);
  });
});

describe('linux deleteConnection', () => {
  const LIST = 'u-1:802-11-wireless\nu-2:802-3-ethernet\nu-3:802-11-wireless\n';

  it('finds connections by SSID, whatever they are called', async () => {
    execute
      .mockResolvedValueOnce(LIST)
      .mockResolvedValueOnce('Home: 2\n')
      .mockResolvedValueOnce('Home: 2\n')
      .mockResolvedValueOnce('');
    await expect(
      deleteConnection({}, { ssid: 'Home: 2' })
    ).resolves.toBeUndefined();
    expect(args().pop()).toEqual([
      'connection',
      'delete',
      'uuid',
      'u-1',
      'uuid',
      'u-3'
    ]);
  });

  it('rejects for a network that is not saved', async () => {
    execute.mockResolvedValueOnce(LIST).mockResolvedValue('Other\n');
    await expect(deleteConnection({}, { ssid: 'Home' })).rejects.toThrow(
      '"Home" is not a saved network'
    );
  });
});

describe('linux without NetworkManager', () => {
  const wifi = require('..');
  const calls = [
    ['scan', () => wifi.scan({})],
    ['getCurrentConnections', () => wifi.getCurrentConnections({})],
    ['connect', () => wifi.connect({}, { ssid: 'Home' })],
    ['disconnect', () => wifi.disconnect({})],
    ['deleteConnection', () => wifi.deleteConnection({}, { ssid: 'Home' })]
  ];

  it.each(calls)('%s says nmcli is missing', async (_, call) => {
    execute.mockRejectedValue(
      Object.assign(new Error('nmcli failed: ENOENT'), { code: 'ENOENT' })
    );
    await expect(call()).rejects.toMatchObject({
      code: 'WIFI_NOT_AVAILABLE',
      message: expect.stringContaining('Install NetworkManager')
    });
  });

  it.each(calls)('%s says it is not running', async (_, call) => {
    execute.mockRejectedValue(
      Object.assign(new Error('nmcli failed'), {
        code: 8,
        stdout: '',
        stderr: 'Error: NetworkManager is not running.\n'
      })
    );
    await expect(call()).rejects.toMatchObject({
      code: 'WIFI_NOT_AVAILABLE',
      message: 'NetworkManager is not running.'
    });
  });
});
