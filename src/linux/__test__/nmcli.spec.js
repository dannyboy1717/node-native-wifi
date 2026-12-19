const {
  splitTerseLine,
  parseTerse,
  isBssid,
  errorFromOutput
} = require('../nmcli');

describe('splitTerseLine', () => {
  it('splits on unescaped colons', () => {
    expect(splitTerseLine('yes:Home:Infra')).toEqual(['yes', 'Home', 'Infra']);
  });

  it('unescapes colons and backslashes', () => {
    expect(splitTerseLine('a\\:b:c\\\\d:')).toEqual(['a:b', 'c\\d', '']);
  });

  it('keeps empty fields', () => {
    expect(splitTerseLine('::')).toEqual(['', '', '']);
  });
});

describe('parseTerse', () => {
  it('skips blank lines and lines of another shape', () => {
    const stdout = '$ nmcli --terse device\n\nyes:Home\nno:Work\n';
    expect(parseTerse(stdout, ['active', 'ssid'])).toEqual([
      { active: 'yes', ssid: 'Home' },
      { active: 'no', ssid: 'Work' }
    ]);
  });
});

describe('isBssid', () => {
  it('accepts MAC addresses in either case', () => {
    expect(isBssid('31:23:03:1A:9F:1C')).toBe(true);
    expect(isBssid('31:23:03:1a:9f:1c')).toBe(true);
  });

  it('rejects anything else', () => {
    expect(isBssid('')).toBe(false);
    expect(isBssid('31:23:03:1A:9F')).toBe(false);
    expect(isBssid('undefined')).toBe(false);
  });
});

describe('errorFromOutput', () => {
  it('turns nmcli errors into an Error', () => {
    const error = errorFromOutput("Error: No network with SSID 'foo' found.\n");
    expect(error.message).toBe("No network with SSID 'foo' found.");
  });

  it('ignores other output', () => {
    expect(errorFromOutput('Device wlan0 successfully activated')).toBeNull();
    expect(errorFromOutput(undefined)).toBeNull();
  });
});
