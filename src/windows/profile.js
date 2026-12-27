// Builds and reads Windows WLAN profiles.
// cf https://learn.microsoft.com/windows/win32/nativewifi/wlan-profileschema-schema

const { AUTH, CIPHER } = require('./security');
const { ssidFromHex } = require('./ssid');

const ESCAPES = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&apos;'
};

const escapeXml = text => text.replace(/[&<>"']/g, char => ESCAPES[char]);

const unescapeXml = text =>
  text.replace(/&(amp|lt|gt|quot|apos);/g, entity =>
    Object.keys(ESCAPES).find(char => ESCAPES[char] === entity)
  );

const failure = (code, message) => Object.assign(new Error(message), { code });

const pskCipher = cipher => (cipher === CIPHER.TKIP ? 'TKIP' : 'AES');

// How to join a network, from what Windows reports about it. The order is the
// order of preference when one name offers several.
const METHODS = [
  { auth: AUTH.RSNA_PSK, name: 'WPA2PSK', encryption: pskCipher },
  { auth: AUTH.WPA3_SAE, name: 'WPA3SAE', encryption: () => 'AES' },
  { auth: AUTH.WPA_PSK, name: 'WPAPSK', encryption: pskCipher },
  { auth: AUTH.OWE, name: 'OWE', encryption: () => 'AES', keyless: true },
  { auth: AUTH.OPEN, name: 'open', secured: false, keyless: true },
  { auth: AUTH.OPEN, name: 'open', secured: true, encryption: () => 'WEP' },
  { auth: AUTH.SHARED_KEY, name: 'shared', encryption: () => 'WEP' }
];

const methodIndex = ({ auth, secured }) =>
  METHODS.findIndex(
    method =>
      method.auth === auth &&
      (method.secured === undefined || method.secured === secured)
  );

// Picks the entry to join out of those with the same network name.
const pickNetwork = networks => {
  const [best] = networks
    .map(network => ({ network, index: methodIndex(network) }))
    .filter(({ index }) => index >= 0)
    .sort((a, b) => a.index - b.index);
  return best && best.network;
};

const isHexKey = (key, length) =>
  key.length === length && /^[0-9a-f]+$/i.test(key);

const keyType = (encryption, password) => {
  if (!password) {
    throw failure('WIFI_AUTH_FAILED', 'This network needs a password');
  }
  const bytes = Buffer.byteLength(password);
  if (encryption === 'WEP') {
    if (
      isHexKey(password, 10) ||
      isHexKey(password, 26) ||
      bytes === 5 ||
      bytes === 13
    ) {
      return 'networkKey';
    }
    throw failure(
      'WIFI_AUTH_FAILED',
      'A WEP key must be 5 or 13 characters, or 10 or 26 hexadecimal digits'
    );
  }
  if (isHexKey(password, 64)) return 'networkKey';
  if (bytes >= 8 && bytes <= 63) return 'passPhrase';
  throw failure('WIFI_AUTH_FAILED', 'The password must be 8 to 63 characters');
};

// Windows lists profiles by name, so use the network's when XML can hold it.
const profileName = ssid => {
  const text = ssidFromHex(ssid);
  // eslint-disable-next-line no-control-regex
  const isPlainText = text && !/[\u0000-\u001f\ufffd-\uffff]/.test(text);
  return isPlainText ? text : ssid;
};

const buildProfile = (
  network,
  password,
  { name = network.ssid, autoConnect = false } = {}
) => {
  const method = METHODS[methodIndex(network)];
  if (!method) {
    throw failure(
      'WIFI_NOT_SUPPORTED',
      "This network's security is not supported. Enterprise networks need a " +
        'profile saved in Windows first.'
    );
  }

  const encryption = method.encryption
    ? method.encryption(network.cipher)
    : 'none';
  const sharedKey = method.keyless
    ? ''
    : `<sharedKey><keyType>${keyType(encryption, password)}</keyType>` +
      '<protected>false</protected>' +
      `<keyMaterial>${escapeXml(password)}</keyMaterial></sharedKey>`;

  return (
    '<?xml version="1.0"?>' +
    '<WLANProfile xmlns="http://www.microsoft.com/networking/WLAN/profile/v1">' +
    `<name>${escapeXml(name)}</name>` +
    `<SSIDConfig><SSID><hex>${network.ssid.toUpperCase()}</hex></SSID></SSIDConfig>` +
    `<connectionType>${network.adhoc ? 'IBSS' : 'ESS'}</connectionType>` +
    // Windows only allows automatic connection to access points.
    `<connectionMode>${autoConnect && !network.adhoc ? 'auto' : 'manual'}</connectionMode>` +
    '<MSM><security><authEncryption>' +
    `<authentication>${method.name}</authentication>` +
    `<encryption>${encryption}</encryption>` +
    '<useOneX>false</useOneX></authEncryption>' +
    `${sharedKey}</security></MSM></WLANProfile>`
  );
};

// Whether a saved profile is for this SSID. Its name usually says so, but the
// user or an administrator can have chosen another one.
const isProfileFor = (profile, ssid) => {
  const config = /<SSIDConfig>([\s\S]*?)<\/SSIDConfig>/.exec(profile.xml);
  if (!config) return profile.name === ssidFromHex(ssid);

  return config[1].split('</SSID>').some(entry => {
    const hex = /<hex>\s*([0-9a-f]+)\s*<\/hex>/i.exec(entry);
    if (hex) return hex[1].toLowerCase() === ssid;
    const name = /<name>([\s\S]*?)<\/name>/.exec(entry);
    return Boolean(name) && unescapeXml(name[1]) === ssidFromHex(ssid);
  });
};

module.exports = { buildProfile, isProfileFor, pickNetwork, profileName };
