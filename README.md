# node-native-wifi

Wi-Fi for Node.js and Electron on macOS, Windows and Linux: scan for networks, connect, disconnect, see the current connection and forget saved networks.

- The same functions, results and error codes on every system
- Native addons for macOS and Windows, included ready-built: nothing to compile
- TypeScript types included

It started as a fork of [node-wifi](https://github.com/friedrith/node-wifi). See [Coming from node-wifi](#coming-from-node-wifi).

## Install

```bash
npm install node-native-wifi
```

It needs Node.js 18 or later.

> **Building a macOS app, for example with Electron?** Your app needs both of these, or macOS hides every network name without showing a dialog or an error:
>
> - `NSLocationUsageDescription` in its `Info.plist`
> - the `com.apple.security.personal-information.location` entitlement, if it uses the hardened runtime (every notarized app does) or the App Sandbox
>
> Then call `wifi.requestLocationPermission()` before scanning. See [macOS and Location permission](#macos-and-location-permission).

## Getting started

```javascript
const wifi = require('node-native-wifi');
// or: import { scan, connect } from 'node-native-wifi';

const networks = await wifi.scan();
await wifi.connect({ ssid: 'Home', password: 'secret password' });
const [connection] = await wifi.getCurrentConnections();
await wifi.disconnect();
await wifi.deleteConnection({ ssid: 'Home' });
```

On macOS and Windows 11, `scan` and `getCurrentConnections` need Location permission. See [macOS and Location permission](#macos-and-location-permission) and [Windows and Location permission](#windows-and-location-permission).

## Functions

Every function returns a promise, or takes a callback as its last argument: `wifi.scan((error, networks) => { ... })`. They behave the same on macOS, Windows and Linux.

| Function                      | Result                                                                                                              |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `scan()`                      | Scans, and resolves with the [networks](#networks) in range. A new scan can take several seconds.                   |
| `getCurrentConnections()`     | The networks this computer is connected to: a list, because it can have several adapters. Empty when not connected. |
| `connect({ ssid, password })` | Resolves once connected. Leave out `password` for an open network. See [Connecting](#connecting).                   |
| `disconnect()`                | Leaves the current network, which stays saved. Also resolves when not connected.                                    |
| `deleteConnection({ ssid })`  | Forgets a saved network.                                                                                            |
| `requestLocationPermission()` | Asks the user, and resolves with `{ status }`.                                                                      |
| `init({ iface })`             | Optional. Makes the other functions use only this Wi-Fi interface, such as `en0`, `Wi-Fi` or `wlan0`.               |

### Networks

`scan` and `getCurrentConnections` describe a network the same way on every system. Every key is always there, and `null` means that the system does not say.

```javascript
{
  ssid: 'Home', // '' for a hidden network
  bssid: 'aa:bb:cc:dd:ee:ff',
  mac: 'aa:bb:cc:dd:ee:ff', // the same as bssid, for older code
  channel: 36,
  frequency: 5180, // MHz
  channel_width: 80, // MHz, only on macOS
  signal_level: -53, // dBm, estimated from the quality on Linux
  quality: 94, // %
  security: 'WPA2 WPA3',
  security_flags: ['CCMP'], // ciphers, always empty on macOS
  mode: 'infrastructure'
}
```

- `security` is `'none'` for an open network, `'unknown'`, or one or more of `WEP`, `WPA`, `WPA2`, `WPA3`, `WPA-Enterprise`, `WPA2-Enterprise`, `WPA3-Enterprise` and `OWE`, in this order with spaces between them.
- `mode` is `'infrastructure'` for an ordinary network, `'ad-hoc'`, `'access-point'` when this computer is sharing its own, `'mesh'` or `'unknown'`.

`getCurrentConnections` adds:

- `iface`: the network interface in use
- `tx_rate`: the transmit rate in Mbit/s, `null` on Linux

### Errors

Functions never throw: they reject, or give the callback an error. Its `code` is always one of these.

| `code`                     | Meaning                                                                                                                                                                                                     |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `WIFI_AUTH_FAILED`         | The password was refused, or the network needs one.                                                                                                                                                         |
| `WIFI_NOT_FOUND`           | No network with that name is in range.                                                                                                                                                                      |
| `WIFI_TIMEOUT`             | The network did not answer in time.                                                                                                                                                                         |
| `WIFI_OFF`                 | Wi-Fi is switched off.                                                                                                                                                                                      |
| `WIFI_LOCATION_PERMISSION` | The user has not given Location permission.                                                                                                                                                                 |
| `WIFI_NOT_SAVED`           | `deleteConnection`: there is no saved network with that name.                                                                                                                                               |
| `WIFI_NOT_AVAILABLE`       | There is no Wi-Fi adapter, no interface with the name given to `init`, or the system's Wi-Fi service is missing or not running. Also when automatic configuration is turned off for the adapter in Windows. |
| `WIFI_NOT_SUPPORTED`       | This system, or this kind of network, is not supported.                                                                                                                                                     |
| `WIFI_ACCESS_DENIED`       | The system does not let this user do it.                                                                                                                                                                    |
| `WIFI_INVALID_ARGUMENT`    | The `ssid` or `password` cannot be right, such as a missing `ssid`.                                                                                                                                         |
| `WIFI_FAILED`              | Anything else. The message says what the system reported.                                                                                                                                                   |

### Connecting

On macOS, always give the password of a protected network, even if it is already saved: macOS does not look it up for `connect`. The password is briefly visible to other users logged in to the same Mac, in its list of running programs, because Apple's `networksetup` only takes it that way. This is not so on Windows and Linux.

macOS can take almost a minute to refuse a wrong password, so show that your app is still connecting.

After `disconnect`, macOS does not rejoin that network by itself for a while, the same as when the user leaves it from the Wi-Fi menu. It may join another saved network.

On Windows and Linux:

- If the network is already saved, the saved password is tried first. The one you gave is only used, and saved, if that one is refused.
- A new network is saved once it was joined successfully, so the computer reconnects to it later. Use `deleteConnection` to remove it.
- Enterprise (802.1X) networks only work if they are already saved.

A hidden network has to be saved on the computer before `connect` can join it.

## Coming from node-wifi

The functions have the same names and arguments, so most code works after changing the package name. These differ:

- `init` is optional, and functions reject instead of throwing.
- `security` uses the same words everywhere. Open networks are `'none'`: compare with that, not with `'NONE'` or `'Open'`. Linux says `WPA`, not `WPA1`.
- `security_flags` is always a list of ciphers. On Linux it was an object.
- `mode` is one of the words above, not `'Infra'` or `'Infrastructure'`.
- `bssid` and `mac` are lower case.
- Unknown values are `null`.
- Errors have a `code`. Use that rather than the message.
- The types are included, so remove `@types/node-wifi`. `WiFiNetwork` and the other names in it still exist.
- macOS and Windows need [Location permission](#macos-and-location-permission) to show network names.
- `deleteConnection` works on Windows, and `disconnect` on macOS.

## Supported systems

|                     | macOS                  | Windows               | Linux                        |
| ------------------- | ---------------------- | --------------------- | ---------------------------- |
| Version             | 11 Big Sur or later    | 10 or later           | NetworkManager 1.12 or later |
| Processor           | Apple silicon, Intel   | x64, ARM64            | any                          |
| Works through       | CoreWLAN, networksetup | Native Wifi API       | `nmcli`                      |
| Every function      | ✓                      | ✓                     | ✓                            |
| Location permission | since macOS 14         | since Windows 11 24H2 | not needed                   |

- **Linux:** most desktop distributions have NetworkManager already. On Debian and Ubuntu the package is `network-manager`.
- **Windows Server** only has Wi-Fi support after adding its Wireless LAN Service feature.

Where something is missing, functions reject with `WIFI_NOT_AVAILABLE`.

### What has been tested

- macOS 26 on Apple silicon, with real Wi-Fi
- Windows 11 on x64, with real Wi-Fi
- Ubuntu 24.04 with NetworkManager 1.46, in every CI run, with simulated access points: open, WPA2, WPA3 and 5 GHz

Not tested yet:

- connecting on an Intel Mac or on Windows ARM64, where only loading the package is tested
- Linux with a real Wi-Fi adapter
- WPA3 and 6 GHz networks on macOS and Windows
- Enterprise (802.1X) networks
- joining a hidden network
- Windows 10

If you use one of these, [tell us](https://github.com/dannyboy1717/node-native-wifi/issues) whether it works. [Testing on a real computer](./CONTRIBUTING.md#testing-on-a-real-computer) explains how to check every function at once.

## macOS and Location permission

Since macOS 14 Sonoma, macOS only shows Wi-Fi network names (SSID and BSSID) to apps with Location permission. Your app declares why it needs it and decides when to ask:

1. Add `NSLocationUsageDescription` to the app's `Info.plist`. Its text appears in the macOS dialog.
2. If the app uses the hardened runtime, as notarized apps do, or the App Sandbox, add the `com.apple.security.personal-information.location` entitlement. Without it, macOS shows no dialog and reports no error: the status just stays `'notDetermined'`.
3. Call `wifi.requestLocationPermission()` when it makes sense to the user, then scan.

For example, with electron-builder:

```yaml
mac:
  hardenedRuntime: true
  entitlements: build/entitlements.mac.plist
  entitlementsInherit: build/entitlements.mac.plist
  extendInfo:
    NSLocationUsageDescription: Shows the names of nearby Wi-Fi networks.
```

Keep the entitlements your app already has, and add this one:

```xml
<key>com.apple.security.personal-information.location</key>
<true/>
```

```javascript
const { status } = await wifi.requestLocationPermission();
// 'authorized', 'denied', 'restricted', or 'notDetermined' if macOS showed no
// dialog or the user has not answered within a minute.
// Always 'notRequired' on Linux.
```

macOS asks once. After that, this function resolves with the earlier answer, and the user can change it in System Settings > Privacy & Security > Location Services.

A plain Node.js script uses the permission of the terminal that runs it. Terminal, for example, does not declare a reason for using location, so macOS never asks and names stay hidden.

Without permission, `scan` and `getCurrentConnections` reject with an error whose `code` is `'WIFI_LOCATION_PERMISSION'`. The error also carries:

- `networks`: the results with empty `ssid`, `bssid` and `mac` (channel, frequency, signal and security are still filled in)
- `locationAuthorization`: `{ status, servicesEnabled }`

## Windows and Location permission

Since Windows 11 24H2, Windows only lets an app see Wi-Fi networks if the user allows it to use their location. This affects `scan`, `getCurrentConnections` and `connect`. Your app needs no manifest entry or entitlement, but it should decide when to ask:

```javascript
const { status } = await wifi.requestLocationPermission();
// 'authorized', 'denied', or 'notDetermined' if the user has not answered
// within a minute. 'unknown' if Windows refuses without saying why.
```

Windows asks once. After that, the user can change the answer in Settings > Privacy & security > Location, where "Let desktop apps access your location" must be on. Your app can open that page with the link `ms-settings:privacy-location`.

Without permission, those functions reject with an error whose `code` is `'WIFI_LOCATION_PERMISSION'`, the same as on macOS. Its `networks` is empty, because Windows gives no results at all.

## Bundlers and packaged apps

Vite, webpack and esbuild cannot put a native addon in a bundle. If they bundle this package anyway, functions on macOS and Windows reject with `WIFI_NOT_SUPPORTED`. In an Electron app:

1. Mark `node-native-wifi` as external in the bundler's settings for the main process and its workers.
2. Ship `node-native-wifi` and `node-gyp-build` in the app's `node_modules`.
3. Unpack `.node` files from the asar archive.

With Electron Forge and its Vite plugin, which leaves out `node_modules`:

```javascript
// vite.main.config: a list, because Forge ignores a function here
build: { rollupOptions: { external: ['node-native-wifi'] } }

// forge.config
packagerConfig: { asar: { unpack: '**/*.node' } },
hooks: {
  packageAfterCopy: async (config, buildPath) => {
    for (const name of ['node-native-wifi', 'node-gyp-build']) {
      await fs.promises.cp(
        path.resolve('node_modules', name),
        path.join(buildPath, 'node_modules', name),
        { recursive: true }
      );
    }
  }
}
```

It also works in a worker thread, which keeps slow calls out of the main process.

## Contributing

See [CONTRIBUTING.md](./CONTRIBUTING.md).

## License

[MIT](./LICENSE). Based on [node-wifi](https://github.com/friedrith/node-wifi) by Thibault Friedrich and its contributors.
