const realPlatform = process.platform;

const setPlatform = platform =>
  Object.defineProperty(process, 'platform', { value: platform });

const mockPlatform = {
  scan: jest.fn(),
  connect: jest.fn(),
  deleteConnection: jest.fn()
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

beforeEach(() => {
  mockPlatform.scan.mockImplementation(async ({ iface }) => [{ iface }]);
  mockPlatform.connect.mockResolvedValue(undefined);
  setPlatform('linux');
});

afterEach(() => {
  setPlatform(realPlatform);
  jest.resetAllMocks();
});

describe('wifi', () => {
  it('works without init, on every system', async () => {
    for (const platform of ['darwin', 'linux', 'win32']) {
      setPlatform(platform);
      await expect(loadWifi().scan()).resolves.toEqual([{ iface: null }]);
    }
  });

  it('uses the interface from the last init, also when destructured', async () => {
    const { init, scan } = loadWifi();
    init({ iface: 'wlan0' });
    await expect(scan()).resolves.toEqual([{ iface: 'wlan0' }]);
    init();
    await expect(scan()).resolves.toEqual([{ iface: null }]);
  });

  it('supports callbacks', done => {
    const accessPoint = { ssid: 'Home', password: 'secret' };
    loadWifi().connect(accessPoint, error => {
      expect(error).toBeNull();
      expect(mockPlatform.connect).toHaveBeenCalledWith(
        expect.objectContaining({ iface: null }),
        accessPoint
      );
      done();
    });
  });

  it('gives the callback a mistake in the arguments', done => {
    loadWifi().connect(error => {
      expect(error.code).toBe('WIFI_INVALID_ARGUMENT');
      expect(mockPlatform.connect).not.toHaveBeenCalled();
      done();
    });
  });

  it('rejects instead of throwing', async () => {
    const wifi = loadWifi();
    await expect(wifi.connect()).rejects.toMatchObject({
      code: 'WIFI_INVALID_ARGUMENT'
    });
    setPlatform('aix');
    wifi.init();
    await expect(wifi.scan()).rejects.toMatchObject({
      code: 'WIFI_NOT_SUPPORTED'
    });
  });

  it('gives every error a documented code', async () => {
    const strange = Object.assign(new Error('no'), { code: 'ENOENT' });
    mockPlatform.scan.mockRejectedValueOnce(strange);
    await expect(loadWifi().scan()).rejects.toMatchObject({
      code: 'WIFI_FAILED',
      message: 'no',
      cause: strange
    });

    const known = Object.assign(new Error('off'), { code: 'WIFI_OFF' });
    mockPlatform.scan.mockRejectedValueOnce(known);
    await expect(loadWifi().scan()).rejects.toBe(known);
  });
});
