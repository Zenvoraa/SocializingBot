'use strict';

const { Markup } = require('telegraf');
const { MIN_ADULT_AGE, MAX_ALLOWED_AGE, VERIFICATION_STATUS } = require('../../config/constants');
const usersService = require('../../modules/users/users.service');
const profilesService = require('../../modules/profiles/profiles.service');
const { mainMenuKeyboard, genderKeyboard, preferredGenderKeyboard } = require('../keyboards/mainMenu.keyboard');
const { escapeHtml, safeAnswerCb, sendOrEditMessage } = require('../utils/safeReply');
const { t } = require('../../i18n/translations');

async function showMainMenu(ctx, prefixMessage = null) {
  const user = ctx.state.dbUser;
  const header = prefixMessage || `${t(ctx, 'welcome_back', { name: user?.firstName || 'friend' })}\n${t(ctx, 'choose_option')}`;
  return sendOrEditMessage(ctx, header, mainMenuKeyboard(ctx));
}

async function promptNextRegistrationStep(ctx) {
  const user = ctx.state.dbUser;

  if (!user.termsAccepted || !user.isAdultConfirmed) {
    ctx.session.regDraft = ctx.session.regDraft || {};
    ctx.session.awaitingInput = 'reg:consent';
    return ctx.reply(
      `${t(ctx, 'consent_title')}\n\n` +
      'Before continuing, you must:\n1. Accept our Terms of Service & Privacy Policy.\n2. Confirm that you are at least 18 years old.',
      {
        parse_mode: 'HTML',
        ...Markup.inlineKeyboard([
          [Markup.button.callback(t(ctx, 'accept_terms'), 'reg:accept_terms')],
          [Markup.button.callback(t(ctx, 'privacy'), 'reg:privacy_info')],
        ]),
      }
    );
  }

  if (user.verificationStatus !== VERIFICATION_STATUS.VERIFIED) {
    ctx.session.awaitingInput = 'reg:birth_year';
    const minYear = new Date().getFullYear() - MAX_ALLOWED_AGE;
    const maxAdultYear = new Date().getFullYear() - MIN_ADULT_AGE;
    return ctx.reply(t(ctx, 'birth_year', { min: minYear, max: maxAdultYear }), { parse_mode: 'HTML' });
  }

  const draft = ctx.session.regDraft || {};
  if (!draft.displayName) {
    ctx.session.awaitingInput = 'reg:display_name';
    return ctx.reply(t(ctx, 'display_name'), { parse_mode: 'HTML' });
  }
  if (!draft.gender) {
    ctx.session.awaitingInput = null;
    return ctx.reply(t(ctx, 'gender'), { parse_mode: 'HTML', ...genderKeyboard('reg:gender', ctx) });
  }
  if (!draft.preferredGender) {
    ctx.session.awaitingInput = null;
    return ctx.reply(t(ctx, 'preferred_gender'), { parse_mode: 'HTML', ...preferredGenderKeyboard('reg:pref_gender', ctx) });
  }
  if (!draft.age) {
    ctx.session.awaitingInput = 'reg:age';
    return ctx.reply(t(ctx, 'age', { min: MIN_ADULT_AGE, max: MAX_ALLOWED_AGE }), { parse_mode: 'HTML' });
  }
  if (!draft.city) {
    ctx.session.awaitingInput = 'reg:city';
    return ctx.reply(t(ctx, 'city'), { parse_mode: 'HTML' });
  }
  if (!draft.bio) {
    ctx.session.awaitingInput = 'reg:bio';
    return ctx.reply(t(ctx, 'bio'), { parse_mode: 'HTML' });
  }
  if (!draft.interests || draft.interests.length === 0) {
    ctx.session.awaitingInput = 'reg:interests';
    return ctx.reply(t(ctx, 'interests'), { parse_mode: 'HTML' });
  }
  if (!draft.preferredAgeRangeSet) {
    ctx.session.awaitingInput = 'reg:pref_age_range';
    return ctx.reply(t(ctx, 'preferred_age'), { parse_mode: 'HTML' });
  }

  return showMainMenu(ctx);
}

