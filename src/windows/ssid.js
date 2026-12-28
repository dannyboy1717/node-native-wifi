// The addon passes SSIDs as hex, because they are bytes and not always text.

const ssidToHex = ssid => Buffer.from(ssid, 'utf8').toString('hex');

// Hidden networks broadcast an empty name, or one made of zero bytes.
const ssidFromHex = hex =>
  /^(00)*$/.test(hex) ? '' : Buffer.from(hex, 'hex').toString('utf8');

module.exports = { ssidToHex, ssidFromHex };
