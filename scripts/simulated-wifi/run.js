// Runs every function against the access points from setup.sh, through the real
// nmcli and NetworkManager, as on a desktop set to German:
// sudo LANG=de_DE.UTF-8 LANGUAGE=de node scripts/simulated-wifi/run.js
// With --wifi-off it only tests that, and breaks the simulation.

const assert = require('assert');
const fs = require('fs');
const { execFileSync, spawnSync } = require('child_process');
const { inspect } = require('util');
const { command } = require('../../src/linux/access-points');
const english = require('../../src/env');
const wifi = require('../../src/wifi');

const PASSWORD = 'correct horse & "battery"';
const HOME = 'Sim: Home \\ 5';
const OPEN = 'Sim Café';
const WPA3 = 'Sim WPA3';
const WPA_MIXED = 'Sim 5GHz';

const inCI = Boolean(process.env.GITHUB_ACTIONS);
const nmcli = (...args) =>
  execFileSync('nmcli', args, {
    encoding: 'utf8',
    stdio: 'pipe',
    env: english
  });

// Shown on the run's summary page as well as in the log
const annotate = (level, title, text) => {
  console.log(`${title}\n${text}\n`);
  if (!inCI) return;
  const escaped = text
    .replace(/%/g, '%25')
    .replace(/\r/g, '%0D')
    .replace(/\n/g, '%0A');
  console.log(`::${level} title=${title}::${escaped}`);
};

const results = [];
const step = async (name, run) => {
  const started = Date.now();
  let failure = null;
  try {
    await run();
  } catch (error) {
    failure = error;
    process.exitCode = 1;
  }
  const seconds = ((Date.now() - started) / 1000).toFixed(1);
  results.push(
    `${failure ? 'FAIL' : 'PASS'} ${name} (${seconds}s)` +
      (failure ? `\n  ${failure.code || ''} ${failure.message}` : '')
  );
  console.log(results[results.length - 1]);
};

const savedNames = () =>
  nmcli('--terse', '--fields', 'NAME,TYPE', 'connection', 'show')
    .split('\n')
    .filter(line => line.endsWith(':802-11-wireless'));

const connectedTo = async () =>
  (await wifi.getCurrentConnections()).map(({ ssid }) => ssid);

// Every command line on this computer, as any user can read them.
const commandLines = () =>
  fs
    .readdirSync('/proc')
    .filter(name => /^\d+$/.test(name))
    .map(pid => {
      try {
        return fs.readFileSync(`/proc/${pid}/cmdline`, 'utf8');
      } catch {
        return ''; // it has just ended
      }
    });

const joins = accessPoint => async () => {
  await wifi.connect(accessPoint);
  assert.deepStrictEqual(await connectedTo(), [accessPoint.ssid]);
};

