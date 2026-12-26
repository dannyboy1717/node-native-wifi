const {
  LOCATION_PERMISSION_CODE,
  toSecurityString,
  frequencyFromChannel,
  qualityFromRSSI,
  transformNetwork,
  transformConnection,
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
  security: ['WPA2'],
  ...overrides
});

describe('toSecurityString', () => {
  it.each([
    [[], 'NONE'],
    [['none'], 'NONE'],
    [['WEP'], 'WEP'],
    [['Dynamic-WEP'], 'Dynamic-WEP'],
    [['WPA'], 'WPA'],
    [['WPA2'], 'WPA2'],
    [['WPA', 'WPA2'], 'WPA WPA2'],
    // Combinations CoreWLAN returns for real networks
    [['none', 'OWE-Transition'], 'NONE'],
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
    [['WPA/WPA2-Enterprise'], 'WPA2-Enterprise'],
    [['WPA3-Enterprise', 'WPA2-Enterprise'], 'WPA3-Enterprise']
  ])('%j -> %s', (input, expected) => {
    expect(toSecurityString(input)).toBe(expected);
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

describe('qualityFromRSSI', () => {
  it('stays between 0 and 100', () => {
    expect(qualityFromRSSI(-30)).toBe(100);
    expect(qualityFromRSSI(-75)).toBe(50);
    expect(qualityFromRSSI(-120)).toBe(0);
  });
});

describe('transformNetwork', () => {
  it('maps a CoreWLAN network to the documented shape', () => {
    expect(transformNetwork(nativeNetwork())).toEqual({
      mac: 'aa:bb:cc:dd:ee:ff',
      bssid: 'aa:bb:cc:dd:ee:ff',
      ssid: 'Home',
      channel: 36,
      frequency: 5180,
      channel_width: 80,
      signal_level: -60,
      quality: 80,
      security: 'WPA2',
      security_flags: []
    });
  });

  it('turns null fields into empty values', () => {
    const net = transformNetwork(
      nativeNetwork({
        ssid: null,
        bssid: null,
        channelNumber: null,
        channelWidth: null
      })
    );
    expect(net.ssid).toBe('');
    expect(net.bssid).toBe('');
    expect(net.mac).toBe('');
    expect(net.channel).toBe(0);
    expect(net.frequency).toBeUndefined();
    expect(net.channel_width).toBeUndefined();
  });
});

describe('transformConnection', () => {
  it('adds interface, mode and transmit rate', () => {
    const conn = transformConnection(
      nativeNetwork({ iface: 'en0', mode: 'station', transmitRate: 1200 })
    );
    expect(conn).toMatchObject({
      iface: 'en0',
      ssid: 'Home',
      mode: 'station',
      tx_rate: 1200,
      frequency: 5180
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
    const networks = [transformNetwork(nativeNetwork({ ssid: null }))];
    const authorization = { status: 'denied', servicesEnabled: true };
    const error = locationPermissionError(networks, authorization);

    expect(error.code).toBe(LOCATION_PERMISSION_CODE);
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
