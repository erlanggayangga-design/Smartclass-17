import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeAttendanceStatus,
  formatLocalDateKey,
  isBootstrappedAdminEmail,
  isValidNis,
  isValidRfidUid,
  isWithinDuplicateCooldown,
  normalizeRfidUid,
  validateLoginForm,
} from './validation';
import {
  getNavigationItem,
  NAVIGATION_ITEMS,
  resolveRouteFromPath,
} from './navigation';

test('validateLoginForm catches empty, malformed email, and short password', () => {
  const empty = validateLoginForm('', '');
  assert.ok(empty.email);
  assert.ok(empty.password);

  const badEmail = validateLoginForm('not-an-email', 'secret123');
  assert.ok(badEmail.email);
  assert.equal(badEmail.password, undefined);

  const shortPassword = validateLoginForm('admin@sekolah.sch.id', '12345');
  assert.equal(shortPassword.email, undefined);
  assert.ok(shortPassword.password);

  const valid = validateLoginForm(' admin@sekolah.sch.id ', 'secret123');
  assert.deepEqual(valid, {});
});

test('RFID UID normalization and validation matches Firestore schema constraints', () => {
  assert.equal(normalizeRfidUid('a1:b2:c3:d4'), 'A1B2C3D4');
  assert.equal(normalizeRfidUid(' 04-9a-ff-12 '), '049AFF12');
  assert.equal(isValidRfidUid('a1:b2:c3:d4'), true);
  assert.equal(isValidRfidUid('12'), false);
  assert.equal(isValidRfidUid('ZZZZ1234'), false);
});

test('NIS validation enforces blueprint min/max length and allowed charset', () => {
  assert.equal(isValidNis('20260012'), true);
  assert.equal(isValidNis('NIS-2026-01'), true);
  assert.equal(isValidNis('123'), false);
  assert.equal(isValidNis('2026 001'), false);
});

test('computeAttendanceStatus classifies hadir vs terlambat accurately', () => {
  assert.equal(computeAttendanceStatus('06:55', '07:00', 15), 'hadir');
  assert.equal(computeAttendanceStatus('07:15', '07:00', 15), 'hadir');
  assert.equal(computeAttendanceStatus('07:16', '07:00', 15), 'terlambat');
  assert.throws(() => computeAttendanceStatus('99:99', '07:00', 15));
});

test('isWithinDuplicateCooldown guards rapid repeated RFID scans', () => {
  const base = 1_700_000_000_000;
  assert.equal(isWithinDuplicateCooldown(null, base, 60), false);
  assert.equal(isWithinDuplicateCooldown(base, base + 30_000, 60), true);
  assert.equal(isWithinDuplicateCooldown(base, base + 60_000, 60), false);
});

test('isBootstrappedAdminEmail requires both matching email and emailVerified=true', () => {
  assert.equal(isBootstrappedAdminEmail('muhtaaza@gmail.com', true), true);
  assert.equal(isBootstrappedAdminEmail('MUHTAAZA@GMAIL.COM', true), true);
  assert.equal(isBootstrappedAdminEmail('muhtaaza@gmail.com', false), false);
  assert.equal(isBootstrappedAdminEmail('other@school.id', true), false);
});

test('formatLocalDateKey outputs strict YYYY-MM-DD', () => {
  const key = formatLocalDateKey(new Date(2026, 11, 5));
  assert.equal(key, '2026-12-05');
});

test('navigation route resolution handles all 6 modules and unknown fallback', () => {
  assert.equal(NAVIGATION_ITEMS.length, 6);
  assert.equal(resolveRouteFromPath('/'), 'dashboard');
  assert.equal(resolveRouteFromPath('/students/'), 'students');
  assert.equal(resolveRouteFromPath('/devices'), 'devices');
  assert.equal(resolveRouteFromPath('/unknown-path'), 'dashboard');
  assert.equal(getNavigationItem('settings').path, '/settings');
});
