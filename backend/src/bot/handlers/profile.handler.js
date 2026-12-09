'use strict';

const { Markup } = require('telegraf');
const { MIN_ADULT_AGE, MAX_ALLOWED_AGE } = require('../../config/constants');
const usersService = require('../../modules/users/users.service');
const profilesService = require('../../modules/profiles/profiles.service');
const {
  backToMenuKeyboard,
  preferredGenderKeyboard,
  mainMenuKeyboard,
} = require('../keyboards/mainMenu.keyboard');
const { escapeHtml, safeAnswerCb, safeSendPhotoOrText } = require('../utils/safeReply');

async function showOwnProfile(ctx) {
  const { user, profile } = await profilesService.getOwnProfile(ctx.state.dbUser._id);
  if (!profile) {
    return ctx.reply('You do not have a profile yet. Send /start to complete setup.');
  }

  const vipTag = user.isVip ? '👑 VIP Active' : 'Standard';
  const visibility = profile.isVisible ? 'Visible' : 'Paused';
  const caption =
    `👤 <b>${escapeHtml(profile.displayName)}</b>, ${profile.age}\n` +
    `📍 ${escapeHtml(profile.city)} | 🧬 ${escapeHtml(profile.gender)}\n` +
    `💘 Looking for: <b>${escapeHtml(profile.preferredGender)}</b> (${profile.preferredAgeMin}-${profile.preferredAgeMax})\n` +
    `🏷️ Status: <b>${vipTag}</b> • 👁️ ${visibility}\n` +
    `📊 Completion: <b>${profile.completionPercentage}%</b>\n\n` +
    `📝 ${escapeHtml(profile.bio || 'No biography yet')}\n` +
    `🎯 Interests: ${escapeHtml((profile.interests || []).join(', ') || 'None')}`;

  const keyboard = Markup.inlineKeyboard([
    [Markup.button.callback('✏️ Edit Name', 'prof:edit:name')],
    [Markup.button.callback('📸 Change Profile Photo', 'prof:edit:photo')],
    [
      Markup.button.callback('📝 Edit Bio', 'prof:edit:bio'),
      Markup.button.callback('📍 Change City', 'prof:edit:city'),
    ],
    [
      Markup.button.callback('🎯 Edit Interests', 'prof:edit:interests'),
      Markup.button.callback('💘 Match Prefs', 'prof:edit:prefs'),
    ],
    [
      Markup.button.callback('🚀 Boost Profile', 'prof:boost'),
      Markup.button.callback(
        profile.isVisible ? '⏸️ Pause Visibility' : '▶️ Resume Visibility',
        'prof:toggle_pause'
      ),
    ],
    [Markup.button.callback('🗑️ Delete Account', 'prof:delete_confirm')],
    [Markup.button.callback('🏠 Main Menu', 'menu:home')],
  ]);

  const primaryPhoto = profile.photos?.[0]?.fileId || null;
  return safeSendPhotoOrText(ctx, primaryPhoto, caption, keyboard);
}

function registerProfileHandlers(bot) {
  bot.action('menu:profile', async (ctx) => {
    await safeAnswerCb(ctx);
    ctx.session.awaitingInput = null;
    return showOwnProfile(ctx);
  });

  bot.action(/^prof:edit:(name|bio|city|interests)$/, async (ctx) => {
    await safeAnswerCb(ctx);
    const field = ctx.match[1];
    ctx.session.awaitingInput = `prof:${field}`;
    const prompts = {
      name: '✏️ Send your new <b>display name</b>:',
      bio: '📝 Send your new <b>biography</b> (10–500 characters):',
      city: '📍 Send your new <b>city</b>:',
      interests: '🎯 Send your updated <b>interests</b> separated by commas:',
    };
    return ctx.reply(prompts[field], { parse_mode: 'HTML', ...backToMenuKeyboard('❌ Cancel') });
  });

  bot.action('prof:edit:photo', async (ctx) => {
    await safeAnswerCb(ctx);
    ctx.session.awaitingInput = 'prof:photo';
    return ctx.reply(
      '📸 Send one new profile photo. It will be shown to eligible members viewing your profile.',
      {
        ...Markup.inlineKeyboard([
          [Markup.button.callback('🗑️ Remove current photo', 'prof:photo:remove')],
          [Markup.button.callback('❌ Cancel', 'menu:profile')],
        ]),
      }
    );
  });

  bot.action('prof:photo:remove', async (ctx) => {
    await safeAnswerCb(ctx);
    await profilesService.upsertProfile(ctx.state.dbUser._id, { photos: [] });
    ctx.session.awaitingInput = null;
    await ctx.reply('✅ Profile photo removed.');
    return showOwnProfile(ctx);
  });

  bot.action('prof:edit:prefs', async (ctx) => {
    await safeAnswerCb(ctx);
    return ctx.reply(
      '💘 Choose your preferred gender:',
      preferredGenderKeyboard('prof:pref_gender')
    );
  });

  bot.action(/^prof:pref_gender:(male|female|non_binary|all)$/, async (ctx) => {
    await safeAnswerCb(ctx);
    const { profile } = await profilesService.getOwnProfile(ctx.state.dbUser._id);
    await profilesService.upsertProfile(ctx.state.dbUser._id, {
      displayName: profile.displayName,
      gender: profile.gender,
      age: profile.age,
      city: profile.city,
      preferredGender: ctx.match[1],
    });
    ctx.session.awaitingInput = 'prof:pref_age_range';
    return ctx.reply('🎚️ Now send your preferred age range (e.g. <code>20-35</code>):', {
      parse_mode: 'HTML',
    });
  });

  bot.action('prof:boost', async (ctx) => {
    await safeAnswerCb(ctx);
    try {
      await profilesService.boostProfile(ctx.state.dbUser._id);
      return ctx.reply('🚀 Your profile is now boosted for 24 hours!', mainMenuKeyboard());
    } catch (err) {
      return ctx.reply(`⚠️ ${escapeHtml(err.message)}`, {
        parse_mode: 'HTML',
        ...backToMenuKeyboard(),
      });
    }
  });

  bot.action('prof:toggle_pause', async (ctx) => {
    await safeAnswerCb(ctx);
    const { profile } = await profilesService.getOwnProfile(ctx.state.dbUser._id);
    const nextPaused = Boolean(profile?.isVisible);
    const updatedUser = await usersService.setProfilePaused(ctx.state.dbUser._id, nextPaused);
    ctx.state.dbUser = updatedUser;
    await ctx.reply(
      nextPaused
        ? '⏸️ Your profile visibility is now paused.'
        : '▶️ Your profile is visible again!'
    );
    return showOwnProfile(ctx);
  });

  bot.action('prof:delete_confirm', async (ctx) => {
    await safeAnswerCb(ctx);
    return ctx.reply(
      '⚠️ <b>Delete Account?</b>\n\nThis action permanently deactivates your account and hides your profile from all members.',
      {
        parse_mode: 'HTML',
        ...Markup.inlineKeyboard([
          [Markup.button.callback('🗑️ Yes, Delete My Account', 'prof:delete_execute')],
          [Markup.button.callback('↩️ Cancel', 'menu:profile')],
        ]),
      }
    );
  });

  bot.action('prof:delete_execute', async (ctx) => {
    await safeAnswerCb(ctx);
    await usersService.deleteUserAccount(ctx.state.dbUser._id);
    ctx.session = {};
    return ctx.reply(
      'Your account has been deleted. Send /start if you ever choose to register again.'
    );
  });
}

