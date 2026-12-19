const realPlatform = process.platform;

const setPlatform = platform =>
  Object.defineProperty(process, 'platform', { value: platform });

const mockPlatform = {
  scan: jest.fn(config => Promise.resolve([{ ssid: 'Home', config }])),
  connect: jest.fn(() => Promise.resolve()),
  disconnect: jest.fn(() => Promise.resolve()),
  getCurrentConnections: jest.fn(() => Promise.resolve([]))
};

jest.mock('../macOS', () => mockPlatform);
jest.mock('../linux', () => mockPlatform);
jest.mock('../windows', () => mockPlatform);

const loadWifi = () => {
  let wifi;
  jest.isolateModules(() => {
    wifi = require('../wifi');
  });
  return wifi;
};

afterEach(() => {
  setPlatform(realPlatform);
  jest.clearAllMocks();
});

describe('wifi', () => {
  it('throws before init', () => {
    const wifi = loadWifi();
    expect(() => wifi.scan()).toThrow('ERROR : use init before');
  });

  it('throws on an unsupported OS', () => {
    setPlatform('aix');
    const wifi = loadWifi();
    expect(() => wifi.init()).toThrow('ERROR : UNRECOGNIZED OS');
  });

  it.each(['darwin', 'linux', 'win32'])(
    'passes the config to the %s functions',
    async platform => {
      setPlatform(platform);
      const wifi = loadWifi();
      wifi.init({ iface: 'wlan0' });

      await expect(wifi.scan()).resolves.toEqual([
        { ssid: 'Home', config: { debug: false, iface: 'wlan0' } }
      ]);
    }
  );

  it('passes arguments through and supports callbacks', done => {
    setPlatform('linux');
    const wifi = loadWifi();
    wifi.init();

    const accessPoint = { ssid: 'Home', password: 'secret' };
    wifi.connect(accessPoint, error => {
      expect(error).toBeNull();
      expect(mockPlatform.connect).toHaveBeenCalledWith(
        { debug: false, iface: null },
        accessPoint
      );
      done();
    });
  });

  it('throws for functions a platform does not have', () => {
    setPlatform('win32');
    const wifi = loadWifi();
    wifi.init();
    expect(() => wifi.deleteConnection({ ssid: 'Home' })).toThrow(
      'ERROR : not available for this OS'
    );
  });

  it('resets the interface on a later init', async () => {
    setPlatform('darwin');
    const wifi = loadWifi();
    wifi.init({ iface: 'en1' });
    wifi.init({});

    const [network] = await wifi.scan();
    expect(network.config.iface).toBeNull();
  });
});
