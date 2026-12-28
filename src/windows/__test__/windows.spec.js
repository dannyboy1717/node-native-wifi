const mockNative = {};
jest.mock('../../utils/native', () => ({ getNative: () => mockNative }));

const wifi = require('..');
const { ssidToHex } = require('../ssid');

const WIFI = {
  id: '{11111111-1111-1111-1111-111111111111}',
  name: 'Wi-Fi',
  description: 'Intel AX210',
  connected: true,
  radioOn: true
};
const USB = {
  id: '{22222222-2222-2222-2222-222222222222}',
  name: 'Wi-Fi 2',
  description: 'USB adapter',
  connected: false,
  radioOn: true
};

const HOME = ssidToHex('Home');
const WPA2_ELEMENT = '30140100000fac040100000fac040100000fac020000';
const BSS = {
  ssid: HOME,
  bssid: 'aa:bb:cc:dd:ee:ff',
  rssi: -48,
  quality: 90,
  frequency: 5180,
  privacy: true,
  adhoc: false,
  informationElements: WPA2_ELEMENT
};
const NETWORK = {
  ssid: HOME,
  profile: '',
  auth: 7,
  cipher: 4,
  secured: true,
  adhoc: false
};

const failure = (code, operation, message = 'failed') =>
  Object.assign(new Error(message), { code, operation });

const PASSWORD = 'correct horse';
const config = { iface: null };

beforeEach(() => {
  Object.assign(mockNative, {
    interfaces: jest.fn().mockResolvedValue([WIFI]),
    scan: jest.fn().mockResolvedValue(undefined),
    bssList: jest.fn().mockResolvedValue([BSS]),
    networks: jest.fn().mockResolvedValue([NETWORK]),
    currentConnection: jest.fn().mockResolvedValue(null),
    connect: jest.fn().mockResolvedValue(undefined),
    disconnect: jest.fn().mockResolvedValue(undefined),
    profiles: jest.fn().mockResolvedValue([]),
    saveProfile: jest.fn().mockResolvedValue(undefined),
    deleteProfile: jest.fn().mockResolvedValue(undefined),
    wifiAccess: jest.fn().mockResolvedValue('allowed'),
    requestWifiAccess: jest.fn().mockResolvedValue('allowed')
  });
});

describe('windows scan', () => {
  it('returns every access point in the documented shape', async () => {
    await expect(wifi.scan(config)).resolves.toEqual([
      {
        ssid: 'Home',
        bssid: 'aa:bb:cc:dd:ee:ff',
        mac: 'aa:bb:cc:dd:ee:ff',
        channel: 36,
        frequency: 5180,
        signal_level: -48,
        quality: 90,
        security: 'WPA2',
        security_flags: ['CCMP'],
        channel_width: null,
        mode: 'infrastructure'
      }
    ]);
    expect(mockNative.scan).toHaveBeenCalledWith([WIFI.id]);
  });

  it.each([
    [2412, 1],
    [2484, 14],
    [5825, 165],
    [5955, 1],
    [5935, 2],
    [6415, 93]
  ])('gives %i MHz its channel', async (frequency, channel) => {
    mockNative.bssList.mockResolvedValue([{ ...BSS, frequency }]);
    const [network] = await wifi.scan(config);
    expect(network.channel).toBe(channel);
  });

  it('uses only the interface from init, by name', async () => {
    mockNative.interfaces.mockResolvedValue([WIFI, USB]);
    await wifi.scan({ iface: 'wi-fi 2' });
    expect(mockNative.scan).toHaveBeenCalledWith([USB.id]);
    await expect(wifi.scan({ iface: 'wlan0' })).rejects.toThrow('"wlan0"');
  });

  it('says so when there is no adapter', async () => {
    mockNative.interfaces.mockResolvedValue([]);
    await expect(wifi.scan(config)).rejects.toThrow('No Wi-Fi adapter');
  });

  it('says so when Wi-Fi is off, and skips an adapter that is', async () => {
    const off = { ...WIFI, radioOn: false };
    mockNative.interfaces.mockResolvedValue([off]);
    await expect(wifi.scan(config)).rejects.toMatchObject({ code: 'WIFI_OFF' });

    mockNative.interfaces.mockResolvedValue([off, USB]);
    await wifi.scan(config);
    expect(mockNative.scan.mock.calls).toEqual([[[USB.id]]]);
  });

  it('uses the adapters that work', async () => {
    const error = failure('WIFI_NOT_AVAILABLE', 'WlanGetNetworkBssList');
    mockNative.interfaces.mockResolvedValue([WIFI, USB]);
    mockNative.bssList.mockRejectedValueOnce(error);
    await expect(wifi.scan(config)).resolves.toHaveLength(1);

    mockNative.bssList.mockRejectedValue(error);
    await expect(wifi.scan(config)).rejects.toBe(error);
  });

  it('explains a refusal about location', async () => {
    mockNative.scan.mockRejectedValue(
      failure('WIFI_ACCESS_DENIED', 'WlanScan')
    );
    mockNative.wifiAccess.mockResolvedValue('deniedByUser');
    await expect(wifi.scan(config)).rejects.toMatchObject({
      code: 'WIFI_LOCATION_PERMISSION',
      networks: [],
      locationAuthorization: { status: 'denied' }
    });
  });

  it('passes other failures through', async () => {
    const error = failure('WIFI_NOT_AVAILABLE', 'WlanOpenHandle');
    mockNative.interfaces.mockRejectedValue(error);
    await expect(wifi.scan(config)).rejects.toBe(error);
  });
});

