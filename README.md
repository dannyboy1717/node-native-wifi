<div align="center">
<p>
<img src="https://raw.githubusercontent.com/friedrith/assets/master/node-wifi/logo.png" alt="node-wifi" />
<br>
<br>
<img src="https://img.shields.io/github/workflow/status/friedrith/node-wifi/build" alt="build" />
<img src="https://img.shields.io/bundlephobia/min/node-wifi" alt="size" >
<img src="https://img.shields.io/npm/v/node-wifi?color=green&label=npm%20package" alt= "version">
</p>
</div>

> We think about switching to ES Modules only for next major release. We would like to have your opinion on this. Please consider leave a comment in the [discussion thread](https://github.com/friedrith/node-wifi/discussions/170).

**I am looking for maintainers who could help me to handle all improvements and
bug fixes about this project because the hardware/os dependencies make it quite
hard to test.**

The node-wifi module allows macOS, windows and linux users to interact with surrounding wifi networks through various methods. These methods include scanning for wifi access points and connecting to these access points.

<div align="center">

| Features                      | Linux | Mac | Windows |
| ----------------------------- | ----- | --- | ------- |
| Connect                       | ✓     | ✓   | ✓       |
| Scan                          | ✓     | ✓   | ✓       |
| List current wifi connections | ✓     | ✓   | ✓       |
| Disconnect                    | ✓     | ✓   | ✓       |
| Delete connection information | ✓     | ✓   | ✓       |

</div>

We wish to be clear in saying that this module is inspired from [node-wifi-control](https://github.com/msolters/wifi-control-node) but with some slight modifications to certain functions such as the various OS-specific parsers for terminal output as we noticed that these parsers did not work well on certain operating systems.

> As everything with hardware dependencies, weird behaviors may happen depending of your configuration. You should never hesitate to notify us about a specificity of your OS/Hardware/Wifi card/whatever.

---

## Install

```bash
# Use as a module
npm install node-native-wifi
```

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
- macOS and Windows need [Location permission](#macos-and-location-permission) to show network names.
- `deleteConnection` works on Windows, and `disconnect` on macOS.

## Platforms compatibility

This project is tested with operating systems:

- macOS Catalina 10.15.5
- macOS Big Sur 11.5.1
- linux Ubuntu 18.04.3 LTS

> Do not hesitate to create a pull request to add the OS you are using.

## Dependencies

Linux:

- NetworkManager 1.12 or later (`nmcli`)

Windows:

- the Native Wifi API, through a native addon included ready-built for x64 and ARM64

Windows Server only has Wi-Fi support after adding its Wireless LAN Service feature. Without it, every function rejects with an error.

MacOS (11 Big Sur or later):

- CoreWLAN, through a native addon included ready-built for Apple silicon and Intel, for `scan` and `getCurrentConnections`
- networksetup, for `connect` and `deleteConnection`

### macOS and Location permission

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

### Windows and Location permission

Since Windows 11 24H2, Windows only lets an app see Wi-Fi networks if the user allows it to use their location. This affects `scan`, `getCurrentConnections` and `connect`. Your app needs no manifest entry or entitlement, but it should decide when to ask:

```javascript
const { status } = await wifi.requestLocationPermission();
// 'authorized', 'denied', or 'notDetermined' if the user has not answered
// within a minute. 'unknown' if Windows refuses without saying why.
```

Windows asks once. After that, the user can change the answer in Settings > Privacy & security > Location, where "Let desktop apps access your location" must be on. Your app can open that page with the link `ms-settings:privacy-location`.

Without permission, those functions reject with an error whose `code` is `'WIFI_LOCATION_PERMISSION'`, the same as on macOS. Its `networks` is empty, because Windows gives no results at all.

## Contribute

Please read [development guidelines](./CONTRIBUTING.md) before proposing a pull request.

## Roadmap

- [x] add conventional commits
- [x] plug to travis
- [x] add github templates
- [x] add eslint
- [x] add prettier
- [x] switch to MIT license
- [x] generate changelog and release note
- [x] stdout how to reproduce bug
- [x] use github actions
- [ ] add unit tests (in progress)
- [ ] rewrite the library using ES7 (in progress)
- [x] harmonize security flags and modes
- [ ] install commitizen
- [ ] use xml to stabilize parsers
