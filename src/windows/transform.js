// Turns results from the Windows addon (native/src/windows) into the shape
// every system shares.

const { createNetwork, createConnection } = require('../utils/network');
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
  return null;
};

const modeName = adhoc => (adhoc ? 'ad-hoc' : 'infrastructure');

const toNetwork = bss =>
  createNetwork({
    ssid: ssidFromHex(bss.ssid),
    bssid: bss.bssid,
    channel: channelFromFrequency(bss.frequency),
    frequency: bss.frequency,
    signal: bss.rssi,
    quality: bss.quality,
    mode: modeName(bss.adhoc),
    ...securityFromElements(bss.informationElements, bss.privacy)
  });

// The connection itself does not say its frequency, so it comes from the
// matching access point in the last scan, when there is one.
const toConnection = (iface, connection, bssList) => {
  const bss = bssList.find(({ bssid }) => bssid === connection.bssid);
  return createConnection(
    iface.name,
    {
      ssid: ssidFromHex(connection.ssid),
      bssid: connection.bssid,
      channel: bss ? channelFromFrequency(bss.frequency) : connection.channel,
      frequency: bss && bss.frequency,
      signal: connection.rssi ?? dBFromPercentage(connection.quality),
      quality: connection.quality,
      mode: modeName(connection.adhoc),
      ...securityFromAlgorithms(connection)
    },
    connection.transmitRate / 1000 // Mbit/s
  );
};

module.exports = { channelFromFrequency, toNetwork, toConnection };
