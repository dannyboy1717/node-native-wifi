jest.mock('../macOS/native', () => ({
  getNative: jest.fn(),
  locationAuthorization: jest.fn(() => ({
    status: 'notDetermined',
    servicesEnabled: true
  }))
}));

const { getNative } = require('../macOS/native');
const macScan = require('../mac-scan');
const macCurrentConnections = require('../mac-current-connections');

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

    const networks = await macScan({ iface: 'en1' })();

    expect(scan).toHaveBeenCalledWith('en1');
    expect(networks).toEqual([
      expect.objectContaining({ ssid: 'Home', frequency: 2437 })
    ]);
  });

  it('rejects with WIFI_LOCATION_PERMISSION when names are hidden', async () => {
    withNative({ scan: jest.fn().mockResolvedValue([redacted, redacted]) });

    await expect(macScan({ iface: null })()).rejects.toMatchObject({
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
    await expect(macScan({})()).resolves.toEqual([]);
  });

  it('reports a missing native build through the callback', done => {
    getNative.mockImplementation(() => {
      throw new Error('Native wifi module not available.');
    });
    macScan({})((error, networks) => {
      expect(error.message).toContain('Native wifi module not available');
      expect(networks).toBeUndefined();
      getNative.mockReset();
      done();
    });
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

    const connections = await macCurrentConnections({ iface: null })();

    expect(currentConnections).toHaveBeenCalledWith(null);
    expect(connections).toEqual([
      expect.objectContaining({ iface: 'en0', ssid: 'Home', tx_rate: 866 })
    ]);
  });

  it('resolves an empty list when not connected', async () => {
    withNative({ currentConnections: jest.fn().mockResolvedValue([]) });
    await expect(macCurrentConnections({})()).resolves.toEqual([]);
  });

  it('rejects with WIFI_LOCATION_PERMISSION when names are hidden', async () => {
    withNative({
      currentConnections: jest
        .fn()
        .mockResolvedValue([{ ...redacted, iface: 'en0', mode: 'station' }])
    });
    await expect(macCurrentConnections({})()).rejects.toMatchObject({
      code: 'WIFI_LOCATION_PERMISSION'
    });
  });
});
