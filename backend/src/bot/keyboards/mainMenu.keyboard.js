'use strict';

const { Markup } = require('telegraf');
const { t, getLanguage } = require('../../i18n/translations');
const { env } = require('../../config/env');

function mainMenuKeyboard(ctxOrLanguage) {
  const lang = typeof ctxOrLanguage === 'string' ? ctxOrLanguage : getLanguage(ctxOrLanguage);
  const telegramId = ctxOrLanguage?.state?.dbUser?.telegramId || ctxOrLanguage?.from?.id;
  const rows = [
    [
      Markup.button.callback(t(lang, 'profile'), 'menu:profile'),
      Markup.button.callback(t(lang, 'discover'), 'menu:discover'),
    ],
    [
      Markup.button.callback(t(lang, 'random_chat'), 'menu:random_chat'),
      Markup.button.callback(t(lang, 'matches'), 'menu:matches'),
    ],
    [
      Markup.button.callback(t(lang, 'messages'), 'menu:messages'),
      Markup.button.callback(t(lang, 'wallet'), 'menu:wallet'),
    ],
    [
      Markup.button.callback(t(lang, 'buy_coins'), 'menu:buy_coins'),
      Markup.button.callback(t(lang, 'vip'), 'menu:vip'),
    ],
    [
      Markup.button.callback(t(lang, 'gifts'), 'menu:gifts'),
      Markup.button.callback(t(lang, 'referrals'), 'menu:referrals'),
    ],
    [
      Markup.button.callback(t(lang, 'rewards'), 'menu:daily_reward'),
      Markup.button.callback(t(lang, 'notifications'), 'menu:notifications'),
    ],
    [
      Markup.button.callback(t(lang, 'settings'), 'menu:settings'),
      Markup.button.callback(t(lang, 'support'), 'menu:support'),
    ],
    [
      Markup.button.callback(t(lang, 'help'), 'menu:help'),
    ],
  ];

  if (ctxOrLanguage && typeof ctxOrLanguage === 'object') {
    rows.unshift([Markup.button.callback(t(lang, 'admin_panel'), 'menu:admin')]);
  }

  return Markup.inlineKeyboard(rows);
}

function backToMenuKeyboard(label, ctxOrLanguage) {
  if (!label) label = t(typeof ctxOrLanguage === 'string' ? ctxOrLanguage : getLanguage(ctxOrLanguage), 'main_menu');
  return Markup.inlineKeyboard([[Markup.button.callback(label, 'menu:home')]]);
}

function genderKeyboard(prefix = 'reg:gender', ctxOrLanguage) {
  const lang = typeof ctxOrLanguage === 'string' ? ctxOrLanguage : getLanguage(ctxOrLanguage);
  return Markup.inlineKeyboard([
    [
      Markup.button.callback(t(lang, 'male'), `${prefix}:male`),
      Markup.button.callback(t(lang, 'female'), `${prefix}:female`),
    ],
    [Markup.button.callback(t(lang, 'non_binary'), `${prefix}:non_binary`)],
  ]);
}

function preferredGenderKeyboard(prefix = 'reg:pref_gender', ctxOrLanguage) {
  const lang = typeof ctxOrLanguage === 'string' ? ctxOrLanguage : getLanguage(ctxOrLanguage);
  return Markup.inlineKeyboard([
    [
      Markup.button.callback(t(lang, 'men'), `${prefix}:male`),
      Markup.button.callback(t(lang, 'women'), `${prefix}:female`),
    ],
    [
      Markup.button.callback(t(lang, 'non_binary'), `${prefix}:non_binary`),
      Markup.button.callback(t(lang, 'everyone'), `${prefix}:all`),
    ],
  ]);
}

module.exports = {
  mainMenuKeyboard,
  backToMenuKeyboard,
  genderKeyboard,
  preferredGenderKeyboard,
};
