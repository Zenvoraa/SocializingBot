'use strict';

const { AdminUser } = require('../../modules/users');
const { adminService } = require('../../modules/admin');
const channelMembershipService = require('../../modules/bot/channelMembership.service');

async function persistConfig(ctx, config) {
  const admin = await AdminUser.findOne({ telegramId: String(ctx.from.id), isActive: true }).lean();
  await adminService.updateSetting({
    key: channelMembershipService.SETTING_KEY,
    category: 'bot',
    description: 'Channels users must join before using bot features',
    value: config,
    adminId: admin ? admin._id : null,
  });
}

async function registerChannelMembershipHandlers(bot) {
  bot.command('channels', async (ctx) => {
    const admin = await AdminUser.findOne({ telegramId: String(ctx.from.id), isActive: true }).lean();
    if (!admin) return ctx.reply('You do not have administrator access.');

    const text = String(ctx.message.text || '').trim();
    const parts = text.split(/\s+/);
    const action = (parts[1] || 'list').toLowerCase();
    const config = await channelMembershipService.getRequiredChannels();

    if (action === 'enable') {
      if (config.channels.length === 0) {
        return ctx.reply('Add at least one channel first: /channels add @channel');
      }
      try {
        const verifiedChannels = await Promise.all(
          config.channels.map((channel) => channelMembershipService.verifyChannel(channel, ctx.telegram))
        );
        await persistConfig(ctx, { enabled: true, channels: verifiedChannels });
        return ctx.reply('Mandatory channel membership is now enabled. Bot administrator access was verified for every channel.');
      } catch (error) {
        return ctx.reply('Could not enable mandatory membership: ' + error.message);
      }
    }

    if (action === 'disable') {
      await persistConfig(ctx, { ...config, enabled: false });
      return ctx.reply('Mandatory channel membership is now disabled.');
    }

    if (action === 'add') {
      const raw = text.slice(text.toLowerCase().indexOf('add') + 3).trim();
      const values = raw.split('|').map((value) => value.trim());
      const chatId = values[0];
      const joinUrl = values[1] || '';
      if (!chatId) return ctx.reply('Usage: /channels add @channel or /channels add -1001234567890 | https://t.me/+invite');
      if (config.channels.length >= 3) return ctx.reply('You can configure up to 3 channels.');
      try {
        const channel = await channelMembershipService.verifyChannel({ chatId, joinUrl }, ctx.telegram);
        if (config.channels.some((item) => item.chatId === channel.chatId)) {
          return ctx.reply('This channel is already configured.');
        }
        await persistConfig(ctx, { ...config, channels: [...config.channels, channel] });
        return ctx.reply('Channel added: ' + channel.title + '\nThe bot administrator role has been verified.');
      } catch (error) {
        return ctx.reply('Could not add channel: ' + error.message);
      }
    }

    if (action === 'remove') {
      const chatId = parts.slice(2).join(' ').trim();
      if (!chatId) return ctx.reply('Usage: /channels remove @channel or /channels remove -1001234567890');
      const channels = config.channels.filter((channel) => channel.chatId !== chatId);
      if (channels.length === config.channels.length) return ctx.reply('Channel not found in the required channel list.');
      await persistConfig(ctx, { ...config, channels, enabled: config.enabled && channels.length > 0 });
      return ctx.reply('Channel removed.');
    }

    const list = config.channels.length
      ? config.channels.map((channel, index) => (index + 1) + '. ' + channel.title + ' — ' + channel.chatId).join('\n')
      : 'No channels configured.';
    return ctx.reply(
      'Required channel membership: ' + (config.enabled ? 'ENABLED' : 'DISABLED') + '\n\n' + list +
      '\n\nCommands:\n' +
      '/channels add @channel\n' +
      '/channels add -1001234567890 | https://t.me/+invite\n' +
      '/channels remove -1001234567890\n' +
      '/channels enable\n' +
      '/channels disable\n\n' +
      'The bot must be an administrator in every required channel. Maximum: 3 channels.'
    );
  });
}

module.exports = { registerChannelMembershipHandlers };
