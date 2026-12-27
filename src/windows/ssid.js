// The addon passes SSIDs as hex, because they are bytes and not always text.

const MAX_BYTES = 32;

const ssidToHex = ssid => {
  const bytes = Buffer.from(String(ssid ?? ''), 'utf8');
  if (bytes.length === 0 || bytes.length > MAX_BYTES) {
    throw new Error('The network name (SSID) must be 1 to 32 bytes long');
  }
  return bytes.toString('hex');
};

// Hidden networks broadcast an empty name, or one made of zero bytes.
const ssidFromHex = hex =>
  /^(00)*$/.test(hex) ? '' : Buffer.from(hex, 'hex').toString('utf8');

module.exports = { ssidToHex, ssidFromHex };
