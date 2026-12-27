// Turns results from the Windows addon (native/src/windows) into the network
// shape documented in the README.

const { dBFromPercentage } = require('../utils/percentage-db');
const { securityFromElements, securityFromAlgorithms } = require('./security');
const { ssidFromHex } = require('./ssid');

// cf https://en.wikipedia.org/wiki/List_of_WLAN_channels
const channelFromFrequency = mhz => {
  if (mhz === 2484) return 14;
  if (mhz >= 2412 && mhz <= 2472) return (mhz - 2407) / 5;
  if (mhz === 5935) return 2;
  if (mhz >= 5955 && mhz <= 7115) return (mhz - 5950) / 5;
  if (mhz >= 5000 && mhz < 5925) return (mhz - 5000) / 5;
  return 0;
};

const modeName = adhoc => (adhoc ? 'Ad hoc' : 'Infrastructure');

const transformNetwork = bss => ({
  mac: bss.bssid, // for retrocompatibility
  bssid: bss.bssid,
  ssid: ssidFromHex(bss.ssid),
  channel: channelFromFrequency(bss.frequency),
  frequency: bss.frequency,
  signal_level: bss.rssi,
  quality: bss.quality,
  ...securityFromElements(bss.informationElements, bss.privacy),
  mode: modeName(bss.adhoc)
});

// The connection itself does not say its frequency, so it comes from the
// matching access point in the last scan, when there is one.
const transformConnection = (iface, connection, bssList) => {
  const bss = bssList.find(({ bssid }) => bssid === connection.bssid);
  return {
    iface: iface.name,
    mac: connection.bssid, // for retrocompatibility
    bssid: connection.bssid,
    ssid: ssidFromHex(connection.ssid),
    channel: bss
      ? channelFromFrequency(bss.frequency)
      : connection.channel || 0,
    frequency: bss ? bss.frequency : undefined,
    signal_level: connection.rssi ?? dBFromPercentage(connection.quality),
    quality: connection.quality,
    ...securityFromAlgorithms(connection),
    mode: modeName(connection.adhoc),
    tx_rate: connection.transmitRate / 1000 // Mbit/s
  };
};

module.exports = {
  channelFromFrequency,
  transformNetwork,
  transformConnection
};
