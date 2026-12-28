// Runs every function against real Wi-Fi hardware: node scripts/device-test.js
//
//   --read-only   only scan and read the current connection
//   --no-request  do not ask macOS or Windows for Location permission
//   --denied      check the errors when Location is denied; changes nothing
//   --strict      exit with an error when a check fails
//
// CI also puts it in a folder with the packed package, to test that on other
// computers: see scripts/bundle-device-test.js.
//
// Saves a report that holds counts and settings, never network names, BSSIDs
// or passwords.

const fs = require('fs');
const os = require('os');
const path = require('path');
const readline = require('readline');
const { Writable } = require('stream');
const { execFile } = require('child_process');

// In the folder from CI the package is installed; here it is this repository.
const inRepository = fs.existsSync(path.join(__dirname, '../src/wifi.js'));
const bundle = inRepository
  ? {}
  : require(path.join(__dirname, 'package.json'));
const root = inRepository
  ? path.join(__dirname, '..')
  : path.join(__dirname, 'node_modules', Object.keys(bundle.dependencies)[0]);
const reportFolder = inRepository ? root : __dirname;

const wifi = require(root);
const { getNative } = require(path.join(root, 'src/utils/native'));

const MISSING_SSID = 'node-wifi-device-test-missing';
const WRONG_PASSWORD = 'node-wifi-wrong-password';
const LOCATION_ERROR = 'WIFI_LOCATION_PERMISSION';
// Windows 11 24H2, the first version that asks for Location permission
const WINDOWS_WITH_LOCATION = 26100;

const isMac = process.platform === 'darwin';
const isWindows = process.platform === 'win32';
const readOnly = process.argv.includes('--read-only');
const noRequest = process.argv.includes('--no-request');
const denied = process.argv.includes('--denied');
const strict = process.argv.includes('--strict');

const secrets = [];
const steps = [];
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

const scrub = text =>
  secrets
    .filter(Boolean)
    .reduce((out, secret) => out.split(secret).join('<hidden>'), String(text))
    .replace(/([0-9a-f]{2}:){5}[0-9a-f]{2}/gi, '<bssid>');

// Answers can be piped in, one per line, for a run without a person.
let pipedAnswers;
const nextPipedAnswer = () => {
  pipedAnswers ??= fs.readFileSync(0, 'utf8').split('\n');
  if (pipedAnswers.length === 0) throw new Error('Cancelled');
  return pipedAnswers.shift();
};

