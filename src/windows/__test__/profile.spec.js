const { buildProfile, isProfileFor, pickNetwork } = require('../profile');
const { ssidToHex, ssidFromHex } = require('../ssid');

const PASSWORD = 'correct horse';
const network = (ssid, overrides) => ({
  ssid: ssidToHex(ssid),
  auth: 7,
  cipher: 4,
  secured: true,
  adhoc: false,
  ...overrides
});

const tag = (xml, name) => {
  const match = new RegExp(`<${name}>(.*?)</${name}>`).exec(xml);
  return match && match[1];
};

describe('ssid', () => {
  it('counts bytes, not characters', () => {
    expect(ssidToHex('Café')).toBe('436166c3a9');
    expect(() => ssidToHex('é'.repeat(17))).toThrow('1 to 32 bytes');
    expect(() => ssidToHex('')).toThrow('1 to 32 bytes');
    expect(() => ssidToHex(undefined)).toThrow('1 to 32 bytes');
  });

  it('reads hidden names as empty', () => {
    expect(ssidFromHex('')).toBe('');
    expect(ssidFromHex('000000')).toBe('');
    expect(ssidFromHex('436166c3a9')).toBe('Café');
  });
});

describe('buildProfile', () => {
  it.each([
    ['WPA2', { auth: 7, cipher: 4 }, 'WPA2PSK', 'AES'],
    ['WPA3', { auth: 9, cipher: 4 }, 'WPA3SAE', 'AES'],
    ['WPA with TKIP', { auth: 4, cipher: 2 }, 'WPAPSK', 'TKIP']
  ])('builds a %s profile', (_, overrides, authentication, encryption) => {
    const xml = buildProfile(network('Home', overrides), PASSWORD);
    expect(tag(xml, 'authentication')).toBe(authentication);
    expect(tag(xml, 'encryption')).toBe(encryption);
    expect(tag(xml, 'keyType')).toBe('passPhrase');
    expect(tag(xml, 'keyMaterial')).toBe(PASSWORD);
    expect(tag(xml, 'hex')).toBe('486F6D65');
    expect(tag(xml, 'connectionMode')).toBe('manual');
  });

  it.each([
    ['open', { auth: 1, cipher: 0, secured: false }, 'open', 'none'],
    ['OWE', { auth: 10, cipher: 4 }, 'OWE', 'AES']
  ])(
    'leaves the key out for %s',
    (_, overrides, authentication, encryption) => {
      const xml = buildProfile(network('Cafe', overrides), 'ignored-password');
      expect(tag(xml, 'authentication')).toBe(authentication);
      expect(tag(xml, 'encryption')).toBe(encryption);
      expect(xml).not.toContain('sharedKey');
    }
  );

  it('escapes names and passwords', () => {
    const xml = buildProfile(network('A'), `<a&b>"c'd`, { name: '</name>&' });
    expect(tag(xml, 'keyMaterial')).toBe('&lt;a&amp;b&gt;&quot;c&apos;d');
    expect(tag(xml, 'name')).toBe('&lt;/name&gt;&amp;');
  });

  it('can connect automatically', () => {
    const xml = buildProfile(network('A'), PASSWORD, { autoConnect: true });
    expect(tag(xml, 'connectionMode')).toBe('auto');
  });

  it('takes a 64 digit key as it is', () => {
    const xml = buildProfile(network('A'), 'ab'.repeat(32));
    expect(tag(xml, 'keyType')).toBe('networkKey');
  });

  it('refuses unusable passwords without repeating them', () => {
    expect(() => buildProfile(network('A'))).toThrow('needs a password');
    expect(() => buildProfile(network('A'), 'short')).toThrow(
      /^The password must be 8 to 63 characters$/
    );
    const wep = network('A', { auth: 1, cipher: 0x101 });
    expect(() => buildProfile(wep, 'abcdef')).toThrow('WEP key');
    expect(tag(buildProfile(wep, 'abcde'), 'encryption')).toBe('WEP');
  });

  it('refuses Enterprise networks', () => {
    expect(() => buildProfile(network('A', { auth: 6 }), PASSWORD)).toThrow(
      'not supported'
    );
  });
});

describe('pickNetwork', () => {
  it('prefers what most adapters can join', () => {
    const wpa3 = network('A', { auth: 9 });
    const wpa2 = network('A', { auth: 7 });
    expect(pickNetwork([wpa3, wpa2])).toBe(wpa2);
    expect(pickNetwork([network('A', { auth: 6 }), wpa3])).toBe(wpa3);
    expect(pickNetwork([network('A', { auth: 6 })])).toBeUndefined();
  });
});

describe('isProfileFor', () => {
  const home = ssidToHex('Tom & Co');
  const withConfig = config => ({
    name: 'Renamed',
    xml: `<WLANProfile><name>Renamed</name><SSIDConfig>${config}</SSIDConfig></WLANProfile>`
  });

  it('matches by the network name inside the profile', () => {
    const hex = `<SSID><hex>${home.toUpperCase()}</hex><name>x</name></SSID>`;
    const name = '<SSID>\n<name>Tom &amp; Co</name>\n</SSID>';
    const other = '<SSID><name>Other</name></SSID>';
    expect(isProfileFor(withConfig(hex), home)).toBe(true);
    expect(isProfileFor(withConfig(name), home)).toBe(true);
    expect(isProfileFor(withConfig(other + name), home)).toBe(true);
    expect(isProfileFor(withConfig(other), home)).toBe(false);
  });

  it('falls back to the profile name when it cannot be read', () => {
    expect(isProfileFor({ name: 'Tom & Co', xml: '' }, home)).toBe(true);
    expect(isProfileFor({ name: 'Other', xml: '' }, home)).toBe(false);
  });
});
