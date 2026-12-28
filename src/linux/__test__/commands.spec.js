jest.mock('../../utils/executer', () => jest.fn());

const execute = require('../../utils/executer');
const wifi = require('..');

const PASSWORD = 'correct horse';

const nmcliFailure = (code, message) =>
  Object.assign(new Error('nmcli failed'), {
    code,
    stdout: '',
    stderr: `Error: ${message}\n`
  });
const fail = (code, message) => () => {
  throw nmcliFailure(code, message);
};
const refused = fail(
  4,
  'Connection activation failed: Secrets were required, but not provided.'
);
const noAddress = fail(
  4,
  'Connection activation failed: IP configuration could not be reserved'
);
const notFound = fail(10, "No network with SSID 'Home' found.");
const joined = () => "Device 'wlan0' successfully activated with 'u-9'.\n";

const ACCESS_POINT = active =>
  `${active}:Home:AA\\:BB\\:CC\\:DD\\:EE\\:03:Infra:1:2412 MHz:40:WPA2:(none):pair_ccmp psk:wlan0\n`;

// A pretend nmcli. `saved` maps uuids to SSIDs; `joinNew` and `joinSaved` do
// what a test needs.
const simulate = ({
  devices = 'eth0:ethernet:connected\nwlan0:wifi:disconnected\n',
  radio = 'enabled:enabled',
  list = () => ACCESS_POINT('no'),
  saved = {},
  joinNew = joined,
  joinSaved = joined
} = {}) => {
  execute.mockImplementation(async ({ args }) => {
    const text = args.join(' ');
    const [uuid] = args.slice(-1);
    if (text.endsWith('device status')) return devices;
    if (text.endsWith('radio all')) return `${radio}\n`;
    if (text.includes('wifi list')) return list();
    if (text.includes('wifi connect')) return joinNew();
    if (text.includes('connection up')) return joinSaved(args);
    if (text.includes('show uuid')) return `${saved[uuid]}\n`;
    if (text.endsWith('connection show')) {
      const uuids = Object.keys(saved);
      return ['u-0:802-3-ethernet']
        .concat(uuids.map(id => `${id}:802-11-wireless`))
        .join('\n');
    }
    return '';
  });
  return saved;
};

const calls = pattern =>
  execute.mock.calls
    .map(([command]) => command)
    .filter(({ args }) => pattern.test(args.join(' ')));
const texts = pattern => calls(pattern).map(({ args }) => args.join(' '));

const attempts = () => texts(/connection up|wifi connect/);
const deletes = () => texts(/connection delete/);

afterEach(() => execute.mockReset());

describe('linux scan', () => {
  it('asks for a new scan', async () => {
    simulate();
    await expect(wifi.scan({})).resolves.toMatchObject([{ ssid: 'Home' }]);
    expect(texts(/wifi list/)).toEqual([expect.stringMatching(/rescan yes$/)]);
  });

  it('is empty when nothing is in range', async () => {
    simulate({ list: () => '' });
    await expect(wifi.scan({})).resolves.toEqual([]);
  });

  it.each(['enabled:disabled', 'disabled:enabled'])(
    'says that Wi-Fi is off (%s)',
    async radio => {
      simulate({ list: () => '', radio });
      await expect(wifi.scan({})).rejects.toMatchObject({ code: 'WIFI_OFF' });
    }
  );

  it('says that there is no adapter', async () => {
    simulate({ list: () => '', devices: 'eth0:ethernet:connected\n' });
    await expect(wifi.scan({})).rejects.toMatchObject({
      code: 'WIFI_NOT_AVAILABLE',
      message: 'No Wi-Fi adapter was found'
    });
  });

  it('says that the interface does not exist', async () => {
    simulate({ list: fail(10, "Device 'wlan9' not found.") });
    await expect(wifi.scan({ iface: 'wlan9' })).rejects.toMatchObject({
      code: 'WIFI_NOT_AVAILABLE',
      message: 'No Wi-Fi interface is called "wlan9"'
    });
  });
});

describe('linux getCurrentConnections', () => {
  it('reads the active network without scanning', async () => {
    simulate({ list: () => ACCESS_POINT('no') + ACCESS_POINT('yes') });
    const connections = await wifi.getCurrentConnections({});
    expect(connections).toEqual([
      expect.objectContaining({ iface: 'wlan0', ssid: 'Home', tx_rate: null })
    ]);
    expect(texts(/wifi list/)).toEqual([expect.stringMatching(/rescan no$/)]);
  });
});

