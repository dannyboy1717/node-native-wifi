const { createNetwork } = require('../../utils/network');
const security = require('../security');

// As an app sees them
const toShared = found => {
  const { security, security_flags } = createNetwork(found);
  return { security, security_flags };
};
const securityFromElements = (...args) =>
  toShared(security.securityFromElements(...args));
const securityFromAlgorithms = connection =>
  toShared(security.securityFromAlgorithms(connection));

const element = (id, data) =>
  Buffer.from([id, data.length / 2]).toString('hex') + data;

const suites = (oui, types) =>
  Buffer.from([types.length, 0]).toString('hex') +
  types.map(type => oui + Buffer.from([type]).toString('hex')).join('');

const RSN = '000fac';
const WPA = '0050f2';
const rsn = (ciphers, modes) =>
  element(48, `0100${RSN}04${suites(RSN, ciphers)}${suites(RSN, modes)}0000`);
const wpa = (ciphers, modes) =>
  element(
    221,
    `${WPA}010100${WPA}02${suites(WPA, ciphers)}${suites(WPA, modes)}`
  );
const NAME = element(0, Buffer.from('Home').toString('hex'));

describe('securityFromElements', () => {
  it.each([
    ['WPA2', rsn([4], [2]), 'WPA2', ['CCMP']],
    ['WPA3', rsn([4], [8]), 'WPA3', ['CCMP']],
    ['WPA2 and WPA3 together', rsn([4], [2, 8]), 'WPA2 WPA3', ['CCMP']],
    [
      'WPA and WPA2 together',
      wpa([2], [2]) + rsn([4, 2], [2]),
      'WPA WPA2',
      ['TKIP', 'CCMP']
    ],
    ['WPA2 Enterprise', rsn([4], [1]), 'WPA2-Enterprise', ['CCMP']],
    ['WPA3 Enterprise 192', rsn([9], [12]), 'WPA3-Enterprise', ['GCMP-256']],
    ['OWE', rsn([4], [18]), 'OWE', ['CCMP']],
    ['an unknown key management', rsn([4], [99]), 'unknown', ['CCMP']]
  ])('reads %s', (_, elements, security, flags) => {
    expect(securityFromElements(NAME + elements, true)).toEqual({
      security,
      security_flags: flags
    });
  });

  it('reads a captured WPA2 element', () => {
    const captured = '30140100000fac040100000fac040100000fac020000';
    expect(securityFromElements(captured, true).security).toBe('WPA2');
  });

  it('tells open networks from WEP by the privacy bit', () => {
    expect(securityFromElements(NAME, false)).toEqual({
      security: 'none',
      security_flags: []
    });
    expect(securityFromElements(NAME, true).security).toBe('WEP');
  });

  it('ignores other vendor elements', () => {
    const wmm = element(221, `${WPA}0201010000`);
    expect(securityFromElements(NAME + wmm, false).security).toBe('none');
  });

  it('survives cut off elements', () => {
    const whole = rsn([4], [2]);
    for (let end = 0; end <= whole.length; end += 2) {
      expect(() =>
        securityFromElements(whole.slice(0, end), true)
      ).not.toThrow();
    }
    // A complete element whose list claims more than it holds
    expect(
      securityFromElements(element(48, `0100${RSN}04ffff${RSN}04`), true)
        .security
    ).toBe('unknown');
  });
});

describe('securityFromAlgorithms', () => {
  it.each([
    [{ auth: 7, cipher: 4, secured: true }, 'WPA2', ['CCMP']],
    [{ auth: 9, cipher: 4, secured: true }, 'WPA3', ['CCMP']],
    [{ auth: 1, cipher: 0, secured: false }, 'none', []],
    [{ auth: 1, cipher: 0x101, secured: true }, 'WEP', ['WEP']],
    [{ auth: 99, cipher: 99, secured: true }, 'unknown', []]
  ])('names %j', (algorithms, security, flags) => {
    expect(securityFromAlgorithms(algorithms)).toEqual({
      security,
      security_flags: flags
    });
  });
});
