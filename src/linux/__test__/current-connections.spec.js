const path = require('path');
const unlog = require('../../__test__/unlogger');
const { parse, command } = require('../current-connections');

const log = filename => path.resolve(__dirname, '../__logs__/', filename);

describe('parse linux current connections output', () => {
  // Recorded in CI from nmcli 1.46 with simulated access points
  it('returns only the active network', async () => {
    const output = await unlog(log('current-connections-01.log'));

    expect(parse(output)).toEqual([
      {
        iface: 'wlan0',
        ssid: 'Sim: Home \\ 5',
        bssid: '02:00:00:00:01:00',
        mac: '02:00:00:00:01:00',
        mode: 'Infra',
        channel: 6,
        frequency: 2437,
        signal_level: -50,
        quality: 100,
        security: 'WPA2',
        security_flags: { wpa: '(none)', rsn: 'pair_ccmp group_ccmp psk' }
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
