# Changelog

This project follows [semantic versioning](https://semver.org).

## 1.0.0-beta.2 (not released yet)

- macOS: `scan` waits up to ten seconds when macOS is using the Wi-Fi hardware, such as right after the user allows Location. It used to reject with `WIFI_FAILED`.
- The README explains how to use the package with a bundler and in a packaged Electron app.

## 1.0.0-beta.1 (2026-12-28)

The first version of node-native-wifi, based on node-wifi 2.0.16. For older versions, see the [changelog of node-wifi](https://github.com/friedrith/node-wifi/blob/master/CHANGELOG.md). The README lists [what to change when coming from it](./README.md#coming-from-node-wifi).

### New

- Native addons for macOS and Windows, included ready-built. They replace the `airport` command, which macOS no longer has, and `netsh`, whose output depends on the language of Windows.
- The same results and error codes on every system.
- `requestLocationPermission`, for the permission that macOS 14 and Windows 11 24H2 need to show network names.
- `disconnect` on macOS and `deleteConnection` on Windows.
- TypeScript types.
- `init` is optional, and `import { scan } from 'node-native-wifi'` works.

### Fixed

- `connect` waits until the computer has joined the network, and rejects when it could not.
- A wrong password never replaces a saved one that works on Windows and Linux, and is not saved.
- Linux works on desktops in any language, and with any characters in a network name.
- Passwords are kept out of error messages and, on Windows and Linux, out of the list of running programs.
- Open networks can be joined without a password.

### Removed

- The `wifi` command.
- Support for Node.js before 18.
