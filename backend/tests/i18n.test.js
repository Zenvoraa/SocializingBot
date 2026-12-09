'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { t, translateBotText } = require('../src/i18n/translations');

test('Telegram bot channel management labels follow the selected language', () => {
  assert.equal(t('en', 'channels'), '📢 Required Channels');
  assert.equal(t('fa', 'channels'), '📢 مدیریت عضویت کانال‌ها');
});

test('common Telegram bot responses are translated for Persian users', () => {
  const english = 'No new compatible profiles right now. Check back soon or try Random Chat!';
  assert.equal(translateBotText('fa', english), 'در حال حاضر پروفایل سازگاری پیدا نشد. بعداً دوباره امتحان کنید یا گفتگوی تصادفی را امتحان کنید!');
  assert.equal(translateBotText('en', english), english);
});


test('support menu and user support replies have Persian and English labels', () => {
  assert.equal(t('en', 'support'), '💬 Contact Support');
  assert.equal(t('fa', 'support'), '💬 ارتباط با پشتیبانی');
  assert.equal(t('fa', 'support_prompt'), 'پیام، پیشنهاد یا انتقاد خود را ارسال کنید. می‌توانید عکس یا فایل هم بفرستید.');
  assert.equal(t('en', 'support_reply_button'), 'Reply to user');
  assert.equal(t('fa', 'support_reply_button'), 'پاسخ به کاربر');
});