describe('windows getCurrentConnections', () => {
  const connection = {
    ssid: HOME,
    bssid: BSS.bssid,
    quality: 88,
    rssi: -50,
    channel: 36,
    transmitRate: 866700,
    auth: 7,
    cipher: 4,
    secured: true,
    adhoc: false
  };

  it('describes the connection', async () => {
    mockNative.interfaces.mockResolvedValue([WIFI, USB]);
    mockNative.currentConnection.mockResolvedValue(connection);
    await expect(wifi.getCurrentConnections(config)).resolves.toEqual([
      {
        iface: 'Wi-Fi',
        ssid: 'Home',
        bssid: BSS.bssid,
        mac: BSS.bssid,
        channel: 36,
        frequency: 5180,
        signal_level: -50,
        quality: 88,
        security: 'WPA2',
        security_flags: ['CCMP'],
        channel_width: null,
        mode: 'infrastructure',
        tx_rate: 866.7
      }
    ]);
    expect(mockNative.currentConnection).toHaveBeenCalledTimes(1);
  });

  it('works without the access point in the scan results', async () => {
    mockNative.currentConnection.mockResolvedValue({
      ...connection,
      rssi: undefined
    });
    mockNative.bssList.mockResolvedValue([]);
    const [result] = await wifi.getCurrentConnections(config);
    expect(result).toMatchObject({ channel: 36, signal_level: -56 });
    expect(result.frequency).toBeNull();
  });

  it('is empty when disconnected or without an adapter', async () => {
    mockNative.interfaces.mockResolvedValue([USB]);
    await expect(wifi.getCurrentConnections(config)).resolves.toEqual([]);
    mockNative.interfaces.mockResolvedValue([]);
    await expect(wifi.getCurrentConnections(config)).resolves.toEqual([]);
    // Disconnected between the two calls
    mockNative.interfaces.mockResolvedValue([WIFI]);
    await expect(wifi.getCurrentConnections(config)).resolves.toEqual([]);
  });
});

describe('windows connect', () => {
  const accessPoint = { ssid: 'Home', password: PASSWORD };

  it('joins with a temporary profile, then saves it', async () => {
    await expect(wifi.connect(config, accessPoint)).resolves.toBeUndefined();

    expect(mockNative.connect).toHaveBeenCalledTimes(1);
    const [id, options] = mockNative.connect.mock.calls[0];
    expect(id).toBe(WIFI.id);
    expect(options).toMatchObject({ ssid: HOME, temporary: true });
    expect(options.profile).toContain('<authentication>WPA2PSK<');

    const [, saved] = mockNative.saveProfile.mock.calls[0];
    expect(saved).toContain('<name>Home</name>');
    expect(saved).toContain('<connectionMode>auto<');
    expect(mockNative.scan).not.toHaveBeenCalled();
  });

  it('saves nothing when joining fails', async () => {
    const error = failure('WIFI_AUTH_FAILED', 'WlanConnect');
    mockNative.connect.mockRejectedValue(error);
    await expect(wifi.connect(config, accessPoint)).rejects.toBe(error);
    expect(mockNative.saveProfile).not.toHaveBeenCalled();
  });

  it('is connected even when saving is not allowed', async () => {
    mockNative.saveProfile.mockRejectedValue(
      failure('WIFI_ACCESS_DENIED', 'WlanSetProfile')
    );
    await expect(wifi.connect(config, accessPoint)).resolves.toBeUndefined();
  });

  it('does not overwrite the profile of another network', async () => {
    mockNative.profiles.mockResolvedValue([
      {
        name: 'Home',
        xml: '<SSIDConfig><SSID><name>Office</name></SSID></SSIDConfig>'
      }
    ]);
    await wifi.connect(config, accessPoint);
    expect(mockNative.saveProfile.mock.calls[0][1]).toContain(
      '<name>Home (2)</name>'
    );
  });

  it('finds the network on any adapter that works', async () => {
    mockNative.interfaces.mockResolvedValue([WIFI, USB]);
    mockNative.networks.mockRejectedValueOnce(
      failure('WIFI_NOT_AVAILABLE', 'WlanGetAvailableNetworkList')
    );
    await wifi.connect(config, accessPoint);
    expect(mockNative.connect.mock.calls[0][0]).toBe(USB.id);
  });

  it('uses a saved network without a password', async () => {
    mockNative.networks.mockResolvedValue([{ ...NETWORK, profile: 'Mine' }]);
    await wifi.connect(config, { ssid: 'Home' });
    expect(mockNative.connect).toHaveBeenCalledWith(WIFI.id, {
      ssid: HOME,
      profile: 'Mine',
      temporary: false,
      adhoc: false
    });
    expect(mockNative.saveProfile).not.toHaveBeenCalled();
  });

  it('replaces a saved password that no longer works', async () => {
    mockNative.networks.mockResolvedValue([{ ...NETWORK, profile: 'Mine' }]);
    mockNative.connect.mockRejectedValueOnce(
      failure('WIFI_AUTH_FAILED', 'WlanConnect')
    );
    await wifi.connect(config, accessPoint);
    expect(mockNative.connect).toHaveBeenCalledTimes(2);
    expect(mockNative.saveProfile.mock.calls[0][1]).toContain(
      '<name>Mine</name>'
    );
  });

  it('does nothing when already connected to it', async () => {
    mockNative.currentConnection.mockResolvedValue({ ssid: HOME });
    await wifi.connect(config, accessPoint);
    expect(mockNative.connect).not.toHaveBeenCalled();
  });

  it('scans once for a network Windows has not seen yet', async () => {
    mockNative.networks.mockResolvedValueOnce([]);
    await wifi.connect(config, accessPoint);
    expect(mockNative.scan).toHaveBeenCalledTimes(1);
    expect(mockNative.connect).toHaveBeenCalledTimes(1);

    mockNative.networks.mockResolvedValue([]);
    await expect(wifi.connect(config, accessPoint)).rejects.toMatchObject({
      code: 'WIFI_NOT_FOUND',
      message: 'The network "Home" was not found'
    });
  });

  it('does not blame location when a profile is refused', async () => {
    const error = failure('WIFI_ACCESS_DENIED', 'WlanConnect');
    mockNative.connect.mockRejectedValue(error);
    await expect(wifi.connect(config, accessPoint)).rejects.toBe(error);
  });
});

