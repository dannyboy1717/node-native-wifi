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
        '30',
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
      '30',
      'device',
      'wifi',
      'connect',
      'Cafe'
    ]);
  });

  // Answers by command, since connecting takes several.
  const answer = ({
    connecting,
    usingSaved,
    savedSsid = 'Elsewhere',
    savedAfter = 'u-1:802-11-wireless\n'
  }) => {
    let lists = 0;
    execute.mockImplementation(async ({ args }) => {
      const text = args.join(' ');
      if (text.includes('wifi connect')) return connecting();
      if (text.includes('connection up')) return usingSaved();
      if (text.endsWith('uuid u-1')) return `${savedSsid}\n`;
      if (text.endsWith('connection show')) {
        return lists++ === 0 ? 'u-1:802-11-wireless\n' : savedAfter;
      }
      if (text.endsWith('uuid u-2')) return 'Home\n';
      if (text.endsWith('uuid u-3')) return 'Other\n';
      return '';
    });
  };
  const refused = () => {
    throw Object.assign(new Error('nmcli failed'), {
      code: 4,
      stdout: '',
      stderr: 'Error: Connection activation failed: Secrets were required.\n'
    });
  };
  const deletes = () =>
    execute.mock.calls
      .map(([{ args }]) => args)
      .filter(args => args.includes('delete'));

  it('resolves on success', async () => {
    answer({ connecting: () => 'Device wlan0 successfully activated\n' });
    await expect(connect({}, { ssid: 'Home' })).resolves.toBeUndefined();
    expect(deletes()).toEqual([]);
  });

  it('rejects with the nmcli message from stderr', async () => {
    answer({ connecting: refused });
    await expect(connect({}, { ssid: 'Home' })).rejects.toMatchObject({
      code: 'WIFI_AUTH_FAILED',
      message: 'Connection activation failed: Secrets were required.'
    });
  });

  it('removes only what a failed attempt saved', async () => {
    answer({
      connecting: refused,
      savedAfter:
        'u-1:802-11-wireless\nu-2:802-11-wireless\nu-3:802-11-wireless\n'
    });
    await expect(connect({}, { ssid: 'Home' })).rejects.toThrow('Secrets');
    expect(deletes()).toEqual([['connection', 'delete', 'uuid', 'u-2']]);
  });

  it('rejects with the nmcli message even when it exits 0', async () => {
    answer({ connecting: () => "Error: No network with SSID 'foo' found.\n" });
    await expect(connect({}, { ssid: 'foo' })).rejects.toThrow(
      "No network with SSID 'foo' found."
    );
  });

  describe('to a saved network', () => {
    const attempts = () =>
      execute.mock.calls
        .map(([{ args }]) => args.slice(2).join(' '))
        .filter(text => /^(connection up|device wifi connect)/.test(text));
    const works = () => 'Connection successfully activated\n';

    it('uses it, and leaves its password alone', async () => {
      answer({ usingSaved: works, savedSsid: 'Home' });
      await connect({ iface: 'wlan0' }, { ssid: 'Home', password: 'other' });
      expect(attempts()).toEqual(['connection up uuid u-1 ifname wlan0']);
    });

    it('tries the given password when the saved one is refused', async () => {
      answer({ usingSaved: refused, connecting: works, savedSsid: 'Home' });
      await connect({}, { ssid: 'Home', password: 'new' });
      expect(attempts()).toEqual([
        'connection up uuid u-1',
        'device wifi connect Home password new'
      ]);
    });

    it('rejects when it is refused and no password was given', async () => {
      answer({ usingSaved: refused, savedSsid: 'Home' });
      await expect(connect({}, { ssid: 'Home' })).rejects.toMatchObject({
        code: 'WIFI_AUTH_FAILED'
      });
      expect(deletes()).toEqual([]);
    });

    it('gives up when the network does not answer', async () => {
      answer({
        usingSaved: () => {
          throw Object.assign(new Error('nmcli failed'), {
            code: 3,
            stdout: '',
            stderr: 'Error: Timeout 30 sec expired.\n'
          });
        },
        savedSsid: 'Home'
      });
      await expect(
        connect({}, { ssid: 'Home', password: 'new' })
      ).rejects.toMatchObject({ code: 'WIFI_TIMEOUT' });
      expect(attempts()).toHaveLength(1);
    });
  });

  it('passes other failures through', async () => {
    const error = Object.assign(new Error('nmcli failed: stopped by SIGKILL'), {
      stdout: '',
      stderr: ''
    });
    answer({
      connecting: () => {
        throw error;
      }
    });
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
