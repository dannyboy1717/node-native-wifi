// Runs every function against real Wi-Fi hardware: node scripts/device-test.js
//
//   --read-only   only scan and read the current connection
//   --no-request  do not ask macOS or Windows for Location permission
//
// Writes device-test-report.json. The report holds counts and settings, never
// network names, BSSIDs or passwords.

const fs = require('fs');
const os = require('os');
const path = require('path');
const readline = require('readline');
const { Writable } = require('stream');
const { execFile } = require('child_process');

const wifi = require('../src/wifi');

const REPORT = path.resolve(__dirname, '../device-test-report.json');
const MISSING_SSID = 'node-wifi-device-test-missing';
const LOCATION_ERROR = 'WIFI_LOCATION_PERMISSION';

const isMac = process.platform === 'darwin';
const isWindows = process.platform === 'win32';
const readOnly = process.argv.includes('--read-only');
const noRequest = process.argv.includes('--no-request');

const secrets = [];
const steps = [];
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

const scrub = text =>
  secrets
    .filter(Boolean)
    .reduce((out, secret) => out.split(secret).join('<hidden>'), String(text))
    .replace(/([0-9a-f]{2}:){5}[0-9a-f]{2}/gi, '<bssid>');

const ask = (question, { hidden = false } = {}) =>
  new Promise((resolve, reject) => {
    let muted = false;
    const output = new Writable({
      write(chunk, encoding, done) {
        if (!muted) process.stdout.write(chunk, encoding);
        done();
      }
    });
    const rl = readline.createInterface({
      input: process.stdin,
      output,
      terminal: Boolean(process.stdin.isTTY)
    });
    let answered = false;
    rl.on('close', () => {
      if (!answered) reject(new Error('Cancelled'));
    });
    rl.question(question, answer => {
      answered = true;
      rl.close();
      if (hidden) process.stdout.write('\n');
      resolve(answer);
    });
    muted = hidden;
  });

const summarize = networks => {
  const unique = values => [...new Set(values)].sort();
  const signals = networks.map(net => net.signal_level);
  return {
    total: networks.length,
    withSsid: networks.filter(net => net.ssid).length,
    withBssid: networks.filter(net => net.bssid).length,
    withoutFrequency: networks.filter(net => !net.frequency).length,
    channels: unique(networks.map(net => net.channel)).sort((a, b) => a - b),
    security: unique(networks.map(net => net.security)),
    signal: signals.length
      ? [Math.min(...signals), Math.max(...signals)]
      : undefined
  };
};

// Runs one step and records it. `check` returns a problem as text, or nothing.
const step = async (name, run, check = () => undefined) => {
  const started = Date.now();
  const record = { name };
  try {
    record.result = await run();
    record.problem = check(record.result);
  } catch (error) {
    record.problem = scrub(error.message.split('\n')[0]);
    record.code = error.code;
    if (error.networks) record.redacted = summarize(error.networks);
    if (error.locationAuthorization) {
      record.location = error.locationAuthorization;
    }
  }
  record.ok = !record.problem;
  record.ms = Date.now() - started;
  steps.push(record);
  console.log(`${record.ok ? 'PASS' : 'FAIL'}  ${name}`);
  if (record.problem) console.log(`      ${record.problem}`);
  return record;
};

// Hidden names still prove there is a connection, so they count as one here.
const countConnections = () =>
  wifi.getCurrentConnections().then(
    connections => connections.length,
    error => {
      if (error.code === LOCATION_ERROR && error.networks) {
        return error.networks.length;
      }
      throw error;
    }
  );

const waitForConnection = async (connected, seconds) => {
  const deadline = Date.now() + seconds * 1000;
  for (;;) {
    if ((await countConnections()) > 0 === connected) return true;
    if (Date.now() > deadline) return false;
    await sleep(500);
  }
};

const networksetup = (...args) =>
  new Promise((resolve, reject) => {
    execFile('/usr/sbin/networksetup', args, error =>
      error ? reject(error) : resolve()
    );
  });

// Last resort: switching Wi-Fi off and on makes macOS join a saved network.
const restoreConnection = async () => {
  if (await waitForConnection(true, 5)) return true;
  if (!isMac) return false;
  console.log('Not connected. Switching Wi-Fi off and on to rejoin...');
  const iface = require('../src/utils/native')
    .getNative()
    .defaultInterfaceName();
  await networksetup('-setairportpower', iface, 'off');
  await sleep(2000);
  await networksetup('-setairportpower', iface, 'on');
  return waitForConnection(true, 30);
};

