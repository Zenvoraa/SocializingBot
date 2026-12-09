'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { t, translateBotText } = require('../src/i18n/translations');
const { handleSupportMessage } = require('../src/bot/handlers/support.handler');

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


test('support messages are delivered to the owner with a direct reply action', async () => {
  const sent = [];
  const replies = [];
  const ctx = {
    session: { awaitingInput: 'support:message' },
    state: { dbUser: { languageCode: 'fa' } },
    from: { id: 123456789, first_name: 'Test User', username: 'test_user' },
    chat: { id: 123456789 },
    message: { message_id: 42, text: 'یک پیشنهاد دارم' },
    telegram: {
      sendMessage: async (...args) => { sent.push(args); },
      copyMessage: async (...args) => { sent.push(args); },
    },
    reply: async (message) => { replies.push(message); },
  };

  assert.equal(await handleSupportMessage(ctx), true);
  assert.equal(ctx.session.awaitingInput, null);
  assert.equal(sent.length, 2);
  assert.match(sent[1][1], /یک پیشنهاد دارم/);
  assert.equal(sent[0][2].reply_markup.inline_keyboard[0][0].callback_data, 'support:reply:123456789:fa');
  assert.match(replies[0], /پیام شما برای مدیر ارسال شد/);
});
