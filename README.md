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

// Initialize wifi module
// Absolutely necessary even to set interface to null
wifi.init({
  iface: null // network interface, choose a random wifi interface if set to null
});

// Scan networks
// On macOS and Windows 11, this needs Location permission: see "macOS and Location permission" and "Windows and Location permission"
wifi.scan((error, networks) => {
  if (error) {
    console.log(error);
  } else {
    console.log(networks);
    /*
        networks = [
            {
              ssid: '...',
              bssid: '...',
              mac: '...', // equals to bssid (for retrocompatibility)
              channel: <number>,
              frequency: <number>, // in MHz
              signal_level: <number>, // in dB
              quality: <number>, // same as signal level but in %
              security: 'WPA WPA2' // 'NONE' for open networks ('none' on Linux)
              security_flags: '...' // encryption protocols (format currently depending of the OS)
              mode: '...' // network mode like Infra (format currently depending of the OS)
            },
            ...
        ];
        */
  }
});

// Connect to a network
wifi.connect({ ssid: 'ssid', password: 'password' }, error => {
  if (error) {
    console.log(error);
  } else {
    console.log('Connected');
  }
});

// Disconnect from a network
wifi.disconnect(error => {
  if (error) {
    console.log(error);
  } else {
    console.log('Disconnected');
  }
});

// Delete a saved network
wifi.deleteConnection({ ssid: 'ssid' }, error => {
  if (error) {
    console.log(error);
  } else {
    console.log('Deleted');
  }
});

// List the current wifi connections
wifi.getCurrentConnections((error, currentConnections) => {
  if (error) {
    console.log(error);
  } else {
    console.log(currentConnections);
    /*
    // you may have several connections
    [
        {
            iface: '...', // network interface used for the connection
            ssid: '...',
            bssid: '...',
            mac: '...', // equals to bssid (for retrocompatibility)
            channel: <number>,
            frequency: <number>, // in MHz
            signal_level: <number>, // in dB
            quality: <number>, // same as signal level but in %
            security: '...' //
            security_flags: '...' // encryption protocols (format currently depending of the OS)
            mode: '...' // network mode like Infra (format currently depending of the OS)
        }
    ]
    */
  }
});

// All functions also return promise if there is no callback given
wifi
  .scan()
  .then(networks => {
    // networks
  })
  .catch(error => {
    // error
  });
```


## Platforms compatibility

This project is tested with operating systems:

- macOS Catalina 10.15.5
- macOS Big Sur 11.5.1
- linux Ubuntu 18.04.3 LTS

> Do not hesitate to create a pull request to add the OS you are using.

## Dependencies

Linux:

- network-manager (nmcli)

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

### Connecting

`connect` resolves once the computer has joined the network, and rejects if it could not. The error's `code` is `'WIFI_AUTH_FAILED'` when the password was refused.

On macOS, always give the password of a protected network, even if it is already saved: macOS does not look it up for `connect`.

After `disconnect`, macOS does not rejoin that network by itself for a while, the same as when the user leaves it from the Wi-Fi menu. It may join another saved network.

On Windows and Linux:

- If the network is already saved, the saved password is tried first. The one you gave is only used, and saved, if that one is refused.
- A new network is saved once it was joined successfully, so the computer reconnects to it later. Use `deleteConnection` to remove it.
- Enterprise (802.1X) networks only work if they are already saved.

`code` is `'WIFI_NOT_AVAILABLE'` when the system's Wi-Fi service is missing or not running, or when automatic configuration is turned off for the Wi-Fi adapter in Windows.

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
- [ ] harmonize security flags and modes
- [ ] install commitizen
- [ ] use xml to stabilize parsers
