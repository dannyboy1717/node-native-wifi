const path = require('path');
const unlog = require('../../__test__/unlogger');
const { parse, command } = require('../current-connections');

const log = filename => path.resolve(__dirname, '../__logs__/', filename);

describe('parse linux current connections output', () => {
  it('returns the active network of each interface', async () => {
    const output = await unlog(log('current-connections-01.log'));

    expect(parse(output)).toEqual([
      {
        iface: 'wlan0',
        ssid: 'Home: Upstairs',
        bssid: '31:23:03:1A:9F:1D',
        mac: '31:23:03:1A:9F:1D',
        mode: 'Infra',
        channel: 36,
        frequency: 5180,
        signal_level: -62.5,
        quality: 75,
        security: 'WPA2',
        security_flags: { wpa: '(none)', rsn: 'pair_ccmp group_ccmp psk' }
      },
      {
        iface: 'wlan1',
        ssid: 'Lab',
        bssid: '00:21:6A:75:60:22',
        mac: '00:21:6A:75:60:22',
        mode: 'Infra',
        channel: 149,
        frequency: 5745,
        signal_level: -74.5,
        quality: 51,
        security: '(none)',
        security_flags: { wpa: '(none)', rsn: '(none)' }
      }
    ]);
  });

  it('returns nothing when not connected', () => {
    expect(parse('')).toEqual([]);
  });
});

describe('linux current connections command', () => {
  it('asks for the device field', () => {
    expect(command({}).args).toEqual([
      '--terse',
      '--fields',
      'active,ssid,bssid,mode,chan,freq,signal,security,wpa-flags,rsn-flags,device',
      'device',
      'wifi',
      'list'
    ]);
  });

  it('limits the list to the configured interface', () => {
    expect(command({ iface: 'wlan1' }).args.slice(-2)).toEqual([
      'ifname',
      'wlan1'
    ]);
  });
});
