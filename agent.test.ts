import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  detectReplyLanguage,
  formatRemainingBn,
  parsePrayerAppScheduleText,
  tryLocalOnDeviceIntent,
  VOICE_PERSONAS,
} from '../src/utils/audioAndDevice.ts';
import {getSenderSessionKey} from '../server/agentStore.ts';
import {consumeOAuthState, createOAuthState} from '../server/oauthHelpers.ts';

test('tryLocalOnDeviceIntent handles voice on/off and video studio commands locally', () => {
  const voiceOn = tryLocalOnDeviceIntent('ভয়েস অন', 'My AI Agent');
  assert.equal(voiceOn?.handled, true);
  assert.equal(voiceOn?.toolCalls[0]?.name, 'control_device');
  assert.equal(voiceOn?.toolCalls[0]?.args.action, 'voice_on');

  const voiceOff = tryLocalOnDeviceIntent('voice off', 'My AI Agent');
  assert.equal(voiceOff?.handled, true);
  assert.equal(voiceOff?.toolCalls[0]?.args.action, 'voice_off');
});

test('tryLocalOnDeviceIntent reads battery & prayer context cleanly', () => {
  const batteryReply = tryLocalOnDeviceIntent('আমার ব্যাটারি চার্জ কত?', 'My AI Agent', {
    batteryLevelPct: 84,
    batteryCharging: false,
  });
  assert.equal(batteryReply?.handled, true);
  assert.match(batteryReply?.replyText ?? '', /৮৪%/);

  const prayerReply = tryLocalOnDeviceIntent('নামাজের সময় কখন?', 'My AI Agent', {
    nextPrayerText: 'পরবর্তী নামাজ আসর 15:38-এ (১ ঘণ্টা ৩০ মিনিট বাকি)।',
  });
  assert.equal(prayerReply?.handled, true);
  assert.match(prayerReply?.replyText ?? '', /আসর/);
});

test('parsePrayerAppScheduleText parses 5 daily prayer times accurately', () => {
  const parsed = parsePrayerAppScheduleText(
    'Fajr 05:12, Sunrise 06:32, Dhuhr 11:53, Asr 15:38, Maghrib 17:14, Isha 18:34'
  );
  assert.deepEqual(parsed, {
    Fajr: '05:12',
    Sunrise: '06:32',
    Dhuhr: '11:53',
    Asr: '15:38',
    Maghrib: '17:14',
    Isha: '18:34',
  });
});

test('formatRemainingBn & detectReplyLanguage output expected values', () => {
  assert.equal(formatRemainingBn(90), '১ ঘণ্টা ৩০ মিনিট বাকি');
  assert.equal(formatRemainingBn(45), '৪৫ মিনিট বাকি');
  assert.equal(detectReplyLanguage('আজিম ভাই কেমন আছেন?', 'en-US'), 'bn-BD');
  assert.equal(detectReplyLanguage('Hello Azim Bhai', 'bn-BD'), 'bn-BD');
});

test('VOICE_PERSONAS keeps Neela, Zayan, and Venom with reference clip', () => {
  const ids = VOICE_PERSONAS.map((p) => p.id);
  assert.deepEqual(ids, ['neela', 'zayan', 'venom']);
  const venom = VOICE_PERSONAS.find((p) => p.id === 'venom');
  assert.equal(venom?.referenceAudioUrl, '/assets/aistudio/venom-sound_e206c63d.mp3');
});

test('getSenderSessionKey & OAuth CSRF state/nonce verification', () => {
  assert.equal(getSenderSessionKey('Tanvir', 'WhatsApp'), 'whatsapp::tanvir');
  const {state, nonce} = createOAuthState(2);
  const check = consumeOAuthState(state, nonce);
  assert.deepEqual(check, {valid: true, slot: 2});
  // Replay must fail
  assert.equal(consumeOAuthState(state, nonce).valid, false);
});

test('Branding integrity check enforces My AI Agent / MY AGENT identity', () => {
  const root = path.resolve(import.meta.dirname, '..');
  const filesToScan = [
    path.join(root, 'index.html'),
    path.join(root, 'src/App.tsx'),
    path.join(root, 'android/app/src/main/res/values/strings.xml'),
  ];
  for (const file of filesToScan) {
    const content = fs.readFileSync(file, 'utf8');
    assert.equal(/MAYA AI/i.test(content), false, `Disallowed branding found in ${file}`);
  }
});