async function completeRegistration(ctx, photoFileId = null) {
  const draft = ctx.session.regDraft || {};
  await profilesService.upsertProfile(ctx.state.dbUser._id, {
    displayName: draft.displayName,
    gender: draft.gender,
    preferredGender: draft.preferredGender,
    age: draft.age,
    preferredAgeMin: draft.preferredAgeMin,
    preferredAgeMax: draft.preferredAgeMax,
    city: draft.city,
    bio: draft.bio,
    interests: draft.interests,
    photos: photoFileId ? [{ fileId: photoFileId, isPrimary: true }] : [],
  });

  const refreshed = await usersService.registerOrFetchTelegramUser({ telegramId: ctx.from.id });
  ctx.state.dbUser = refreshed.user;
  ctx.session.regDraft = null;
  ctx.session.awaitingInput = null;
  await ctx.reply(t(ctx, 'profile_completed'), { parse_mode: 'HTML', ...mainMenuKeyboard(ctx) });
}

function registerRegistrationHandlers(bot) {
  bot.start(async (ctx) => {
    const startPayload = ctx.startPayload || '';
    const { user, isNewUser } = await usersService.registerOrFetchTelegramUser({
      telegramId: ctx.from.id,
      username: ctx.from.username || null,
      firstName: ctx.from.first_name || null,
      lastName: ctx.from.last_name || null,
      languageCode: ctx.from.language_code || 'en',
      referralCode: startPayload || null,
    });
    ctx.state.dbUser = user;

    if (!user.languageSelected) {
      ctx.session.awaitingInput = null;
      return ctx.reply(t(ctx, 'choose_language'), {
        parse_mode: 'HTML',
        ...Markup.inlineKeyboard([[Markup.button.callback('🇮🇷 فارسی', 'lang:fa'), Markup.button.callback('🇬🇧 English', 'lang:en')]]),
      });
    }

    if (user.isEligibleForDating()) {
      ctx.session.awaitingInput = null;
      return showMainMenu(ctx, isNewUser ? t(ctx, 'welcome') : t(ctx, 'welcome_back', { name: user.firstName || 'friend' }));
    }
    return promptNextRegistrationStep(ctx);
  });

  bot.action(/^lang:(en|fa)$/, async (ctx) => {
    await safeAnswerCb(ctx);
    const updated = await usersService.setLanguagePreference(ctx.state.dbUser._id, ctx.match[1]);
    ctx.state.dbUser = updated;
    await ctx.reply(t(ctx, 'language_changed'), { parse_mode: 'HTML' });
    if (!updated.isEligibleForDating()) return promptNextRegistrationStep(ctx);
    return showMainMenu(ctx);
  });

  bot.action('reg:privacy_info', async (ctx) => {
    await safeAnswerCb(ctx);
    return ctx.reply(
      '🔒 <b>Privacy & Safety</b>\n\n• Only verified adults (18+) can access dating features.\n• Your Telegram username & phone number are never disclosed.\n• Optional profile photos are hosted by Telegram and may be shown to eligible members viewing your profile.\n• You can pause visibility or delete your account in Settings.',
      { parse_mode: 'HTML', ...Markup.inlineKeyboard([[Markup.button.callback(t(ctx, 'accept_terms'), 'reg:accept_terms')]]) }
    );
  });

  bot.action('reg:accept_terms', async (ctx) => {
    await safeAnswerCb(ctx);
    const updated = await usersService.acceptTermsAndConfirmAdult({ userId: ctx.state.dbUser._id, termsAccepted: true, isAdultConfirmed: true });
    ctx.state.dbUser = updated;
    ctx.session.regDraft = ctx.session.regDraft || {};
    return promptNextRegistrationStep(ctx);
  });

  bot.action('reg:photo:skip', async (ctx) => {
    await safeAnswerCb(ctx);
    if (ctx.session.awaitingInput !== 'reg:photo') return;
    await completeRegistration(ctx);
  });

  bot.action(/^reg:gender:(male|female|non_binary)$/, async (ctx) => {
    await safeAnswerCb(ctx);
    ctx.session.regDraft = ctx.session.regDraft || {};
    ctx.session.regDraft.gender = ctx.match[1];
    return promptNextRegistrationStep(ctx);
  });

  bot.action(/^reg:pref_gender:(male|female|non_binary|all)$/, async (ctx) => {
    await safeAnswerCb(ctx);
    ctx.session.regDraft = ctx.session.regDraft || {};
    ctx.session.regDraft.preferredGender = ctx.match[1];
    return promptNextRegistrationStep(ctx);
  });
}