const ask = async (question, { hidden = false } = {}) => {
  if (!process.stdin.isTTY) {
    console.log(question);
    return nextPipedAnswer();
  }
  return new Promise((resolve, reject) => {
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
      terminal: true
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
};

const confirm = async question =>
  /^y(es)?$/i.test((await ask(`${question} [y/N] `)).trim());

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

// Written after every step, so that even a crash leaves a report.
const started = new Date().toISOString();
const reportFile = path.join(
  reportFolder,
  `device-test-report-${started.slice(0, 19).replace(/\D/g, '-')}.json`
);
const writeReport = finished => {
  const report = {
    date: started,
    finished,
    build: bundle.build || 'source',
    options: process.argv.slice(2),
    platform: process.platform,
    release: os.release(),
    arch: process.arch,
    node: process.version,
    launchedBy: process.env.__CFBundleIdentifier,
    steps
  };
  fs.writeFileSync(reportFile, `${JSON.stringify(report, null, 2)}\n`);
};

// Runs one step and records it. `check` returns a problem as text, or nothing.
const step = async (name, run, check = () => undefined) => {
  const startTime = Date.now();
  const record = { name };
  steps.push(record);
  writeReport(false);
  try {
    record.result = await run();
    record.problem = check(record.result);
  } catch (error) {
    record.problem = scrub(error.message.split('\n')[0]);
    record.message = scrub(error.message);
    record.code = error.code;
    if (error.networks) record.redacted = summarize(error.networks);
    if (error.locationAuthorization) {
      record.location = error.locationAuthorization;
    }
  }
  record.ok = !record.problem;
  record.ms = Date.now() - startTime;
  writeReport(false);
  console.log(`${record.ok ? 'PASS' : 'FAIL'}  ${name}`);
  if (record.problem) console.log(`      ${record.problem}`);
  if (record.result && record.result.note) {
    console.log(`      ${record.result.note}`);
  }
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

// Makes macOS join a saved network by itself.
const restartWifi = async () => {
  const iface = getNative().defaultInterfaceName();
  await networksetup('-setairportpower', iface, 'off');
  await sleep(2000);
  await networksetup('-setairportpower', iface, 'on');
  return waitForConnection(true, 30);
};

const restoreConnection = async () => {
  if (await waitForConnection(true, 5)) return true;
  if (!isMac) return false;
  console.log('Not connected. Switching Wi-Fi off and on to rejoin...');
  return restartWifi();
};

// Passes only if the call says that Location permission is missing.
const expectHidden = (name, call) =>
  step(
    `${name} explains that Location is not allowed`,
    () =>
      call().then(
        () => ({ code: 'none, it worked' }),
        error => ({
          code: error.code,
          status: (error.locationAuthorization || {}).status,
          networks: summarize(error.networks || [])
        })
      ),
    ({ code }) =>
      code === LOCATION_ERROR ? undefined : `Expected that, got: ${code}`
  );

const testNames = async namesHidden => {
  if (namesHidden) {
    await expectHidden('scan', () => wifi.scan());
    await expectHidden('getCurrentConnections', () =>
      wifi.getCurrentConnections()
    );
    return;
  }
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

const testMissingNetwork = () =>
  step(
    'connecting to a network that is not there',
    () =>
      wifi.connect({ ssid: MISSING_SSID, password: WRONG_PASSWORD }).then(
        () => ({ code: 'none, it worked' }),
        ({ code, message }) => ({ code, message: scrub(message) })
      ),
    ({ code }) =>
      code === 'WIFI_NOT_FOUND' ? undefined : `Expected that, got: ${code}`
  );

const testUnknownNetwork = () =>
  step('deleteConnection on an unknown network', async () => {
    try {
      await wifi.deleteConnection({ ssid: MISSING_SSID });
    } catch (error) {
      if (error.code !== 'WIFI_NOT_SAVED') throw error;
      return { rejected: true };
    }
    throw new Error('Resolved, but should have failed');
  });

// Resolves with whether network names stay hidden.
const testLocation = async () => {
  await step('location status before', async () => {
    const status = isMac
      ? (await getNative().locationAuthorization()).status
      : await getNative().wifiAccess();
    return { status, note: `Status: ${status}` };
  });
  if (noRequest) return false;

  if (!denied) {
    console.log(
      `\nAsking ${isMac ? 'macOS' : 'Windows'} for Location permission. If a dialog appears, allow it.` +
        '\nWaiting up to 60 seconds...'
    );
  }
  const { result = {} } = await step(
    'location request',
    async () => {
      const { status } = await wifi.requestLocationPermission();
      const note =
        isMac && status === 'notDetermined'
          ? 'macOS showed no dialog. That is normal in Terminal: names stay hidden.'
          : undefined;
      return { status, note };
    },
    ({ status, note }) => {
      const wanted = denied ? 'denied' : 'authorized';
      return status === wanted || note ? undefined : `Status: ${status}`;
    }
  );
  return denied || Boolean(result.note);
};

// The names in use, or none when they are hidden.
const connectedNames = () =>
  wifi.getCurrentConnections().then(
    connections => connections.map(({ ssid }) => ssid),
    () => []
  );

const join = (name, accessPoint) =>
  step(
    name,
    async () => {
      await wifi.connect(accessPoint);
      const connected = await waitForConnection(true, 20);
      const names = await connectedNames();
      return {
        connected,
        rightNetwork: names.length
          ? names.includes(accessPoint.ssid)
          : 'name hidden'
      };
    },
    ({ connected, rightNetwork }) => {
      if (!connected) return 'Not connected after 20 seconds';
      return rightNetwork ? undefined : 'Connected to another network';
    }
  );

const leave = name =>
  step(
    name,
    async () => {
      await wifi.disconnect();
      return { disconnected: await waitForConnection(false, 5) };
    },
    ({ disconnected }) =>
      disconnected ? undefined : 'Still connected after 5 seconds'
  );

// Forgets the network, so it is joined and saved as a new one.
const testAsNewNetwork = async ({ ssid, password }) => {
  await step('deleteConnection on this network', () =>
    wifi.deleteConnection({ ssid }).then(
      () => ({ deleted: true }),
      error => {
        // Nothing to forget is fine. Other failures are not.
        if (error.code === 'WIFI_NOT_SAVED') {
          return { deleted: false, note: 'It was not saved.' };
        }
        throw error;
      }
    )
  );
  if (!password) return;
  await step(
    'a wrong password for a new network is refused',
    () =>
      wifi.connect({ ssid, password: WRONG_PASSWORD }).then(
        () => ({ refused: false }),
        error => ({
          refused: true,
          code: error.code,
          message: scrub(error.message)
        })
      ),
    ({ refused, code }) => {
      if (!refused) return 'It was accepted';
      return code === 'WIFI_AUTH_FAILED'
        ? undefined
        : `Expected the code WIFI_AUTH_FAILED, got: ${code}`;
    }
  );
  await step('a refused password is not saved', () =>
    wifi.deleteConnection({ ssid }).then(
      () => {
        throw new Error('It was saved');
      },
      error => ({ message: scrub(error.message) })
    )
  );
};

// Systems may refuse the wrong password or use the saved one instead. Either
// is fine, as long as the saved one works afterwards.
const testSavedPassword = async ({ ssid, password }) => {
  // connect() always needs the password on macOS, so there it is macOS that
  // has to use the saved one.
  const useSaved = name =>
    isMac
      ? step(
          `${name} (Wi-Fi off and on)`,
          async () => ({ connected: await restartWifi() }),
          ({ connected }) =>
            connected ? undefined : 'macOS did not rejoin within 30 seconds'
        )
      : join(name, { ssid });

  // Not on macOS: it does not rejoin a network that an app disconnected from.
  if (!isMac) await leave('disconnect again');
  const before = await useSaved('a saved network needs no password');
  if (!password) return;

  if (!isMac) await leave('disconnect before a wrong password');
  await step('a wrong password for a saved network', () =>
    wifi.connect({ ssid, password: WRONG_PASSWORD }).then(
      () => ({ outcome: 'connected' }),
      error => ({
        outcome: 'refused',
        code: error.code,
        message: scrub(error.message)
      })
    )
  );
  if (!isMac) {
    await wifi.disconnect().catch(() => {});
    await waitForConnection(false, 5);
  }
  if (before.ok) {
    await useSaved('the saved password still works after that');
  }
};

const askForNetwork = async original => {
  console.log(
    '\nThe next part disconnects this computer from Wi-Fi several times and' +
      '\njoins the network you name, once with a wrong password on purpose. It' +
      '\ntakes about two minutes and ends connected again. You need the name and' +
      '\npassword of a network in range.\n'
  );
  if (!(await confirm('Run it?'))) return null;

  const suggestion = original ? ` [${original}]` : '';
  const ssid = (await ask(`Network name (SSID)${suggestion}: `)) || original;
  if (!ssid) throw new Error('A network name is needed');
  const password = await ask('Password (not shown, empty if open): ', {
    hidden: true
  });
  secrets.push(password, ssid);

  console.log(
    '\nIt can also forget this network first, to test joining it as a new one.' +
      '\nThat resets any settings you changed for it' +
      (isMac
        ? ', and can make your other Apple\ndevices forget it too. Only do this with a network you do not mind losing.'
        : '. The test saves it again.')
  );
  const forget = await confirm('Forget it first?');
  return { ssid, password, forget };
};

const testConnection = async () => {
  const [original] = await connectedNames();
  secrets.push(original);
  const answers = await askForNetwork(original);
  if (!answers) {
    steps.push({ name: 'connection tests', skipped: true });
    return;
  }
  const { ssid, password, forget } = answers;
  const network = password ? { ssid, password } : { ssid };

  const restore = async () => {
    // Joining with the right password also repairs a saved one, in case the
    // wrong password replaced it.
    await wifi.connect(network).catch(() => {});
    if (original && original !== ssid) {
      await wifi.connect({ ssid: original }).catch(() => {});
    }
    return restoreConnection();
  };
  const onInterrupt = () => {
    console.log('\nStopping. Reconnecting first...');
    const quit = () => process.exit(130);
    restore().then(quit, quit);
  };
  process.once('SIGINT', onInterrupt);
  console.log('');
  try {
    await leave('disconnect');
    await testMissingNetwork();
    if (forget) await testAsNewNetwork(network);
    else steps.push({ name: 'joining as a new network', skipped: true });
    await join('connect', network);
    await testSavedPassword(network);
  } finally {
    const restored = await restore().catch(() => false);
    steps.push({ name: 'connection restored', ok: restored });
    process.removeListener('SIGINT', onInterrupt);
    console.log(
      restored
        ? 'Wi-Fi is connected.'
        : 'Wi-Fi is NOT connected. Please rejoin from the Wi-Fi menu.'
    );
  }
};

// Changes nothing: it only asks for a network that does not exist.
const testDenied = async () => {
  await testLocation();
  await testNames(true);
  if (isWindows) {
    await expectHidden('connect', () =>
      wifi.connect({ ssid: MISSING_SSID, password: WRONG_PASSWORD })
    );
  }
  await testUnknownNetwork();
};

const runTests = async () => {
  if (denied) return testDenied();
  const namesHidden = isMac || isWindows ? await testLocation() : false;
  console.log('');
  await testNames(namesHidden);
  await testUnknownNetwork();
  if (!readOnly) await testConnection();
};

const saveReport = () => {
  writeReport(true);

  const failed = steps.filter(({ ok }) => ok === false).length;
  console.log(
    failed ? `\n${failed} checks failed.` : '\nEvery check that ran passed.'
  );
  console.log(`Report saved to ${reportFile}`);
  if (strict && failed) process.exitCode = 1;
};

const main = async () => {
  const launchedBy = process.env.__CFBundleIdentifier;
  if (
    isMac &&
    !readOnly &&
    !denied &&
    /anthropic|claude/i.test(launchedBy || '')
  ) {
    throw new Error(
      'Run this from the Terminal app, not from inside Claude: macOS gives ' +
        'Location permission to the app that started Node, and this test ' +
        'disconnects Wi-Fi.'
    );
  }

  if (denied && !isMac && !isWindows) {
    throw new Error('Only macOS and Windows ask for Location permission.');
  }
  if (isWindows && Number(os.release().split('.')[2]) < WINDOWS_WITH_LOCATION) {
    console.log(
      'This Windows version does not ask for Location permission. Only 11 24H2' +
        ' and later do.\n'
    );
  }

  wifi.init({ iface: process.env.WIFI_IFACE });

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
