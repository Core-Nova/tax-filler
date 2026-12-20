import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildEnv,
  buildWebEnv,
  candidateAddresses,
  chooseAddress,
  expoArgs,
  isPrivateIpv4,
  issuerCheck,
  parseArgs,
  preflightPort,
  stackSettings,
  webStackSettings,
} from './mobile-dev.mjs';

const nic = (address, internal = false) => ({ family: 'IPv4', address, internal });

test('parseArgs reads flags and rejects typos and bad values', () => {
  const ok = parseArgs([
    '--',
    '--host',
    '192.168.1.20',
    '--tunnel',
    '--dev-client',
    '--port',
    '8090',
  ]);
  assert.deepEqual(
    [ok.host, ok.tunnel, ok.devClient, ok.port, ok.errors.length],
    ['192.168.1.20', true, true, 8090, 0],
  );
  assert.equal(parseArgs(['--hots']).errors.length, 1);
  assert.equal(parseArgs(['--host', 'localhost']).errors.length, 1);
  assert.equal(parseArgs(['--port', '80']).errors.length, 1);
});

test('private ranges', () => {
  assert.ok(
    isPrivateIpv4('10.0.0.5') && isPrivateIpv4('172.20.1.1') && isPrivateIpv4('192.168.0.9'),
  );
  assert.ok(!isPrivateIpv4('172.32.0.1') && !isPrivateIpv4('8.8.8.8') && !isPrivateIpv4('x'));
});

test('virtual, WSL, VPN, loopback and link-local adapters are skipped', () => {
  const found = candidateAddresses({
    'vEthernet (WSL)': [nic('172.28.0.1')],
    'Ethernet 2': [nic('169.254.3.4')],
    Tailscale: [nic('100.64.1.1')],
    lo: [nic('127.0.0.1', true)],
    'Wi-Fi': [nic('192.168.1.20'), { family: 'IPv6', address: 'fe80::1', internal: false }],
  });
  assert.deepEqual(
    found.map((c) => c.address),
    ['192.168.1.20'],
  );
});

test('one address is chosen, several or none are listed, --host wins', () => {
  assert.equal(chooseAddress({ 'Wi-Fi': [nic('192.168.1.20')] }).address, '192.168.1.20');
  const two = chooseAddress({ eth0: [nic('192.168.1.20')], eth1: [nic('10.0.0.4')] });
  assert.equal(two.address, null);
  assert.equal(two.reason, 'several');
  assert.equal(chooseAddress({}).reason, 'none');
  assert.equal(chooseAddress({ eth0: [nic('10.0.0.4')] }, '10.9.9.9').address, '10.9.9.9');
});

test('private addresses are preferred over public ones', () => {
  const r = chooseAddress({ eth0: [nic('203.0.113.7')], wlan0: [nic('192.168.1.20')] });
  assert.equal(r.address, '192.168.1.20');
});

test('environment points the app at the host address', () => {
  assert.deepEqual(buildEnv('192.168.1.20'), {
    EXPO_PUBLIC_BFF_URL: 'http://192.168.1.20:8080',
    EXPO_PUBLIC_IDENTITY_URL: 'http://192.168.1.20:8081',
    EXPO_PUBLIC_WEB_URL: 'http://192.168.1.20:8082',
    REACT_NATIVE_PACKAGER_HOSTNAME: '192.168.1.20',
  });
  assert.equal(stackSettings('10.0.0.4').IDENTITY_ISSUER, 'http://10.0.0.4:8081');
});

test('expo arguments follow the options and never use the web port', () => {
  const base = parseArgs([]);
  assert.deepEqual(expoArgs(base), ['exec', 'expo', 'start', '--port', '8099', '--go', '--lan']);
  assert.deepEqual(expoArgs({ ...base, devClient: true, tunnel: true }).slice(-2), [
    '--dev-client',
    '--tunnel',
  ]);
});

const probe = (open) => async (host) => open.includes(host);

test('pre-flight tells down, loopback-only and ok apart', async () => {
  assert.equal((await preflightPort('bff', 8080, '10.0.0.4', probe([]))).status, 'down');
  assert.equal(
    (await preflightPort('bff', 8080, '10.0.0.4', probe(['127.0.0.1']))).status,
    'loopback',
  );
  assert.equal(
    (await preflightPort('bff', 8080, '10.0.0.4', probe(['127.0.0.1', '10.0.0.4']))).status,
    'ok',
  );
});

test('issuer check compares the reported issuer with the phone address', async () => {
  const same = await issuerCheck('10.0.0.4', async () => ({ issuer: 'http://10.0.0.4:8081/' }));
  assert.equal(same.status, 'ok');
  const other = await issuerCheck('10.0.0.4', async () => ({ issuer: 'http://localhost:8081' }));
  assert.equal(other.status, 'differs');
  assert.equal((await issuerCheck('10.0.0.4', async () => null)).status, 'unknown');
});

test('web mode serves the web app on the LAN with the BFF at the host address', () => {
  const web = parseArgs(['--web']);
  assert.equal(web.web, true);
  assert.deepEqual(expoArgs(web), ['exec', 'expo', 'start', '--web', '--port', '8082', '--lan']);
  assert.deepEqual(buildWebEnv('192.168.1.20'), {
    EXPO_PUBLIC_BFF_URL: 'http://192.168.1.20:8080',
    EXPO_PUBLIC_WEB_URL: 'http://192.168.1.20:8082',
  });
  assert.deepEqual(webStackSettings('192.168.1.20'), {
    IDENTITY_ISSUER: 'http://192.168.1.20:8081',
    APP_URL: 'http://192.168.1.20:8082',
    PUBLIC_URL: 'http://192.168.1.20:8080',
  });
});
