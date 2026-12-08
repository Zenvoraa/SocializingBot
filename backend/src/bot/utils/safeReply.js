'use strict';

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

async function safeAnswerCb(ctx, text = undefined, showAlert = false) {
  if (typeof ctx.answerCbQuery === 'function') {
    await ctx.answerCbQuery(text, { show_alert: showAlert }).catch(() => {});
  }
}

async function sendOrEditMessage(ctx, text, extra = {}) {
  const options = { parse_mode: 'HTML', ...extra };
  if (ctx.callbackQuery?.message && typeof ctx.editMessageText === 'function') {
    try {
      return await ctx.editMessageText(text, options);
    } catch {
      // Fallback to reply if message is a photo or unchanged
    }
  }
  return ctx.reply(text, options);
}

async function safeSendPhotoOrText(ctx, fileId, caption, extra = {}) {
  const options = { parse_mode: 'HTML', caption, ...extra };
  if (fileId && !String(fileId).startsWith('placeholder_') && typeof ctx.replyWithPhoto === 'function') {
    try {
      return await ctx.replyWithPhoto(fileId, options);
    } catch {
      // Fallback to text card if Telegram file_id is unavailable/invalid
    }
  }
  return ctx.reply(caption, { parse_mode: 'HTML', ...extra });
}

module.exports = {
  escapeHtml,
  safeAnswerCb,
  sendOrEditMessage,
  safeSendPhotoOrText,
};