async function handleProfileTextOrMedia(ctx) {
  const step = ctx.session.awaitingInput;
  if (!step || !step.startsWith('prof:')) return false;

  const { profile } = await profilesService.getOwnProfile(ctx.state.dbUser._id);
  const basePayload = {
    displayName: profile.displayName,
    gender: profile.gender,
    age: profile.age,
    city: profile.city,
  };
  const text = ctx.message?.text?.trim() || '';

  if (step === 'prof:photo') {
    const photos = ctx.message?.photo;
    if (!Array.isArray(photos) || photos.length === 0) {
      await ctx.reply('❌ Please send an image photo.');
      return true;
    }
    const largest = photos[photos.length - 1];
    await profilesService.upsertProfile(ctx.state.dbUser._id, {
      photos: [{ fileId: largest.file_id, isPrimary: true }],
    });
  } else if (step === 'prof:name') {
    await profilesService.upsertProfile(ctx.state.dbUser._id, {
      ...basePayload,
      displayName: text,
    });
  } else if (step === 'prof:bio') {
    await profilesService.upsertProfile(ctx.state.dbUser._id, {
      ...basePayload,
      bio: text,
    });
  } else if (step === 'prof:city') {
    await profilesService.upsertProfile(ctx.state.dbUser._id, {
      ...basePayload,
      city: text,
    });
  } else if (step === 'prof:interests') {
    const interests = text
      .split(',')
      .map((i) => i.trim())
      .filter(Boolean)
      .slice(0, 15);
    await profilesService.upsertProfile(ctx.state.dbUser._id, {
      ...basePayload,
      interests,
    });
  } else if (step === 'prof:photo') {
    const photos = ctx.message?.photo;
    if (!Array.isArray(photos) || photos.length === 0) {
      await ctx.reply('❌ Please send an image photo.');
      return true;
    }
    const largest = photos[photos.length - 1];
    await profilesService.upsertProfile(ctx.state.dbUser._id, {
      ...basePayload,
      photos: [{ fileId: largest.file_id, isPrimary: true }],
    });
  } else if (step === 'prof:pref_age_range') {
    const match = /^(\d{2})\s*[-–]\s*(\d{2,3})$/.exec(text);
    if (!match) {
      await ctx.reply('❌ Use format <code>20-35</code>.', { parse_mode: 'HTML' });
      return true;
    }
    const minAge = Number.parseInt(match[1], 10);
    const maxAge = Number.parseInt(match[2], 10);
    if (minAge < MIN_ADULT_AGE || maxAge > MAX_ALLOWED_AGE || minAge > maxAge) {
      await ctx.reply(`❌ Age range must be between ${MIN_ADULT_AGE} and ${MAX_ALLOWED_AGE}.`);
      return true;
    }
    await profilesService.upsertProfile(ctx.state.dbUser._id, {
      ...basePayload,
      preferredAgeMin: minAge,
      preferredAgeMax: maxAge,
    });
  } else {
    return false;
  }

  ctx.session.awaitingInput = null;
  await ctx.reply('✅ Profile updated!');
  await showOwnProfile(ctx);
  return true;
}

module.exports = {
  showOwnProfile,
  registerProfileHandlers,
  handleProfileTextOrMedia,
};
