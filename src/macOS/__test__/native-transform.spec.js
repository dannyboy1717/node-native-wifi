jest.mock('../native', () => ({ locationAuthorization: jest.fn() }));

const { describeSecurity } = require('../../utils/network');
const {
  readSecurity,
  frequencyFromChannel,
  toNetwork,
  toConnection,
  isRedacted,
  locationPermissionError
} = require('../native-transform');

const nativeNetwork = overrides => ({
  ssid: 'Home',
  bssid: 'aa:bb:cc:dd:ee:ff',
  rssi: -60,
  noise: -92,
  channelNumber: 36,
  channelBand: '5GHz',
  channelWidth: 80,
  mode: 'station',
  security: ['WPA2'],
  ...overrides
});

describe('readSecurity', () => {
  it.each([
    [[], 'unknown'],
    [['none'], 'none'],
    [['WEP'], 'WEP'],
    [['Dynamic-WEP'], 'WEP'],
    [['WPA'], 'WPA'],
    [['WPA2'], 'WPA2'],
    [['WPA', 'WPA2'], 'WPA WPA2'],
    // Combinations CoreWLAN returns for real networks
    [['none', 'OWE-Transition'], 'none'],
    [['WPA/WPA2', 'WPA2', 'WPA3-Transition'], 'WPA2'],
    [['WPA', 'WPA/WPA2', 'WPA2', 'WPA3-Transition'], 'WPA WPA2'],
    [['WPA/WPA2', 'WPA2', 'WPA3', 'WPA3-Transition'], 'WPA2 WPA3'],
    [['WPA3', 'WPA3-Transition'], 'WPA3'],
    // A mixed mode on its own
    [['WPA/WPA2'], 'WPA WPA2'],
    [['WPA3-Transition'], 'WPA2 WPA3'],
    [['OWE-Transition'], 'OWE'],
    [['WPA3'], 'WPA3'],
    [['WPA2', 'WPA3'], 'WPA2 WPA3'],
    [['OWE'], 'OWE'],
    [['WPA2-Enterprise'], 'WPA2-Enterprise'],
    [['WPA/WPA2-Enterprise'], 'WPA-Enterprise WPA2-Enterprise'],
    [['WPA3-Enterprise', 'WPA2-Enterprise'], 'WPA2-Enterprise WPA3-Enterprise']
  ])('%j -> %s', (input, expected) => {
    expect(describeSecurity(readSecurity(input))).toBe(expected);
  });
});

describe('frequencyFromChannel', () => {
  it.each([
    [1, '2GHz', 2412],
    [6, '2GHz', 2437],
    [13, '2GHz', 2472],
    [14, '2GHz', 2484],
    [36, '5GHz', 5180],
    [44, '5GHz', 5220],
    [149, '5GHz', 5745],
    [165, '5GHz', 5825],
    [1, '6GHz', 5955],
    [2, '6GHz', 5935],
    [37, '6GHz', 6135],
    [233, '6GHz', 7115],
    [11, 'unknown', 2462],
    [100, 'unknown', 5500]
  ])('channel %i on %s is %i MHz', (channel, band, expected) => {
    expect(frequencyFromChannel(channel, band)).toBe(expected);
  });

  it('is undefined without a channel', () => {
    expect(frequencyFromChannel(0, '5GHz')).toBeUndefined();
  });
});

describe('toNetwork', () => {
  it('maps a CoreWLAN network to the shared shape', () => {
    expect(toNetwork(nativeNetwork())).toEqual({
      ssid: 'Home',
      bssid: 'aa:bb:cc:dd:ee:ff',
      mac: 'aa:bb:cc:dd:ee:ff',
      channel: 36,
      frequency: 5180,
      channel_width: 80,
      signal_level: -60,
      quality: 80,
      security: 'WPA2',
      security_flags: [],
      mode: 'infrastructure'
    });
  });

  it.each([
    [-30, 100],
    [-75, 50],
    [-120, 0]
  ])('gives %i dBm the quality %i', (rssi, quality) => {
    expect(toNetwork(nativeNetwork({ rssi })).quality).toBe(quality);
  });

  it('copes with missing values', () => {
    expect(
      toNetwork(
        nativeNetwork({
          ssid: null,
          bssid: null,
          channelNumber: null,
          channelWidth: null
        })
      )
    ).toMatchObject({
      ssid: '',
      bssid: '',
      channel: null,
      frequency: null,
      channel_width: null
    });
  });
});

describe('toConnection', () => {
  it.each([
    ['station', 'infrastructure'],
    ['ibss', 'ad-hoc'],
    ['hostap', 'access-point'],
    ['none', 'unknown']
  ])('adds the interface and rate, in mode %s', (mode, expected) => {
    expect(
      toConnection(nativeNetwork({ iface: 'en0', mode, transmitRate: 1200 }))
    ).toMatchObject({
      iface: 'en0',
      ssid: 'Home',
      mode: expected,
      tx_rate: 1200
    });
  });
});

describe('isRedacted', () => {
  it('is false for an empty list', () => {
    expect(isRedacted([])).toBe(false);
  });

  it('is true when no network has an SSID or BSSID', () => {
    expect(
      isRedacted([
        nativeNetwork({ ssid: null, bssid: null }),
        nativeNetwork({ ssid: null, bssid: null })
      ])
    ).toBe(true);
  });

  it('is false when a hidden network still has its BSSID', () => {
    expect(
      isRedacted([
        nativeNetwork({ ssid: null, bssid: null }),
        nativeNetwork({ ssid: null })
      ])
    ).toBe(false);
  });
});

describe('locationPermissionError', () => {
  it('carries a code, the redacted results and the location status', () => {
    const networks = [toNetwork(nativeNetwork({ ssid: null }))];
    const authorization = { status: 'denied', servicesEnabled: true };
    const error = locationPermissionError(networks, authorization);

    expect(error.code).toBe('WIFI_LOCATION_PERMISSION');
    expect(error.networks).toBe(networks);
    expect(error.locationAuthorization).toBe(authorization);
    expect(error.message).toContain('status: denied');
  });

  it.each([
    ['notDetermined', true, 'NSLocationUsageDescription'],
    ['denied', true, 'System Settings'],
    ['restricted', true, 'device policy'],
    ['denied', false, 'switched off']
  ])(
    'explains status %s with services enabled %s',
    (status, servicesEnabled, advice) => {
      expect(
        locationPermissionError([], { status, servicesEnabled }).message
      ).toContain(advice);
    }
  );

  it('works without a location status', () => {
    expect(locationPermissionError([], undefined).message).toContain(
      'status: unknown'
    );
  });
});
