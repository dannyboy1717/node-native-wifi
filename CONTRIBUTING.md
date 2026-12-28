# Contributing

Thank you for helping. Bug reports from real computers are as useful as code, because Wi-Fi depends so much on the system and the adapter.

## Reporting a problem

[Open an issue](https://github.com/dannyboy1717/node-native-wifi/issues) with the version of the package, your operating system and its version, what you did, and the error's `code` and message. If you can, run the [device test](#testing-on-a-real-computer) and attach its report.

## Changing the code

- For a large change, open an issue first to agree on it.
- Every function has to behave the same on macOS, Windows and Linux: the same results, in the shape made by `src/utils/network.js`, and the same error codes, from `src/utils/errors.js`. If you change either, update `index.d.ts` and the README too.
- Add a test for what you fix or add.
- Before opening a pull request, run:

```bash
npm install
npm test
npm run test:types
npm run lint
npm run format:fix
```

- Write commit messages as [conventional commits](https://www.conventionalcommits.org), such as `fix(linux): find renamed connections`.

## How it is organized

- `src/wifi.js` is what apps use. It checks the arguments and calls `src/macOS`, `src/windows` or `src/linux`.
- `src/utils` has what they share.
- `native/src` has the addons. They only pass on what the system says: decisions are made in JavaScript.
- `scripts` has tools for development. None of them are in the package.

## Tests

`npm test` works on any computer: it does not use Wi-Fi.

If you fix a bug in reading the output of `nmcli`, add that output as a test. `node scripts/scan.js > file.log` on Linux saves it; look at `src/linux/__logs__` for examples.

CI also runs the Linux functions through the real `nmcli`, against simulated access points. To do the same on a throwaway Ubuntu virtual machine, run `sudo scripts/simulated-wifi/setup.sh` and then `sudo LANG=de_DE.UTF-8 LANGUAGE=de node scripts/simulated-wifi/run.js` (it checks that a German desktop works too). Never use a computer you need: it changes the network setup.

## Testing on a real computer

Every CI run has a `device-test` artifact: a folder with the packed package and a test that runs every function against real Wi-Fi. Unzip it and follow its `README.txt`. To test your working copy instead, run `node scripts/device-test.js`. It disconnects Wi-Fi several times. Its report holds no network names, addresses or passwords.

## Native addons

The macOS addon is in `native/src/mac_wifi_addon.mm` and the Windows one in `native/src/windows/`. Each is built on its own system, with the Xcode command line tools or the Visual Studio C++ tools (including the ARM64 ones):

- `npm run build:native` builds it for your computer, to work on it. This build is used first when there is one.
- `npm run prebuilds` builds the binaries that go in the package, for every processor type of that system.

`npm pack` refuses to run unless all of them are there, so CI builds the package: download it from a run's artifacts.

## Releases

Versions follow [semantic versioning](https://semver.org). Add what users will notice to `CHANGELOG.md` in the same pull request.

For maintainers:

1. Set the version with `npm version 1.2.3 --no-git-tag-version`, add its date to `CHANGELOG.md`, and commit both.
2. Tag that commit `v1.2.3` and push the tag. `.github/workflows/release.yml` runs every test and then stages the tested package on npm.
3. Approve it on npmjs.com, or with `npm stage approve`. It is not public before that. Versions such as `1.2.3-beta.1` get the `beta` tag, so that a plain `npm install` does not pick them.
