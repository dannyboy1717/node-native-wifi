const path = require('path');
const unlog = require('../../__test__/unlogger');
const { createNetwork } = require('../../utils/network');
const { parse, command } = require('../access-points');

const read = async filename =>
  parse(await unlog(path.resolve(__dirname, '../__logs__/', filename)));

const describeAll = accessPoints =>
  accessPoints.map(({ network }) => createNetwork(network));

describe('linux access points', () => {
  it('reads a recorded list', async () => {
    const networks = describeAll(await read('access-points-01.log'));

    expect(networks).toHaveLength(14);
    expect(networks[0]).toEqual({
      ssid: 'Linksys01777',
      bssid: '31:23:03:1a:9f:1c',
      mac: '31:23:03:1a:9f:1c',
      channel: 11,
      frequency: 2462,
      channel_width: null,
      signal_level: -50,
      quality: 100,
      security: 'WPA2',
      security_flags: ['CCMP'],
      mode: 'infrastructure'
    });
    expect(networks[1]).toMatchObject({
      ssid: 'Linksys01777-invité',
      security: 'none',
      security_flags: []
    });
    expect(networks[2]).toMatchObject({
      ssid: 'EBOX_6070',
      security: 'WPA WPA2',
      security_flags: ['TKIP', 'CCMP']
    });
    expect(networks[3]).toMatchObject({ channel: 36, frequency: 5180 });
  });

  // Recorded in CI from nmcli 1.46 with simulated access points
  it('reads unusual names, and which one is in use', async () => {
    const accessPoints = await read('access-points-02.log');

    expect(
      accessPoints.map(({ isActive, device, network }) => [
        isActive,
        device,
        network.ssid,
        createNetwork(network).security
      ])
    ).toEqual([
      [false, 'wlan0', 'Sim Café', 'none'],
      [false, 'wlan0', '', 'WPA2'],
      [true, 'wlan0', 'Sim: Home \\ 5', 'WPA2'],
      [false, 'wlan0', 'Sim WPA3', 'WPA3'],
      [false, 'wlan0', 'Sim 5GHz', 'WPA WPA2']
    ]);
  });

  it.each([
    ['', '(none)', '(none)', 'none', []],
    ['(none)', '(none)', '(none)', 'none', []],
    ['WEP', '(none)', '(none)', 'WEP', ['WEP']],
    [
      'WPA2 802.1X',
      '(none)',
      'pair_ccmp group_ccmp 802.1X',
      'WPA2-Enterprise',
      ['CCMP']
    ],
    [
      'WPA2 WPA3',
      '(none)',
      'pair_ccmp group_ccmp psk sae',
      'WPA2 WPA3',
      ['CCMP']
    ],
    ['OWE', '(none)', 'pair_ccmp group_ccmp owe', 'OWE', ['CCMP']],
    ['OWE-TM', '(none)', 'owe_transition_mode', 'none', []],
    ['WPA9', '(none)', 'pair_ccmp something_new', 'unknown', ['CCMP']]
  ])('reads the security "%s"', (summary, wpa, rsn, security, ciphers) => {
    const line = `no:Cafe:AA\\:BB\\:CC\\:DD\\:EE\\:03:Infra:1:2412 MHz:40:${summary}:${wpa}:${rsn}:wlan0`;
    expect(describeAll(parse(line))).toEqual([
      expect.objectContaining({ security, security_flags: ciphers })
    ]);
  });

  it('skips records without a BSSID', () => {
    expect(parse('')).toEqual([]);
    expect(parse('no:Cafe:N/A:Infra:1:2412 MHz:40::a:b:wlan0')).toEqual([]);
  });

  it('builds the command', () => {
    const fields =
      'active,ssid,bssid,mode,chan,freq,signal,security,wpa-flags,rsn-flags,device';
    const start = ['--terse', '--fields', fields, 'device', 'wifi', 'list'];

    expect(command({ iface: null }, { rescan: true })).toEqual([
      ...start,
      '--rescan',
      'yes'
    ]);
    expect(command({ iface: 'wlan1' }, { rescan: false })).toEqual([
      ...start,
      'ifname',
      'wlan1',
      '--rescan',
      'no'
    ]);
  });
});
