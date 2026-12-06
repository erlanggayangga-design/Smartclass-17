import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildCloudFunctionUrls,
  escapeCppStringLiteral,
  generateEsp32SecretsHeader,
  isValidHttpsEndpoint,
} from './esp32Provisioning';

test('buildCloudFunctionUrls constructs asia-southeast1 HTTPS Cloud Functions URLs', () => {
  const urls = buildCloudFunctionUrls('gen-lang-client-0657045896');
  assert.equal(
    urls.scanRfidUrl,
    'https://asia-southeast1-gen-lang-client-0657045896.cloudfunctions.net/scanRfid',
  );
  assert.equal(
    urls.heartbeatUrl,
    'https://asia-southeast1-gen-lang-client-0657045896.cloudfunctions.net/deviceHeartbeat',
  );
});

test('escapeCppStringLiteral prevents newline, quote, and backslash injection', () => {
  const malicious = 'wifi"name\\test\n#include <evil.h>\r\0';
  const escaped = escapeCppStringLiteral(malicious);
  assert.equal(escaped, 'wifi\\"name\\\\test#include <evil.h>');
  assert.ok(!escaped.includes('\n'));
  assert.ok(!escaped.includes('\r'));
});

test('isValidHttpsEndpoint accepts HTTPS and rejects HTTP or malformed URLs', () => {
  assert.equal(
    isValidHttpsEndpoint('https://asia-southeast1-demo.cloudfunctions.net/scanRfid'),
    true,
  );
  assert.equal(isValidHttpsEndpoint('http://insecure.local/scanRfid'), false);
  assert.equal(isValidHttpsEndpoint('not-a-url'), false);
});

test('generateEsp32SecretsHeader produces valid C++ header with expected constants', () => {
  const header = generateEsp32SecretsHeader({
    wifiSsid: 'Sekolah-WiFi',
    wifiPassword: 'pass"word\\123',
    deviceId: 'esp32-gerbang-01',
    deviceToken: 'rfid_dev_abcdef1234567890',
    firmwareVersion: '1.0.0',
    scanRfidUrl: 'https://asia-southeast1-demo.cloudfunctions.net/scanRfid',
    heartbeatUrl: 'https://asia-southeast1-demo.cloudfunctions.net/deviceHeartbeat',
  });

  assert.match(header, /#ifndef SECRETS_H/);
  assert.match(header, /WIFI_SSID = "Sekolah-WiFi";/);
  assert.match(header, /WIFI_PASSWORD = "pass\\"word\\\\123";/);
  assert.match(header, /DEVICE_ID = "esp32-gerbang-01";/);
  assert.match(header, /DEVICE_API_TOKEN = "rfid_dev_abcdef1234567890";/);
  assert.match(header, /#endif \/\/ SECRETS_H/);
});