const testNames = async () => {
  await step(
    'scan',
    () => wifi.scan().then(summarize),
    result => (result.total === 0 ? 'No networks found' : undefined)
  );
  await step(
    'getCurrentConnections',
    () => wifi.getCurrentConnections().then(summarize),
    result => (result.total === 0 ? 'Not connected to Wi-Fi' : undefined)
  );
};

const testLocation = async () => {
  const { getNative } = require('../src/utils/native');
  await step('location status before', () =>
    isMac ? getNative().locationAuthorization() : getNative().wifiAccess()
  );
  if (noRequest) return;

  console.log(
    `\nAsking ${isMac ? 'macOS' : 'Windows'} for Location permission. If a dialog appears, allow it.` +
      '\nWaiting up to 60 seconds...'
  );
  await step(
    'location request',
    () => wifi.requestLocationPermission(),
    result =>
      result.status === 'authorized' ? undefined : `Status: ${result.status}`
  );
};

const testConnection = async () => {
  console.log(
    '\nThe next part disconnects this computer from Wi-Fi for a few seconds,' +
      '\nthen joins the network you name. It needs that network name and password.'
  );
  const answer = await ask('Run it? [y/N] ');
  if (!/^y(es)?$/i.test(answer.trim())) {
    steps.push({ name: 'connection tests', skipped: true });
    return;
  }
  const ssid = await ask('Network name (SSID): ');
  const password = await ask('Password (not shown, empty if open): ', {
    hidden: true
  });
  if (!ssid) throw new Error('A network name is needed');
  secrets.push(password, ssid);

  const onInterrupt = () => {
    console.log('\nStopping. Reconnecting first...');
    const quit = () => process.exit(130);
    restoreConnection().then(quit, quit);
  };
  process.on('SIGINT', onInterrupt);
  try {
    await step(
      'disconnect',
      async () => {
        await wifi.disconnect();
        return { disconnected: await waitForConnection(false, 5) };
      },
      result =>
        result.disconnected ? undefined : 'Still connected after 5 seconds'
    );
    await step(
      'connect',
      async () => {
        await wifi.connect(password ? { ssid, password } : { ssid });
        return { connected: await waitForConnection(true, 20) };
      },
      result =>
        result.connected ? undefined : 'Not connected after 20 seconds'
    );
  } finally {
    const restored = await restoreConnection().catch(() => false);
    steps.push({ name: 'connection restored', ok: restored });
    process.removeListener('SIGINT', onInterrupt);
    console.log(
      restored
        ? 'Wi-Fi is connected.'
        : 'Wi-Fi is NOT connected. Please rejoin from the Wi-Fi menu.'
    );
  }
};

const runTests = async () => {
  if (isMac || isWindows) await testLocation();
  console.log('');
  await testNames();
  await step('deleteConnection on an unknown network', async () => {
    try {
      await wifi.deleteConnection({ ssid: MISSING_SSID });
    } catch (error) {
      if (error.message.includes('not available for this OS')) throw error;
      return { rejected: true };
    }
    throw new Error('Resolved, but should have failed');
  });
  if (!readOnly) await testConnection();
};

const saveReport = () => {
  const report = {
    date: new Date().toISOString(),
    platform: process.platform,
    release: os.release(),
    arch: process.arch,
    node: process.version,
    launchedBy: process.env.__CFBundleIdentifier,
    steps
  };
  fs.writeFileSync(REPORT, `${JSON.stringify(report, null, 2)}\n`);
  console.log(`\nReport saved to ${REPORT}`);
};

const main = async () => {
  const launchedBy = process.env.__CFBundleIdentifier;
  if (isMac && !readOnly && /anthropic|claude/i.test(launchedBy || '')) {
    throw new Error(
      'Run this from the Terminal app, not from inside Claude: macOS gives ' +
        'Location permission to the app that started Node, and this test ' +
        'disconnects Wi-Fi.'
    );
  }

  wifi.init({ iface: process.env.WIFI_IFACE || null });

  // Saved whatever happens, so a run stopped at a prompt still leaves a report.
  try {
    await runTests();
  } finally {
    saveReport();
  }
};

main().catch(error => {
  console.error(scrub(error.message));
  process.exitCode = 1;
});