const main = async () => {
  let networks = [];

  await step('this desktop is German', () => {
    const ask = (...args) => {
      const { stdout, stderr } = spawnSync('nmcli', args, { encoding: 'utf8' });
      return `${stdout}${stderr}`.trim();
    };
    const missing = ask('device', 'show', 'wlan99');
    const states = ask('--terse', '--fields', 'type,state', 'device', 'status');
    results.push(`  nmcli says: ${missing} ${states.replace(/\n/g, ' ')}`);
    assert.doesNotMatch(missing, /Error/);
  });
  await step('scan finds every access point', async () => {
    const started = Date.now();
    for (let i = 0; i < 5 && networks.length < 5; i++) {
      networks = await wifi.scan();
      const seconds = ((Date.now() - started) / 1000).toFixed(1);
      const names = networks.map(({ ssid }) => ssid || '(hidden)').join(', ');
      results.push(`  after ${seconds}s: ${names || 'nothing'}`);
    }
    assert.deepStrictEqual(networks.map(({ ssid }) => ssid).sort(), [
      '',
      WPA_MIXED,
      OPEN,
      WPA3,
      HOME
    ]);
  });
  await step('scan reads channels and security', async () => {
    const found = Object.fromEntries(
      networks.map(({ ssid, channel, frequency, security }) => [
        ssid,
        { channel, frequency, security }
      ])
    );
    assert.deepStrictEqual(found, {
      '': { channel: 1, frequency: 2412, security: 'WPA2' },
      [HOME]: { channel: 6, frequency: 2437, security: 'WPA2' },
      [OPEN]: { channel: 1, frequency: 2412, security: 'none' },
      [WPA3]: { channel: 11, frequency: 2462, security: 'WPA3' },
      [WPA_MIXED]: { channel: 36, frequency: 5180, security: 'WPA WPA2' }
    });
  });
  await step('reading connections does not wait for a scan', async () => {
    const started = Date.now();
    await wifi.getCurrentConnections();
    const seconds = (Date.now() - started) / 1000;
    assert.ok(seconds < 2, `It took ${seconds}s`);
  });
  await step('nothing is connected at first', async () => {
    assert.deepStrictEqual(await connectedTo(), []);
    await wifi.disconnect();
  });
  await step('a wrong password is refused and not saved', async () => {
    await assert.rejects(
      wifi.connect({ ssid: HOME, password: 'wrong password' }),
      error => {
        console.log(`Refused with: ${error.code} ${error.message}`);
        results.push(`  refused with: ${error.code} ${error.message}`);
        assert.strictEqual(error.code, 'WIFI_AUTH_FAILED');
        assert.ok(!inspect(error).includes('wrong password'));
        return true;
      }
    );
    assert.deepStrictEqual(savedNames(), []);
  });
  await step('the right password works, and nobody can see it', async () => {
    let looks = 0;
    let seen = false;
    const timer = setInterval(() => {
      const lines = commandLines();
      if (lines.some(line => line.includes('wifi\0connect'))) looks++;
      if (lines.some(line => line.includes(PASSWORD))) seen = true;
    }, 20);
    try {
      await joins({ ssid: HOME, password: PASSWORD })();
    } finally {
      clearInterval(timer);
    }
    results.push(`  looked ${looks} times while nmcli was connecting`);
    assert.ok(looks > 0);
    assert.strictEqual(seen, false);
  });
  await step('the current connection is described', async () => {
    const [connection] = await wifi.getCurrentConnections();
    results.push(`  ${JSON.stringify(connection)}`);
    assert.strictEqual(connection.channel, 6);
    assert.match(connection.iface, /^wl/);
    assert.match(connection.bssid, /^([0-9a-f]{2}:){5}[0-9a-f]{2}$/);
    assert.strictEqual(connection.mode, 'infrastructure');
    assert.deepStrictEqual(connection.security_flags, ['CCMP']);
  });

  await step('a wrong password does not replace a saved one', async () => {
    await wifi.disconnect();
    const before = savedNames();
    await joins({ ssid: HOME, password: 'wrong password' })();
    assert.deepStrictEqual(savedNames(), before);
    await wifi.disconnect();
    await joins({ ssid: HOME })();
  });
  await step('a new password replaces one that stopped working', async () => {
    await wifi.disconnect();
    const before = savedNames();
    nmcli('connection', 'modify', 'id', HOME, 'wifi-sec.psk', 'old password');
    await assert.rejects(wifi.connect({ ssid: HOME }), {
      code: 'WIFI_AUTH_FAILED'
    });
    await joins({ ssid: HOME, password: PASSWORD })();
    assert.deepStrictEqual(savedNames(), before);
    await wifi.disconnect();
    await joins({ ssid: HOME })();
  });
  await step('raw nmcli output for the fixtures', async () => {
    const commands = [
      ['--version'],
      command({}, { rescan: false }),
      ['--terse', '--fields', 'device,type,state', 'device', 'status']
    ];
    annotate(
      'notice',
      'Raw nmcli output',
      commands
        .map(args => `$ nmcli ${args.join(' ')}\n${nmcli(...args)}`)
        .join('\n')
    );
  });

  await step('disconnect finds the interface itself', async () => {
    await wifi.disconnect();
    assert.deepStrictEqual(await connectedTo(), []);
  });
  await step('a saved network needs no password', async () => {
    await joins({ ssid: HOME })();
  });
  await step('deleteConnection finds a renamed connection', async () => {
    nmcli('connection', 'modify', 'id', HOME, 'connection.id', 'Renamed');
    await wifi.deleteConnection({ ssid: HOME });
    assert.deepStrictEqual(savedNames(), []);
  });
  await step('deleteConnection rejects when nothing is saved', async () => {
    await assert.rejects(wifi.deleteConnection({ ssid: HOME }), {
      code: 'WIFI_NOT_SAVED'
    });
  });
  await step('joins an open network', joins({ ssid: OPEN }));
  await step('joins a WPA3 network', joins({ ssid: WPA3, password: PASSWORD }));
  await step(
    'joins a 5 GHz network',
    joins({ ssid: WPA_MIXED, password: PASSWORD })
  );
  await step('an unknown network is refused', async () => {
    await assert.rejects(
      wifi.connect({ ssid: 'Sim Missing', password: PASSWORD }),
      { code: 'WIFI_NOT_FOUND', message: /Sim Missing/ }
    );
  });
  await step('a saved network out of range is not found', async () => {
    const ssid = 'Sim Far Away';
    nmcli(
      ...['connection', 'add', 'type', 'wifi', 'con-name', ssid],
      ...['ssid', ssid, 'autoconnect', 'no']
    );
    try {
      await assert.rejects(
        wifi.connect({ ssid, password: PASSWORD }),
        error => {
          results.push(`  refused with: ${error.code} ${error.message}`);
          return error.code === 'WIFI_NOT_FOUND';
        }
      );
    } finally {
      await wifi.deleteConnection({ ssid });
    }
  });
  await step('init limits functions to one interface', async () => {
    await joins({ ssid: OPEN })();
    const [{ iface }] = await wifi.getCurrentConnections();
    wifi.init({ iface });
    assert.strictEqual((await wifi.scan()).length > 0, true);
    await wifi.disconnect();
    assert.deepStrictEqual(await connectedTo(), []);
    await wifi.disconnect();

    wifi.init({ iface: 'wlan99' });
    for (const call of [
      wifi.scan,
      wifi.getCurrentConnections,
      wifi.disconnect,
      () => wifi.connect({ ssid: OPEN })
    ]) {
      await assert.rejects(call(), { code: 'WIFI_NOT_AVAILABLE' });
    }
    wifi.init();
  });
  await step('a stopped NetworkManager is explained', async () => {
    execFileSync('systemctl', ['stop', 'NetworkManager']);
    for (const call of [wifi.scan, wifi.disconnect]) {
      await assert.rejects(call(), { code: 'WIFI_NOT_AVAILABLE' });
    }
  });
};

