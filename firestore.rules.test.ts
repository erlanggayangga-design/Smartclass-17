import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
const blueprintPath = path.resolve(process.cwd(), 'firebase-blueprint.json');
const rulesText = fs.readFileSync(rulesPath, 'utf8');
const blueprint = JSON.parse(fs.readFileSync(blueprintPath, 'utf8'));

test('firestore.rules uses rules_version 2 and default-deny catch-all first', () => {
  assert.match(rulesText, /rules_version = '2';/);
  const catchAllIndex = rulesText.indexOf('match /{document=**}');
  const firstCollectionIndex = rulesText.indexOf('match /admins/{adminId}');
  assert.ok(catchAllIndex > 0, 'Default deny catch-all block must exist');
  assert.ok(catchAllIndex < firstCollectionIndex, 'Catch-all block must precede collection rules');
  assert.match(rulesText, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;\s*\}/);
});

test('every collection in firebase-blueprint.json has an explicit match block', () => {
  const paths = Object.keys(blueprint.firestore);
  assert.equal(paths.length, 12);
  const expectedMatchers = [
    'match /admins/{adminId}',
    'match /users/{userId}',
    'match /classes/{classId}',
    'match /students/{studentId}',
    'match /rfid_cards/{cardUid}',
    'match /devices/{deviceId}',
    'match /logs/{logId}',
    'match /device_credentials/{deviceId}',
    'match /attendance/{attendanceId}',
    'match /settings/{settingId}',
    'match /holidays/{dateKey}',
    'match /unregistered_scans/{cardUid}',
  ];
  for (const matcher of expectedMatchers) {
    assert.ok(rulesText.includes(matcher), `Missing match block: ${matcher}`);
  }
  assert.match(rulesText, /data\.tokenHash is string && data\.tokenHash\.size\(\) == 64 && data\.tokenHash\.matches\('\^\[0-9a-f\]\{64\}\$'\)/);
});

test('Dirty Dozen #1 & #2: no blanket isSignedIn reads and email_verified required for admin', () => {
  assert.doesNotMatch(rulesText, /allow (read|list|get): if isSignedIn\(\);/);
  assert.match(rulesText, /function isVerifiedUser\(\)\s*\{\s*return isSignedIn\(\) && request\.auth\.token\.email_verified == true;\s*\}/);
  assert.match(rulesText, /function isBootstrappedAdmin\(\)\s*\{\s*return isVerifiedUser\(\) && request\.auth\.token\.email == 'muhtaaza@gmail\.com';\s*\}/);
});

test('Dirty Dozen #3, #4, #5: user profile PII isolation and anti-privilege-escalation', () => {
  assert.match(rulesText, /allow get: if isValidId\(userId\) && \(isOwner\(userId\) \|\| isAdmin\(\)\);/);
  assert.match(rulesText, /incoming\(\)\.role == 'operator' && incoming\(\)\.email == request\.auth\.token\.email/);
  assert.match(rulesText, /incoming\(\)\.role == existing\(\)\.role/);
  assert.match(rulesText, /affectedKeys\(\)\.hasOnly\(\['displayName', 'updatedAt'\]\)/);
});

test('Dirty Dozen #6, #7, #8, #9: strict keys, ID validation, relational exists, and RFID hex regex', () => {
  assert.match(rulesText, /function isValidId\(id\)\s*\{\s*return id is string && id\.size\(\) >= 1 && id\.size\(\) <= 128 && id\.matches\('\^\[a-zA-Z0-9_\\\\-\]\+\$'\);\s*\}/);
  assert.match(rulesText, /function isValidRfidUid\(uid\)\s*\{\s*return uid is string && uid\.size\(\) >= 4 && uid\.size\(\) <= 32 && uid\.matches\('\^\[0-9A-F\]\{4,32\}\$'\);\s*\}/);
  assert.match(rulesText, /exists\(\/databases\/\$\(database\)\/documents\/classes\/\$\(incoming\(\)\.classId\)\)/);
  assert.match(rulesText, /existsAfter\(\/databases\/\$\(database\)\/documents\/students\/\$\(incoming\(\)\.studentId\)\)/);
});

test('Dirty Dozen #10, #11, #12: strict request.time timestamps, settings bounds, and immutable createdAt', () => {
  assert.match(rulesText, /incoming\(\)\.createdAt == request\.time/);
  assert.match(rulesText, /incoming\(\)\.updatedAt == request\.time/);
  assert.match(rulesText, /incoming\(\)\.createdAt == existing\(\)\.createdAt/);
  assert.match(rulesText, /data\.lateThresholdMinutes is int && data\.lateThresholdMinutes >= 0 && data\.lateThresholdMinutes <= 180/);
  assert.match(rulesText, /data\.duplicateScanCooldownSeconds is int && data\.duplicateScanCooldownSeconds >= 10 && data\.duplicateScanCooldownSeconds <= 3600/);
});

test('Guardian contact and parent webhook settings enforce strict schema and HTTPS URL checks', () => {
  assert.match(rulesText, /'guardianName', 'guardianContact'/);
  assert.match(rulesText, /data\.guardianContact\.matches\('\^\[0-9\+\\\\-\\\\s\]\*\$'\)/);
  assert.match(rulesText, /data\.webhookProvider in \['generic', 'telegram', 'whatsapp'\]/);
  assert.match(rulesText, /data\.webhookUrl\.matches\('\^https:\/\/\.\{3,248\}\$'\)/);
});

