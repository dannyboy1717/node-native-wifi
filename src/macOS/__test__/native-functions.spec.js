jest.mock('../native', () => ({
  getNative: jest.fn(),
  locationAuthorization: jest.fn(() =>
    Promise.resolve({ status: 'notDetermined', servicesEnabled: true })
  )
}));

const { getNative } = require('../native');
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

    await macDisconnect({});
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
