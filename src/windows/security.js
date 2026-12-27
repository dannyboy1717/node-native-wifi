// Works out a network's security. For a scan it comes from the information
// elements the access point broadcasts (IEEE 802.11, 9.4.2), because the
// Windows network list only gives one mode per network name.

const RSN_ELEMENT = 48;
const VENDOR_ELEMENT = 221;
const RSN_OUI = '000fac';
const WPA_OUI = '0050f2';
const WPA_VENDOR_TYPE = `${WPA_OUI}01`;

const CIPHERS = {
  1: 'WEP',
  2: 'TKIP',
  4: 'CCMP',
  5: 'WEP',
  8: 'GCMP',
  9: 'GCMP-256',
  10: 'CCMP-256'
};

const RSN_KEY_MANAGEMENT = {
  1: 'WPA2-Enterprise',
  2: 'WPA2',
  3: 'WPA2-Enterprise',
  4: 'WPA2',
  5: 'WPA2-Enterprise',
  6: 'WPA2',
  8: 'WPA3',
  9: 'WPA3',
  11: 'WPA3-Enterprise',
  12: 'WPA3-Enterprise',
  13: 'WPA3-Enterprise',
  18: 'OWE',
  24: 'WPA3',
  25: 'WPA3'
};

const WPA_KEY_MANAGEMENT = { 1: 'WPA-Enterprise', 2: 'WPA' };

// The order security names are listed in, the same as on macOS.
const ORDER = [
  'WPA',
  'WPA2',
  'WPA3',
  'WPA-Enterprise',
  'WPA2-Enterprise',
  'WPA3-Enterprise',
  'OWE',
  'WEP'
];

const splitElements = bytes => {
  const elements = [];
  let offset = 0;
  while (offset + 2 <= bytes.length) {
    const end = offset + 2 + bytes[offset + 1];
    if (end > bytes.length) break;
    elements.push({ id: bytes[offset], data: bytes.subarray(offset + 2, end) });
    offset = end;
  }
  return elements;
};

// Both elements share a layout: version (2 bytes), group cipher (4), then a
// counted list of pairwise ciphers and one of key management methods.
const readSuites = (data, oui, keyManagement) => {
  let offset = 6;
  const readList = names => {
    if (offset + 2 > data.length) return [];
    const count = data.readUInt16LE(offset);
    offset += 2;
    const found = [];
    for (let i = 0; i < count && offset + 4 <= data.length; i++, offset += 4) {
      const name = names[data[offset + 3]];
      if (data.toString('hex', offset, offset + 3) === oui && name) {
        found.push(name);
      }
    }
    return found;
  };
  return { ciphers: readList(CIPHERS), modes: readList(keyManagement) };
};

const unique = values => [...new Set(values)];

const securityFromElements = (hex, privacy) => {
  const modes = [];
  const ciphers = [];
  const add = suites => {
    modes.push(...suites.modes);
    ciphers.push(...suites.ciphers);
  };

  for (const { id, data } of splitElements(Buffer.from(hex, 'hex'))) {
    if (id === RSN_ELEMENT) {
      add(readSuites(data, RSN_OUI, RSN_KEY_MANAGEMENT));
    } else if (
      id === VENDOR_ELEMENT &&
      data.toString('hex', 0, 4) === WPA_VENDOR_TYPE
    ) {
      add(readSuites(data.subarray(4), WPA_OUI, WPA_KEY_MANAGEMENT));
    }
  }

  // Encrypted without saying how is what WEP looks like.
  if (modes.length === 0 && privacy) {
    return { security: 'WEP', security_flags: ['WEP'] };
  }
  return {
    security: ORDER.filter(mode => modes.includes(mode)).join(' ') || 'NONE',
    security_flags: unique(ciphers)
  };
};

// Values of DOT11_AUTH_ALGORITHM and DOT11_CIPHER_ALGORITHM in the Windows SDK.
const AUTH = {
  OPEN: 1,
  SHARED_KEY: 2,
  WPA: 3,
  WPA_PSK: 4,
  RSNA: 6,
  RSNA_PSK: 7,
  WPA3_ENTERPRISE_192: 8,
  WPA3_SAE: 9,
  OWE: 10,
  WPA3_ENTERPRISE: 11
};

const CIPHER = { WEP40: 1, TKIP: 2, WEP104: 5, WEP: 0x101 };

const AUTH_NAMES = {
  [AUTH.SHARED_KEY]: 'WEP',
  [AUTH.WPA]: 'WPA-Enterprise',
  [AUTH.WPA_PSK]: 'WPA',
  [AUTH.RSNA]: 'WPA2-Enterprise',
  [AUTH.RSNA_PSK]: 'WPA2',
  [AUTH.WPA3_ENTERPRISE_192]: 'WPA3-Enterprise',
  [AUTH.WPA3_SAE]: 'WPA3',
  [AUTH.OWE]: 'OWE',
  [AUTH.WPA3_ENTERPRISE]: 'WPA3-Enterprise'
};

const cipherName = cipher =>
  cipher === CIPHER.WEP ? 'WEP' : CIPHERS[cipher] || undefined;

// The security actually in use on a connection.
const securityFromAlgorithms = ({ auth, cipher, secured }) => {
  const name = cipherName(cipher);
  return {
    security:
      auth === AUTH.OPEN
        ? secured
          ? 'WEP'
          : 'NONE'
        : AUTH_NAMES[auth] || 'unknown',
    security_flags: name ? [name] : []
  };
};

module.exports = {
  AUTH,
  CIPHER,
  securityFromElements,
  securityFromAlgorithms
};
