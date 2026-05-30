const promiser = require('./utils/promiser');
const { percentageFromDB } = require('./utils/percentage-db');
const frequencyFromChannel = require('./utils/frequency-from-channel');

let native = null;
let nativeLoadError = null;

try {
  native = require('../native');
} catch (e) {
  nativeLoadError = e;
}

const toSecurityString = securities => {
  const has = s => securities.includes(s);

  if (has('WPA3-Enterprise')) return 'WPA3-Enterprise';
  if (has('WPA2-Enterprise') || has('WPA/WPA2-Enterprise'))
    return 'WPA2-Enterprise';
  if (has('WPA-Enterprise')) return 'WPA-Enterprise';

  if (has('WPA3'))
    return has('WPA2') || has('WPA3-Transition') ? 'WPA2 WPA3' : 'WPA3';
  if (has('WPA3-Transition')) return 'WPA2 WPA3';
  if (has('WPA2')) return has('WPA') || has('WPA/WPA2') ? 'WPA WPA2' : 'WPA2';
  if (has('WPA/WPA2')) return 'WPA WPA2';
  if (has('WPA')) return 'WPA';
  if (has('Dynamic-WEP')) return 'Dynamic-WEP';
  if (has('WEP')) return 'WEP';
  return 'NONE';
};

const transformNetwork = net => {
  const bssid = net.bssid || '';
  const channel = net.channelNumber || 0;
  return {
    mac: bssid,
    bssid,
    ssid: net.ssid || '',
    channel,
    frequency: frequencyFromChannel(channel),
    signal_level: String(net.rssi),
    quality: percentageFromDB(net.rssi),
    security: toSecurityString(net.security || []),
    security_flags: []
  };
};

const scanWifi = config => {
  if (nativeLoadError) {
    return Promise.reject(
      new Error(
        'Native wifi module not available. Run "npm run build:native" to build it.\n' +
          nativeLoadError.message
      )
    );
  }
  return native
    .scan(config.iface || null)
    .then(networks => networks.map(transformNetwork));
};

module.exports = promiser(scanWifi);
