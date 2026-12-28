jest.mock('../native', () => ({ getNative: jest.fn() }));

const path = require('path');
const unlog = require('../../__test__/unlogger');
const { getNative } = require('../native');
const {
  interfaceName,
  connectCommand,
  deleteCommand,
  parseConnect,
  parseDelete
} = require('../networksetup');

const log = filename => path.resolve(__dirname, '../__logs__/', filename);

describe('interfaceName', () => {
  afterEach(() => getNative.mockReset());

  it('uses the configured interface', () => {
    expect(interfaceName({ iface: 'en2' })).toBe('en2');
    expect(getNative).not.toHaveBeenCalled();
  });

  it('asks CoreWLAN for the default interface', () => {
    getNative.mockReturnValue({ defaultInterfaceName: () => 'en1' });
    expect(interfaceName({ iface: null })).toBe('en1');
  });

  it('falls back to en0 when there is no Wi-Fi interface', () => {
    getNative.mockReturnValue({ defaultInterfaceName: () => null });
    expect(interfaceName({})).toBe('en0');
  });

  it('falls back to en0 without the native module', () => {
    getNative.mockImplementation(() => {
      throw new Error('Native wifi module not available.');
    });
    expect(interfaceName({})).toBe('en0');
  });
});

describe('networksetup commands', () => {
  it('builds the connect command', () => {
    expect(connectCommand('en0', { ssid: 'foo', password: 'bar' })).toEqual({
      cmd: '/usr/sbin/networksetup',
      args: ['-setairportnetwork', 'en0', 'foo', 'bar']
    });
  });

  it('leaves out the password for open networks', () => {
    expect(connectCommand('en0', { ssid: 'foo' }).args).toEqual([
      '-setairportnetwork',
      'en0',
      'foo'
    ]);
  });

  it('builds the delete command', () => {
    expect(deleteCommand('en2', 'foo')).toEqual({
      cmd: '/usr/sbin/networksetup',
      args: ['-removepreferredwirelessnetwork', 'en2', 'foo']
    });
  });
});

describe('parseConnect', () => {
  it('accepts empty output', () => {
    expect(() => parseConnect('')).not.toThrow();
    expect(() => parseConnect(undefined)).not.toThrow();
  });

  it('turns any output into an error', () => {
    expect(() => parseConnect('Could not find network foo.\n')).toThrow(
      'Could not find network foo.'
    );
  });

  it('recognizes a refused password', async () => {
    const output = await unlog(log('connect-wrong-password.log'));
    let error;
    try {
      parseConnect(output);
    } catch (e) {
      error = e;
    }
    expect(error).toMatchObject({ code: 'WIFI_AUTH_FAILED' });
  });

  it.each([
    ['Could not find network foo.', 'WIFI_NOT_FOUND'],
    ['Failed to join network foo.\nError: -3905  tmpErr', 'WIFI_TIMEOUT'],
    // A name that looks like an error number
    ['Failed to join network Error: -3912.\nError: -3900  x', 'WIFI_FAILED']
  ])('explains "%s"', (output, code) => {
    let error;
    try {
      parseConnect(output);
    } catch (e) {
      error = e;
    }
    expect(error).toMatchObject({ code, message: output });
  });

  it('does not repeat a failure that macOS reports twice', () => {
    const output = 'Failed to join network foo.\nError: -3912  Refused.';
    let error;
    try {
      parseConnect(output + output);
    } catch (e) {
      error = e;
    }
    expect(error).toMatchObject({ code: 'WIFI_AUTH_FAILED', message: output });
  });
});

describe('parseDelete', () => {
  it('throws when the network is not saved', async () => {
    const output = await unlog(log('delete-01.log'));
    expect(() => parseDelete(output, 'SSID')).toThrow(
      '"SSID" is not a saved network'
    );
  });

  it('accepts other output', () => {
    expect(() => parseDelete('')).not.toThrow();
  });
});
