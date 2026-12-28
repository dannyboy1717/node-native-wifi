/**
 * The security of a network: `'none'` when it is open, `'unknown'`, or one or
 * more of `WEP`, `WPA`, `WPA2`, `WPA3`, `WPA-Enterprise`, `WPA2-Enterprise`,
 * `WPA3-Enterprise` and `OWE`, in this order with spaces between them, such as
 * `'WPA2 WPA3'`.
 */
export type WiFiSecurity = 'none' | 'unknown' | (string & {});

export type WiFiCipher =
  'WEP' | 'TKIP' | 'CCMP' | 'CCMP-256' | 'GCMP' | 'GCMP-256';

/** `'access-point'` means that this computer is sharing its own network. */
export type WiFiMode =
  'infrastructure' | 'ad-hoc' | 'access-point' | 'mesh' | 'unknown';

/** Every key is always there. `null` means that the system does not say. */
export interface WiFiNetwork {
  /** Empty for a hidden network. */
  ssid: string;
  /** The access point's address, in lower case. */
  bssid: string;
  /** The same as `bssid`, for older code. */
  mac: string;
  channel: number | null;
  /** In MHz. */
  frequency: number | null;
  /** In MHz. Only on macOS. */
  channel_width: number | null;
  /** In dBm. On Linux it is estimated from the quality. */
  signal_level: number;
  /** From 0 to 100. */
  quality: number;
  security: WiFiSecurity;
  /** The ciphers the network offers. Always empty on macOS. */
  security_flags: WiFiCipher[];
  mode: WiFiMode;
}

export interface WiFiConnection extends WiFiNetwork {
  /** The network interface in use, such as `en0`, `Wi-Fi` or `wlan0`. */
  iface: string;
  /** In Mbit/s. Always `null` on Linux. */
  tx_rate: number | null;
}

export type WiFiErrorCode =
  /** The system does not let this user do it. */
  | 'WIFI_ACCESS_DENIED'
  /** The password was refused, or the network needs one. */
  | 'WIFI_AUTH_FAILED'
  /** Anything else. The message says what the system reported. */
  | 'WIFI_FAILED'
  /** The `ssid` or `password` cannot be right. */
  | 'WIFI_INVALID_ARGUMENT'
  /** The user has not given Location permission. */
  | 'WIFI_LOCATION_PERMISSION'
  /** No adapter, no such interface, or no Wi-Fi service. */
  | 'WIFI_NOT_AVAILABLE'
  /** No network with that name is in range. */
  | 'WIFI_NOT_FOUND'
  /** There is no saved network with that name. */
  | 'WIFI_NOT_SAVED'
  /** This system, or this kind of network, is not supported. */
  | 'WIFI_NOT_SUPPORTED'
  /** Wi-Fi is switched off. */
  | 'WIFI_OFF'
  /** The network did not answer in time. */
  | 'WIFI_TIMEOUT';

/**
 * - `'notDetermined'`: the user has not answered, or macOS showed no dialog.
 * - `'restricted'`: a device policy prevents it. Only on macOS.
 * - `'notRequired'`: the system has no such permission. Always so on Linux.
 */
export type LocationStatus =
  | 'authorized'
  | 'denied'
  | 'notDetermined'
  | 'restricted'
  | 'notRequired'
  | 'unknown';

export interface LocationAuthorization {
  status: LocationStatus;
  /** Whether Location Services are on at all. Only on macOS. */
  servicesEnabled?: boolean;
}

/** What every function rejects with, or gives to the callback. */
export interface WiFiError extends Error {
  code: WiFiErrorCode;
  /**
   * With `WIFI_LOCATION_PERMISSION`: what the system did say. On macOS that is
   * every network without its names, on Windows nothing.
   */
  networks?: WiFiNetwork[];
  /** With `WIFI_LOCATION_PERMISSION`. */
  locationAuthorization?: LocationAuthorization;
}

export interface InitConfig {
  /**
   * The Wi-Fi interface to use, such as `en0`, `Wi-Fi` or `wlan0`. Without one,
   * the system's default interface or all of them are used.
   */
  iface?: string | null;
}

export interface ConnectionOpts {
  ssid: string;
  /** Leave it out for an open network. */
  password?: string | null;
}

export interface DeletionOpts {
  ssid: string;
}

type Callback = (error: WiFiError | null) => void;
type ResultCallback<T> = (error: WiFiError | null, result: T) => void;

/**
 * Makes the other functions use one particular Wi-Fi interface. Optional: they
 * work without it.
 */
export function init(options?: InitConfig): void;

/**
 * Scans, and resolves with the networks in range. This can take several
 * seconds.
 *
 * **macOS and Windows 11 need Location permission.** Without it this rejects
 * with the code `WIFI_LOCATION_PERMISSION`. Call `requestLocationPermission`
 * first.
 *
 * A macOS app also has to declare `NSLocationUsageDescription` in its
 * `Info.plist` and, with the hardened runtime or the App Sandbox, have the
 * `com.apple.security.personal-information.location` entitlement.
 */
export function scan(): Promise<WiFiNetwork[]>;
export function scan(callback: ResultCallback<WiFiNetwork[]>): void;

/**
 * Resolves with the networks this computer is connected to. Empty when it is
 * not connected.
 *
 * **macOS and Windows 11 need Location permission.** Without it this rejects
 * with the code `WIFI_LOCATION_PERMISSION`. Call `requestLocationPermission`
 * first.
 *
 * A macOS app also has to declare `NSLocationUsageDescription` in its
 * `Info.plist` and, with the hardened runtime or the App Sandbox, have the
 * `com.apple.security.personal-information.location` entitlement.
 */
export function getCurrentConnections(): Promise<WiFiConnection[]>;
export function getCurrentConnections(
  callback: ResultCallback<WiFiConnection[]>
): void;

/**
 * Resolves once connected. On macOS, always give the password of a protected
 * network, even when it is already saved. Windows 11 needs Location permission.
 */
export function connect(accessPoint: ConnectionOpts): Promise<void>;
export function connect(accessPoint: ConnectionOpts, callback: Callback): void;

/** Leaves the current network, which stays saved. */
export function disconnect(): Promise<void>;
export function disconnect(callback: Callback): void;

/** Forgets a saved network. Rejects with `WIFI_NOT_SAVED` if it is not saved. */
export function deleteConnection(network: DeletionOpts): Promise<void>;
export function deleteConnection(
  network: DeletionOpts,
  callback: Callback
): void;

/**
 * Asks the user for the Location permission that network names need, and
 * resolves with the answer. The system asks once: after that this resolves with
 * the earlier answer.
 *
 * On macOS a dialog only appears if the app declares
 * `NSLocationUsageDescription` in its `Info.plist` and, with the hardened
 * runtime or the App Sandbox, has the
 * `com.apple.security.personal-information.location` entitlement. Otherwise the
 * status stays `'notDetermined'`.
 */
export function requestLocationPermission(): Promise<LocationAuthorization>;
export function requestLocationPermission(
  callback: ResultCallback<LocationAuthorization>
): void;
