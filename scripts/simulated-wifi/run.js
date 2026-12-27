// Runs every function against the access points from setup.sh, through the real
// nmcli and NetworkManager: sudo node scripts/simulated-wifi/run.js

const assert = require('assert');
const fs = require('fs');
const { execFileSync, spawnSync } = require('child_process');
const wifi = require('../../src/wifi');

const PASSWORD = 'correct horse & "battery"';
const HOME = 'Sim: Home \\ 5';
const OPEN = 'Sim Café';
const WPA3 = 'Sim WPA3';
const WPA_MIXED = 'Sim 5GHz';

const inCI = Boolean(process.env.GITHUB_ACTIONS);
const nmcli = (...args) =>
  execFileSync('nmcli', args, { encoding: 'utf8', stdio: 'pipe' });
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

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

const joins = accessPoint => async () => {
  await wifi.connect(accessPoint);
  assert.deepStrictEqual(await connectedTo(), [accessPoint.ssid]);
};

const main = async () => {
  wifi.init({ iface: null });
  let networks = [];

  await step('scan finds every access point', async () => {
    // NetworkManager has only just started, so its first scan may be running.
    const started = Date.now();
    for (let i = 0; i < 20 && networks.length < 5; i++) {
      networks = await wifi.scan();
      const seconds = ((Date.now() - started) / 1000).toFixed(1);
      const names = networks.map(({ ssid }) => ssid || '(hidden)').join(', ');
      results.push(`  after ${seconds}s: ${names || 'nothing'}`);
      if (networks.length < 5) {
        await sleep(3000);
        // nmcli reuses results for 30 seconds, and refuses to scan too often.
        const { stderr } = spawnSync('nmcli', ['device', 'wifi', 'rescan'], {
          encoding: 'utf8'
        });
        results.push(`  rescan: ${stderr.trim() || 'accepted'}`);
      }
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
      [WPA_MIXED]: { channel: 36, frequency: 5180, security: 'WPA1 WPA2' }
    });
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
        return !error.message.includes('wrong password');
      }
    );
    assert.deepStrictEqual(savedNames(), []);
  });
  await step('the right password works after a wrong one', async () => {
    await joins({ ssid: HOME, password: PASSWORD })();
  });
  await step('the current connection is described', async () => {
    const [connection] = await wifi.getCurrentConnections();
    results.push(`  ${JSON.stringify(connection)}`);
    assert.strictEqual(connection.channel, 6);
    assert.match(connection.iface, /^wl/);
    assert.match(connection.bssid, /^([0-9A-F]{2}:){5}[0-9A-F]{2}$/i);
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
      require('../../src/linux/scan').command({}).args,
      require('../../src/linux/current-connections').command({}).args,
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
    await assert.rejects(wifi.deleteConnection({ ssid: HOME }), /not a saved/);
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
      /Sim Missing/
    );
  });
  await step('init limits functions to one interface', async () => {
    const [{ iface }] = await wifi.getCurrentConnections();
    wifi.init({ iface });
    assert.strictEqual((await wifi.scan()).length > 0, true);
    await wifi.disconnect();
    assert.deepStrictEqual(await connectedTo(), []);
    wifi.init({ iface: null });
  });
  await step('a stopped NetworkManager is explained', async () => {
    execFileSync('systemctl', ['stop', 'NetworkManager']);
    for (const call of [wifi.scan, wifi.disconnect]) {
      await assert.rejects(call(), { code: 'WIFI_NOT_AVAILABLE' });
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

main()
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