describe('windows disconnect', () => {
  it('disconnects the interfaces that are connected', async () => {
    mockNative.interfaces.mockResolvedValue([WIFI, USB]);
    await expect(wifi.disconnect(config)).resolves.toBeUndefined();
    expect(mockNative.disconnect.mock.calls).toEqual([[WIFI.id]]);
  });
});

describe('windows deleteConnection', () => {
  it('deletes the profile for the network, whatever its name', async () => {
    mockNative.profiles.mockResolvedValue([
      { name: 'Other', xml: '' },
      {
        name: 'Renamed',
        xml: '<SSIDConfig><SSID><name>Home</name></SSID></SSIDConfig>'
      }
    ]);
    await wifi.deleteConnection(config, { ssid: 'Home' });
    expect(mockNative.deleteProfile.mock.calls).toEqual([[WIFI.id, 'Renamed']]);
  });

  it('rejects for a network that is not saved', async () => {
    await expect(
      wifi.deleteConnection(config, { ssid: 'Home' })
    ).rejects.toMatchObject({ code: 'WIFI_NOT_SAVED' });
  });
});

describe('windows requestLocationPermission', () => {
  const denied = failure('WIFI_ACCESS_DENIED', 'WlanGetAvailableNetworkList');

  afterEach(() => jest.useRealTimers());

  it('is authorized when Windows lists networks', async () => {
    mockNative.wifiAccess.mockResolvedValue('unknown'); // Windows 10
    await expect(wifi.requestLocationPermission(config)).resolves.toEqual({
      status: 'authorized'
    });
  });

  it('is denied when the user said no', async () => {
    mockNative.networks.mockRejectedValue(denied);
    mockNative.wifiAccess.mockResolvedValue('deniedByUser');
    await expect(wifi.requestLocationPermission(config)).resolves.toEqual({
      status: 'denied'
    });
  });

  it('asks Windows directly when no adapter can list networks', async () => {
    mockNative.networks.mockRejectedValue(
      failure('WIFI_NOT_AVAILABLE', 'WlanGetAvailableNetworkList')
    );
    await expect(wifi.requestLocationPermission(config)).resolves.toEqual({
      status: 'authorized'
    });
  });

  it('waits while the dialog is open', async () => {
    jest.useFakeTimers();
    mockNative.networks.mockRejectedValueOnce(denied);
    mockNative.wifiAccess
      .mockResolvedValueOnce('promptRequired')
      .mockResolvedValueOnce('promptRequired');
    const result = wifi.requestLocationPermission(config);
    await jest.advanceTimersByTimeAsync(1000);
    await expect(result).resolves.toEqual({ status: 'authorized' });
  });

  it('stops waiting after a minute', async () => {
    jest.useFakeTimers();
    mockNative.networks.mockRejectedValue(denied);
    mockNative.wifiAccess.mockResolvedValue('promptRequired');
    const result = wifi.requestLocationPermission(config);
    await jest.advanceTimersByTimeAsync(61000);
    await expect(result).resolves.toEqual({ status: 'notDetermined' });
  });

  it('asks Windows directly without an adapter', async () => {
    mockNative.interfaces.mockResolvedValue([]);
    await expect(wifi.requestLocationPermission(config)).resolves.toEqual({
      status: 'authorized'
    });
    expect(mockNative.networks).not.toHaveBeenCalled();
  });
});
