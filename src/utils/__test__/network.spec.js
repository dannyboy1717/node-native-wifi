const { createNetwork, createConnection } = require('../network');

const network = {
  ssid: 'Home',
  bssid: 'AA:BB:CC:DD:EE:FF',
  channel: 36,
  frequency: 5180,
  signal: -62.5,
  quality: 75,
  security: ['WPA3', 'WPA2', 'WPA2'],
  mode: 'infrastructure'
};

describe('createNetwork', () => {
  it('has every key, with null for what the system does not say', () => {
    expect(createNetwork(network)).toEqual({
      ssid: 'Home',
      bssid: 'aa:bb:cc:dd:ee:ff',
      mac: 'aa:bb:cc:dd:ee:ff',
      channel: 36,
      frequency: 5180,
      channel_width: null,
      signal_level: -62,
      quality: 75,
      security: 'WPA2 WPA3',
      security_flags: [],
      mode: 'infrastructure'
    });
  });

  it('copes with nothing known', () => {
    expect(
      createNetwork({
        ssid: null,
        bssid: null,
        channel: NaN,
        signal: -120,
        quality: -40,
        security: []
      })
    ).toMatchObject({
      ssid: '',
      bssid: '',
      mac: '',
      channel: null,
      frequency: null,
      quality: 0,
      security: 'unknown',
      mode: 'unknown'
    });
  });
});

describe('createConnection', () => {
  it('adds the interface and transmit rate', () => {
    expect(createConnection('en0', network, 866)).toMatchObject({
      iface: 'en0',
      ssid: 'Home',
      tx_rate: 866
    });
    expect(createConnection('en0', network).tx_rate).toBeNull();
  });
});