// On its own, after everything else: this switches off the access points too,
// and they do not come back.
const testWifiOff = async () => {
  await step('Wi-Fi being switched off is explained', async () => {
    nmcli('radio', 'wifi', 'off');
    try {
      await assert.rejects(wifi.scan(), { code: 'WIFI_OFF' });
      for (const ssid of [OPEN, 'Sim Missing']) {
        await assert.rejects(wifi.connect({ ssid }), { code: 'WIFI_OFF' });
      }
      assert.deepStrictEqual(await connectedTo(), []);
      await wifi.disconnect();
    } finally {
      nmcli('radio', 'wifi', 'on');
    }
  });
};

// This disconnects Wi-Fi and deletes saved networks, so never run it against
// real ones: setup.sh creates this folder.
const isSimulated =
  process.platform === 'linux' &&
  fs.existsSync('/run/simulated-wifi') &&
  fs.existsSync('/sys/module/mac80211_hwsim');

if (!isSimulated) {
  console.error('There is no simulated Wi-Fi here. Run setup.sh first.');
  process.exit(1);
}

const test = process.argv.includes('--wifi-off') ? testWifiOff : main;
test()
  .catch(error => {
    process.exitCode = 1;
    results.push(`Stopped: ${error.stack}`);
  })
  .then(() =>
    annotate(
      process.exitCode ? 'error' : 'notice',
      'Simulated Wi-Fi results',
      results.join('\n')
    )
  );
