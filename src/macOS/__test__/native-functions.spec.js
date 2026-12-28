jest.mock('../native', () => ({
  getNative: jest.fn(),
  isPoweredOn: jest.fn(() => true),
  locationAuthorization: jest.fn(() =>
    Promise.resolve({ status: 'notDetermined', servicesEnabled: true })
  )
}));
jest.mock('../../utils/executer', () => jest.fn());

const execute = require('../../utils/executer');
const { getNative, isPoweredOn } = require('../native');
const macConnect = require('../connect');
const macDeleteConnection = require('../delete');
const macScan = require('../scan');
const macCurrentConnections = require('../current-connections');
const macDisconnect = require('../disconnect');
const macRequestLocationPermission = require('../request-location-permission');

const visible = {
  ssid: 'Home',
  bssid: 'aa:bb:cc:dd:ee:ff',
  rssi: -50,
  noise: -90,
  channelNumber: 6,
  channelBand: '2GHz',
  channelWidth: 20,
  security: ['WPA2']
};
const redacted = { ...visible, ssid: null, bssid: null };

const withNative = native => getNative.mockReturnValue(native);

describe('mac scan', () => {
  it('passes the interface and maps the networks', async () => {
    const scan = jest.fn().mockResolvedValue([visible]);
    withNative({ scan });

    const networks = await macScan({ iface: 'en1' });

    expect(scan).toHaveBeenCalledWith('en1');
    expect(networks).toEqual([
      expect.objectContaining({ ssid: 'Home', frequency: 2437 })
    ]);
  });

  it('rejects with WIFI_LOCATION_PERMISSION when names are hidden', async () => {
    withNative({ scan: jest.fn().mockResolvedValue([redacted, redacted]) });

    await expect(macScan({ iface: null })).rejects.toMatchObject({
      code: 'WIFI_LOCATION_PERMISSION',
      networks: [
        expect.objectContaining({ ssid: '', channel: 6 }),
        expect.objectContaining({ ssid: '', channel: 6 })
      ],
      locationAuthorization: { status: 'notDetermined' }
    });
  });

  describe('while macOS uses the Wi-Fi hardware', () => {
    const busy = Object.assign(new Error('Resource busy'), { code: 'EBUSY' });

    beforeEach(() => jest.useFakeTimers());
    afterEach(() => jest.useRealTimers());

    it('tries again until it is free', async () => {
      const scan = jest
        .fn()
        .mockRejectedValueOnce(busy)
        .mockRejectedValueOnce(busy)
        .mockResolvedValue([visible]);
      withNative({ scan });

      const networks = macScan({ iface: 'en1' });
      await jest.advanceTimersByTimeAsync(2000);

      await expect(networks).resolves.toHaveLength(1);
      expect(scan.mock.calls).toEqual([['en1'], ['en1'], ['en1']]);
    });

    it('gives up after ten seconds', async () => {
      withNative({ scan: jest.fn().mockRejectedValue(busy) });

      const outcome = expect(macScan({})).rejects.toBe(busy);
      await jest.advanceTimersByTimeAsync(10000);

      await outcome;
    });

    it('does not repeat other failures', async () => {
      const scan = jest.fn().mockRejectedValue(new Error('Failed'));
      withNative({ scan });

      await expect(macScan({})).rejects.toThrow('Failed');
      expect(scan).toHaveBeenCalledTimes(1);
    });
  });

  it('resolves an empty list when nothing is in range', async () => {
    withNative({ scan: jest.fn().mockResolvedValue([]) });
    await expect(macScan({})).resolves.toEqual([]);
  });

  it('rejects when the native build is missing', async () => {
    getNative.mockImplementationOnce(() => {
      throw new Error('Native wifi module not available.');
    });
    await expect(macScan({})).rejects.toThrow(
      'Native wifi module not available'
    );
  });
});

