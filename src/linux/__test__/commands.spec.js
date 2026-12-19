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
    const error = Object.assign(new Error('spawn nmcli ENOENT'), {
      code: 'ENOENT'
    });
    execute.mockRejectedValue(error);
    await expect(connect({}, { ssid: 'Home' })).rejects.toBe(error);
  });
});

describe('linux disconnect', () => {
  it('builds the command with and without interface', () => {
    expect(disconnect.command({})).toEqual({
      cmd: 'nmcli',
      args: ['device', 'disconnect']
    });
    expect(disconnect.command({ iface: 'wlan0' }).args).toEqual([
      'device',
      'disconnect',
      'wlan0'
    ]);
  });

  it('resolves with nothing', async () => {
    execute.mockResolvedValue('Device wlan0 successfully disconnected.\n');
    await expect(disconnect({})).resolves.toBeUndefined();
  });
});

describe('linux deleteConnection', () => {
  it('builds the command', () => {
    expect(deleteConnection.command({}, { ssid: 'Home' })).toEqual({
      cmd: 'nmcli',
      args: ['connection', 'delete', 'id', 'Home']
    });
  });

  it('resolves with nothing', async () => {
    execute.mockResolvedValue('Connection deleted.\n');
    await expect(
      deleteConnection({}, { ssid: 'Home' })
    ).resolves.toBeUndefined();
  });
});