describe('linux connect', () => {
  it('gives nmcli the password where nobody else can see it', async () => {
    simulate();
    await expect(
      wifi.connect({ iface: 'wlan0' }, { ssid: 'Home', password: PASSWORD })
    ).resolves.toBeUndefined();

    const [{ args, input }] = calls(/wifi connect/);
    expect(args.join(' ')).toBe(
      '--ask --wait 30 device wifi connect Home ifname wlan0'
    );
    expect(input).toBe(`${PASSWORD}\n`);
    expect(JSON.stringify(execute.mock.calls.map(([c]) => c.args))).not.toMatch(
      PASSWORD
    );
    expect(deletes()).toEqual([]);
  });

  it('asks for nothing without a password', async () => {
    simulate();
    await wifi.connect({}, { ssid: 'Cafe' });
    const [{ args, input }] = calls(/wifi connect/);
    expect(args.join(' ')).toBe('--wait 30 device wifi connect Cafe');
    expect(input).toBeUndefined();
  });

  it('removes only what a failed attempt saved', async () => {
    const saved = simulate({
      saved: { 'u-1': 'Elsewhere' },
      joinNew: () => {
        Object.assign(saved, { 'u-2': 'Home', 'u-3': 'Other' });
        return refused();
      }
    });
    await expect(
      wifi.connect({}, { ssid: 'Home', password: 'wrong' })
    ).rejects.toMatchObject({ code: 'WIFI_AUTH_FAILED' });
    expect(deletes()).toEqual(['connection delete uuid u-2']);
  });

  it('rejects when nmcli reports a failure but exits with 0', async () => {
    simulate({
      joinNew: () => "Error: No network with SSID 'Home' found.\n"
    });
    await expect(wifi.connect({}, { ssid: 'Home' })).rejects.toMatchObject({
      code: 'WIFI_NOT_FOUND'
    });
  });

  it('says that Wi-Fi is off instead of that nothing was found', async () => {
    simulate({ joinNew: notFound, radio: 'enabled:disabled' });
    await expect(wifi.connect({}, { ssid: 'Home' })).rejects.toMatchObject({
      code: 'WIFI_OFF'
    });
  });

  describe('to a saved network', () => {
    const saved = { 'u-1': 'Home', 'u-2': 'Elsewhere' };
    const home = { ssid: 'Home', password: PASSWORD };

    it('uses it, and leaves its password alone', async () => {
      simulate({ saved });
      await wifi.connect({ iface: 'wlan0' }, home);
      expect(attempts()).toEqual([
        '--wait 30 connection up uuid u-1 ifname wlan0'
      ]);
    });

    it('tries the given password when the saved one is refused', async () => {
      simulate({ saved, joinSaved: refused });
      await wifi.connect({}, home);
      expect(attempts()).toHaveLength(2);
    });

    it.each([
      ['no address', noAddress, 'WIFI_FAILED'],
      ['no answer', fail(3, 'Timeout 30 sec expired.'), 'WIFI_TIMEOUT']
    ])('keeps the saved password after %s', async (_, joinSaved, code) => {
      simulate({ saved, joinSaved });
      await expect(wifi.connect({}, home)).rejects.toMatchObject({ code });
      expect(attempts()).toHaveLength(1);
    });

    it('needs every saved one to be refused', async () => {
      simulate({
        saved: { 'u-1': 'Home', 'u-2': 'Home' },
        joinSaved: args => (args.includes('u-1') ? noAddress() : refused())
      });
      await expect(wifi.connect({}, home)).rejects.toMatchObject({
        code: 'WIFI_FAILED'
      });
      expect(attempts()).toHaveLength(2);
    });

    it('rejects when it is refused and no password was given', async () => {
      simulate({ saved, joinSaved: refused });
      await expect(wifi.connect({}, { ssid: 'Home' })).rejects.toMatchObject({
        code: 'WIFI_AUTH_FAILED'
      });
      expect(attempts()).toHaveLength(1);
      expect(deletes()).toEqual([]);
    });
  });
});

describe('linux disconnect', () => {
  const DEVICES =
    'eth0:ethernet:connected\nwlan0:wifi:connected\n' +
    'wlan1:wifi:disconnected\nwlan2:wifi:connecting (getting IP configuration)\n' +
    'p2p-dev-wlan0:wifi-p2p:connected\nlo:loopback:connected (externally)\n';
  const disconnects = () => texts(/device disconnect/);

  it.each([
    [undefined, ['device disconnect wlan0 wlan2']],
    ['wlan0', ['device disconnect wlan0']],
    ['wlan1', []]
  ])('with interface %s', async (iface, expected) => {
    simulate({ devices: DEVICES });
    await expect(wifi.disconnect({ iface })).resolves.toBeUndefined();
    expect(disconnects()).toEqual(expected);
  });

  it.each(['eth0', 'wlan9'])('refuses %s', async iface => {
    simulate({ devices: DEVICES });
    await expect(wifi.disconnect({ iface })).rejects.toMatchObject({
      code: 'WIFI_NOT_AVAILABLE'
    });
    expect(disconnects()).toEqual([]);
  });
});

describe('linux deleteConnection', () => {
  it('finds connections by SSID, whatever they are called', async () => {
    simulate({
      saved: { 'u-1': 'Home: 2', 'u-2': 'Other', 'u-3': 'Home: 2' }
    });
    await expect(
      wifi.deleteConnection({}, { ssid: 'Home: 2' })
    ).resolves.toBeUndefined();
    expect(deletes()).toEqual(['connection delete uuid u-1 uuid u-3']);
  });

  it('rejects for a network that is not saved', async () => {
    simulate({ saved: { 'u-1': 'Other' } });
    await expect(
      wifi.deleteConnection({}, { ssid: 'Home' })
    ).rejects.toMatchObject({
      code: 'WIFI_NOT_SAVED',
      message: '"Home" is not a saved network'
    });
  });
});

describe('linux without NetworkManager', () => {
  const functions = [
    ['scan', undefined],
    ['getCurrentConnections', undefined],
    ['connect', { ssid: 'Home' }],
    ['disconnect', undefined],
    ['deleteConnection', { ssid: 'Home' }]
  ];

  it.each(functions)('%s says nmcli is missing', async (name, argument) => {
    execute.mockRejectedValue(
      Object.assign(new Error('nmcli failed: ENOENT'), { code: 'ENOENT' })
    );
    await expect(wifi[name]({}, argument)).rejects.toMatchObject({
      code: 'WIFI_NOT_AVAILABLE',
      message: expect.stringContaining('Install NetworkManager')
    });
  });

  it.each(functions)('%s says it is not running', async (name, argument) => {
    execute.mockRejectedValue(
      nmcliFailure(8, 'NetworkManager is not running.')
    );
    await expect(wifi[name]({}, argument)).rejects.toMatchObject({
      code: 'WIFI_NOT_AVAILABLE',
      message: 'NetworkManager is not running.'
    });
  });
});