async function handleRegistrationTextOrMedia(ctx) {
  const step = ctx.session.awaitingInput;
  if (!step || !step.startsWith('reg:')) return false;
  const text = ctx.message?.text?.trim() || '';
  ctx.session.regDraft = ctx.session.regDraft || {};

  if (step === 'reg:photo') {
    const photos = ctx.message?.photo;
    if (!Array.isArray(photos) || photos.length === 0) {
      await ctx.reply('Please send a photo or tap “Skip photo” to continue.');
      return true;
    }
    const largest = photos[photos.length - 1];
    await completeRegistration(ctx, largest.file_id);
    return true;
  }

  if (step === 'reg:birth_year') {
    const year = Number.parseInt(text, 10);
    const age = new Date().getFullYear() - year;
    if (!Number.isInteger(year) || age < MIN_ADULT_AGE || age > MAX_ALLOWED_AGE) {
      await ctx.reply(`❌ Please enter a valid 4-digit birth year confirming age ${MIN_ADULT_AGE}-${MAX_ALLOWED_AGE}.`);
      return true;
    }
    const verifiedUser = await usersService.completeAgeVerification({ userId: ctx.state.dbUser._id, verified: true });
    ctx.state.dbUser = verifiedUser;
    ctx.session.regDraft.age = age;
    ctx.session.awaitingInput = null;
    await ctx.reply('✅ Adult eligibility verified!');
    await promptNextRegistrationStep(ctx);
    return true;
  }

  if (step === 'reg:display_name') {
    if (text.length < 2 || text.length > 60) {
      await ctx.reply('❌ Display name must be between 2 and 60 characters.');
      return true;
    }
    ctx.session.regDraft.displayName = text;
    ctx.session.awaitingInput = null;
    await promptNextRegistrationStep(ctx);
    return true;
  }

  if (step === 'reg:age') {
    const age = Number.parseInt(text, 10);
    if (!Number.isInteger(age) || age < MIN_ADULT_AGE || age > MAX_ALLOWED_AGE) {
      await ctx.reply(`❌ Age must be between ${MIN_ADULT_AGE} and ${MAX_ALLOWED_AGE}.`);
      return true;
    }
    ctx.session.regDraft.age = age;
    ctx.session.awaitingInput = null;
    await promptNextRegistrationStep(ctx);
    return true;
  }

  if (step === 'reg:city') {
    if (text.length < 2 || text.length > 80) {
      await ctx.reply('❌ Please enter a valid city name (2–80 characters).');
      return true;
    }
    ctx.session.regDraft.city = text;
    ctx.session.awaitingInput = null;
    await promptNextRegistrationStep(ctx);
    return true;
  }

  if (step === 'reg:bio') {
    if (text.length < 10 || text.length > 500) {
      await ctx.reply('❌ Biography must be between 10 and 500 characters.');
      return true;
    }
    ctx.session.regDraft.bio = text;
    ctx.session.awaitingInput = null;
    await promptNextRegistrationStep(ctx);
    return true;
  }

  if (step === 'reg:interests') {
    const parsed = text.split(',').map((value) => value.trim()).filter(Boolean).slice(0, 15);
    if (!parsed.length) {
      await ctx.reply('❌ Please enter at least one interest.');
      return true;
    }
    ctx.session.regDraft.interests = parsed;
    ctx.session.awaitingInput = null;
    await promptNextRegistrationStep(ctx);
    return true;
  }

  if (step === 'reg:pref_age_range') {
    const match = /^([0-9]{2})\s*[-–]\s*([0-9]{2,3})$/.exec(text);
    if (!match) {
      await ctx.reply('❌ Please use the format <code>20-35</code>.', { parse_mode: 'HTML' });
      return true;
    }
    const minAge = Number.parseInt(match[1], 10);
    const maxAge = Number.parseInt(match[2], 10);
    if (minAge < MIN_ADULT_AGE || maxAge > MAX_ALLOWED_AGE || minAge > maxAge) {
      await ctx.reply(`❌ Age range must be within ${MIN_ADULT_AGE}-${MAX_ALLOWED_AGE}.`);
      return true;
    }

    const draft = ctx.session.regDraft;
    draft.preferredAgeMin = minAge;
    draft.preferredAgeMax = maxAge;
    ctx.session.awaitingInput = 'reg:photo';
    await ctx.reply(
      '📸 <b>Profile photo (optional)</b>\n\nSend one photo to show on your profile. It may be visible to other eligible members who view your profile. Your photo is kept by Telegram; this bot stores only Telegram’s file reference.\n\nIf you do not want to add a photo, tap Skip.',
      {
        parse_mode: 'HTML',
        ...Markup.inlineKeyboard([[Markup.button.callback('⏭️ Skip photo', 'reg:photo:skip')]]),
      }
    );
    return true;
  }

  return false;
}

module.exports = { showMainMenu, promptNextRegistrationStep, registerRegistrationHandlers, handleRegistrationTextOrMedia };
