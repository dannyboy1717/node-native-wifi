const { splitTerseLine, parseTerse, errorFromOutput } = require('../nmcli');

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

describe('errorFromOutput', () => {
  it.each([
    ["No network with SSID 'foo' found.", 'WIFI_NOT_FOUND'],
    [
      'Connection activation failed: The Wi-Fi network could not be found',
      'WIFI_NOT_FOUND'
    ],
    [
      'Connection activation failed: Secrets were required, but not provided.',
      'WIFI_AUTH_FAILED'
    ],
    ['Not authorized to control networking.', 'WIFI_ACCESS_DENIED'],
    ['Connection activation failed: IP configuration failed', 'WIFI_FAILED']
  ])('explains "%s"', (message, code) => {
    expect(errorFromOutput(`Error: ${message}\n`)).toMatchObject({
      message,
      code
    });
  });

  it('leaves out the hint about the system log', () => {
    const output = "Error: It failed\nHint: use 'journalctl -xe' for more.\n";
    expect(errorFromOutput(output).message).toBe('It failed');
  });

  it('ignores other output', () => {
    expect(errorFromOutput('Device wlan0 successfully activated')).toBeNull();
    expect(errorFromOutput(undefined)).toBeNull();
  });
});
