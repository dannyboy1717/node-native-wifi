// The types are written by hand, so check that they name what the code has.

const fs = require('fs');
const path = require('path');
const wifi = require('../wifi');
const { CODES } = require('../utils/errors');
const { createNetwork, createConnection } = require('../utils/network');

const types = fs.readFileSync(path.join(__dirname, '../../index.d.ts'), 'utf8');

const all = (pattern, text = types) =>
  [...new Set([...text.matchAll(pattern)].map(([, name]) => name))].sort();

const keysOf = name => {
  const [, body] = new RegExp(
    `interface ${name} [^{]*\\{([\\s\\S]*?)\\n\\}`
  ).exec(types);
  return all(/^ {2}(\w+)\??:/gm, body);
};

const network = { ssid: '', signal: -50, quality: 100, security: [] };

describe('index.d.ts', () => {
  it('has every function', () => {
    expect(all(/^export function (\w+)/gm)).toEqual(Object.keys(wifi).sort());
  });

  it('has every error code', () => {
    expect(all(/^ {2}\| '(WIFI_\w+)'/gm)).toEqual([...CODES].sort());
  });

  it('has every key of a network and a connection', () => {
    const networkKeys = Object.keys(createNetwork(network));
    const connectionKeys = Object.keys(createConnection('en0', network));
    expect(keysOf('WiFiNetwork')).toEqual([...networkKeys].sort());
    expect(keysOf('WiFiConnection')).toEqual(
      connectionKeys.filter(key => !networkKeys.includes(key)).sort()
    );
  });
});