describe('mac current connections', () => {
  it('uses null for the default interface and maps connections', async () => {
    const currentConnections = jest
      .fn()
      .mockResolvedValue([
        { ...visible, iface: 'en0', mode: 'station', transmitRate: 866 }
      ]);
    withNative({ currentConnections });

    const connections = await macCurrentConnections({ iface: null });

    expect(currentConnections).toHaveBeenCalledWith(null);
    expect(connections).toEqual([
      expect.objectContaining({ iface: 'en0', ssid: 'Home', tx_rate: 866 })
    ]);
  });

  it('resolves an empty list when not connected', async () => {
    withNative({ currentConnections: jest.fn().mockResolvedValue([]) });
    await expect(macCurrentConnections({})).resolves.toEqual([]);
  });

  it('rejects with WIFI_LOCATION_PERMISSION when names are hidden', async () => {
    withNative({
      currentConnections: jest
        .fn()
        .mockResolvedValue([{ ...redacted, iface: 'en0', mode: 'station' }])
    });
    await expect(macCurrentConnections({})).rejects.toMatchObject({
      code: 'WIFI_LOCATION_PERMISSION'
    });
  });
});

describe('mac disconnect', () => {
  it('disconnects the configured interface', async () => {
    const disconnect = jest.fn();
    withNative({ disconnect });

    await expect(macDisconnect({ iface: 'en1' })).resolves.toBeUndefined();
    expect(disconnect).toHaveBeenCalledWith('en1');
  });

  it('uses null for the default interface', async () => {
    const disconnect = jest.fn();
    withNative({ disconnect });

    await macDisconnect({ iface: null });
    expect(disconnect).toHaveBeenCalledWith(null);
  });

  it('rejects when the interface does not exist', async () => {
    withNative({
      disconnect: jest.fn(() => {
        throw new Error('Wi-Fi interface "nope" not found');
      })
    });
    await expect(macDisconnect({ iface: 'nope' })).rejects.toThrow(
      'Wi-Fi interface "nope" not found'
    );
  });
});

describe('mac connect', () => {
  const accessPoint = { ssid: 'Home', password: 'secret' };

  it('resolves when networksetup says nothing', async () => {
    execute.mockResolvedValue('');
    await expect(
      macConnect({ iface: 'en1' }, accessPoint)
    ).resolves.toBeUndefined();
    expect(isPoweredOn).toHaveBeenCalledWith('en1');
  });

  it('says that Wi-Fi is off', async () => {
    isPoweredOn.mockReturnValueOnce(false);
    execute.mockClear();
    await expect(
      macConnect({ iface: 'en1' }, accessPoint)
    ).rejects.toHaveProperty('code', 'WIFI_OFF');
    expect(execute).not.toHaveBeenCalled();
  });

  it('explains a failed command', async () => {
    const stdout = 'en99 is not a Wi-Fi interface.\n** Error: Error.\n';
    execute.mockRejectedValue(
      Object.assign(new Error('networksetup failed'), { code: 10, stdout })
    );
    const expected = { code: 'WIFI_NOT_AVAILABLE' };
    const config = { iface: 'en99' };
    await expect(macConnect(config, accessPoint)).rejects.toMatchObject(
      expected
    );
    await expect(
      macDeleteConnection(config, { ssid: 'Home' })
    ).rejects.toMatchObject(expected);
  });
});

describe('mac requestLocationPermission', () => {
  it('resolves with the answer', async () => {
    const answer = { status: 'authorized', servicesEnabled: true };
    withNative({
      requestLocationPermission: jest.fn().mockResolvedValue(answer)
    });
    await expect(macRequestLocationPermission({})).resolves.toEqual(answer);
  });

  it('rejects when the native build is missing', async () => {
    getNative.mockImplementationOnce(() => {
      throw new Error('Native wifi module not available.');
    });
    await expect(macRequestLocationPermission({})).rejects.toThrow(
      'Native wifi module not available'
    );
  });
});
