'use strict';

const { Markup } = require('telegraf');
const walletService = require('../../modules/wallet/wallet.service');
const coinsService = require('../../modules/coins/coins.service');
const paymentsService = require('../../modules/payments/payments.service');
const { backToMenuKeyboard } = require('../keyboards/mainMenu.keyboard');
const { escapeHtml, safeAnswerCb } = require('../utils/safeReply');

async function showWalletMenu(ctx) {
  const wallet = await walletService.getWalletSummary(ctx.state.dbUser._id);
  const text =
    '👛 <b>Your Wallet</b>\n\n' +
    `🪙 Coin Balance: <b>${wallet.coinBalance}</b>\n` +
    `💵 Fiat Balance: <b>${Number(wallet.fiatBalance).toFixed(2)} ${escapeHtml(wallet.currency)}</b>\n` +
    `📈 Total Purchased Coins: <b>${wallet.totalPurchasedCoins}</b>\n` +
    `📉 Total Spent Coins: <b>${wallet.totalSpentCoins}</b>`;

  return ctx.reply(text, {
    parse_mode: 'HTML',
    ...Markup.inlineKeyboard([
      [
        Markup.button.callback('🪙 Buy Coins', 'menu:buy_coins'),
        Markup.button.callback('🏦 Manual Recharge', 'pay:start_manual'),
      ],
      [
        Markup.button.callback('📜 Transaction History', 'wallet:txs'),
        Markup.button.callback('🧾 Payment Status', 'pay:my_list'),
      ],
      [Markup.button.callback('🏠 Main Menu', 'menu:home')],
    ]),
  });
}

async function showCoinStore(ctx) {
  const packages = await coinsService.listCoinPackages({ activeOnly: true });
  if (!packages.length) {
    return ctx.reply('No coin packages are currently active.', backToMenuKeyboard());
  }

  const lines = packages.map((pkg) => {
    const bonus = pkg.bonusCoins ? ` (+${pkg.bonusCoins} bonus)` : '';
    return `• <b>${escapeHtml(pkg.name)}</b>: ${pkg.coins} coins${bonus} — <b>${pkg.priceFiat} ${escapeHtml(pkg.currency)}</b>`;
  });

  const rows = packages.map((pkg) => [
    Markup.button.callback(
      `🪙 ${pkg.name} (${pkg.coins + (pkg.bonusCoins || 0)} coins - $${pkg.priceFiat})`,
      `coins:pkg:${pkg._id}`
    ),
  ]);
  rows.push([Markup.button.callback('🏠 Main Menu', 'menu:home')]);

  return ctx.reply(`🪙 <b>Coin Store</b>\n\n${lines.join('\n')}`, {
    parse_mode: 'HTML',
    ...Markup.inlineKeyboard(rows),
  });
}

function registerWalletHandlers(bot) {
  bot.action('menu:wallet', async (ctx) => {
    await safeAnswerCb(ctx);
    return showWalletMenu(ctx);
  });

  bot.action('menu:buy_coins', async (ctx) => {
    await safeAnswerCb(ctx);
    return showCoinStore(ctx);
  });

  bot.action('wallet:txs', async (ctx) => {
    await safeAnswerCb(ctx);
    const history = await walletService.getLedgerHistory(ctx.state.dbUser._id, { limit: 10 });
    if (!history.items.length) {
      return ctx.reply('📜 No transactions recorded yet.', backToMenuKeyboard());
    }

    const lines = history.items.map((tx) => {
      const date = new Date(tx.createdAt).toISOString().slice(0, 10);
      return `• <code>${date}</code> | <b>${escapeHtml(tx.type)}</b> | ${tx.amount} ${escapeHtml(tx.currencyType)} — ${escapeHtml(tx.description || '')}`;
    });

    return ctx.reply(`📜 <b>Recent Transactions</b>\n\n${lines.join('\n')}`, {
      parse_mode: 'HTML',
      ...backToMenuKeyboard(),
    });
  });

  bot.action(/^coins:pkg:([a-f0-9]{24})$/i, async (ctx) => {
    await safeAnswerCb(ctx);
    const pkgId = ctx.match[1];
    const packages = await coinsService.listCoinPackages({ activeOnly: true });
    const pkg = packages.find((p) => String(p._id) === pkgId);
    if (!pkg) {
      return ctx.reply('Package is no longer available.', backToMenuKeyboard());
    }

    const total = pkg.coins + (pkg.bonusCoins || 0);
    return ctx.reply(
      `📦 <b>${escapeHtml(pkg.name)}</b>\n\n` +
        `• Base Coins: ${pkg.coins}\n` +
        `• Bonus Coins: ${pkg.bonusCoins || 0}\n` +
        `• Total: <b>${total} coins</b>\n` +
        `• Price: <b>${pkg.priceFiat} ${escapeHtml(pkg.currency)}</b>\n\n` +
        'Choose your payment method:',
      {
        parse_mode: 'HTML',
        ...Markup.inlineKeyboard([
          [Markup.button.callback('💵 Buy with Fiat Balance', `coins:buy_fiat:${pkg._id}`)],
          [Markup.button.callback('🏦 Manual Bank Transfer', `pay:pkg:${pkg._id}`)],
          [Markup.button.callback('⬅️ Back to Store', 'menu:buy_coins')],
        ]),
      }
    );
  });

  bot.action(/^coins:buy_fiat:([a-f0-9]{24})$/i, async (ctx) => {
    await safeAnswerCb(ctx);
    const pkgId = ctx.match[1];
    const res = await coinsService.purchasePackageWithFiat({
      userId: ctx.state.dbUser._id,
      packageId: pkgId,
      idempotencyKey: `tg_fiat_${ctx.from.id}_${pkgId}_${Math.floor(Date.now() / 5000)}`,
    });

    return ctx.reply(
      `✅ Purchase complete! New coin balance: <b>${res.wallet.coinBalance}</b>.`,
      { parse_mode: 'HTML', ...backToMenuKeyboard() }
    );
  });

  bot.action('pay:start_manual', async (ctx) => {
    await safeAnswerCb(ctx);
    return showCoinStore(ctx);
  });

  bot.action(/^pay:pkg:([a-f0-9]{24})$/i, async (ctx) => {
    await safeAnswerCb(ctx);
    const pkgId = ctx.match[1];
    const [instructions, packages] = await Promise.all([
      paymentsService.getBankTransferInstructions(),
      coinsService.listCoinPackages({ activeOnly: true }),
    ]);
    const pkg = packages.find((p) => String(p._id) === pkgId);
    if (!pkg) {
      return ctx.reply('Selected package not found.', backToMenuKeyboard());
    }

    ctx.session.paymentDraft = { packageId: String(pkg._id), amountFiat: pkg.priceFiat };
    ctx.session.awaitingInput = 'pay:ref';

    const bank = instructions.bankAccount || {};
    return ctx.reply(
      `🏦 <b>Manual Bank Transfer Instructions</b>\n\n` +
        `• Package: <b>${escapeHtml(pkg.name)}</b> (${pkg.priceFiat} ${escapeHtml(pkg.currency)})\n` +
        `• Bank: <b>${escapeHtml(bank.bankName || '')}</b>\n` +
        `• Account Holder: <b>${escapeHtml(bank.accountHolder || '')}</b>\n` +
        `• Account / IBAN: <code>${escapeHtml(bank.iban || bank.accountNumber || '')}</code>\n\n` +
        `${escapeHtml(instructions.instructions)}\n\n` +
        `➡️ Step 1/2: After transferring, reply with your <b>bank transfer reference number</b>:`,
      { parse_mode: 'HTML', ...backToMenuKeyboard('❌ Cancel') }
    );
  });

  bot.action('pay:skip_proof', async (ctx) => {
    await safeAnswerCb(ctx);
    const draft = ctx.session.paymentDraft;
    if (!draft?.referenceNumber) {
      return ctx.reply('No active payment draft found.', backToMenuKeyboard());
    }

    const { payment } = await paymentsService.createManualPaymentRequest({
      userId: ctx.state.dbUser._id,
      packageId: draft.packageId,
      amountFiat: draft.amountFiat,
      referenceNumber: draft.referenceNumber,
    });

    ctx.session.paymentDraft = null;
    ctx.session.awaitingInput = null;
    return ctx.reply(
      `⏳ Payment request <code>${escapeHtml(payment.referenceNumber)}</code> submitted with status <b>PENDING</b>.\n\nAn administrator will review and verify the transfer before crediting your wallet.`,
      { parse_mode: 'HTML', ...backToMenuKeyboard() }
    );
  });

  bot.action('pay:my_list', async (ctx) => {
    await safeAnswerCb(ctx);
    const data = await paymentsService.listPayments({ userId: ctx.state.dbUser._id, limit: 10 });
    if (!data.items.length) {
      return ctx.reply('🧾 You have not submitted any payment requests yet.', backToMenuKeyboard());
    }

    const lines = data.items.map((p) => {
      const date = new Date(p.createdAt).toISOString().slice(0, 10);
      return `• <code>${date}</code> | Ref: <code>${escapeHtml(p.referenceNumber)}</code> | ${p.amountFiat} ${escapeHtml(p.currency)} | <b>${escapeHtml(p.status.toUpperCase())}</b>`;
    });

    return ctx.reply(`🧾 <b>Your Payment Requests</b>\n\n${lines.join('\n')}`, {
      parse_mode: 'HTML',
      ...backToMenuKeyboard(),
    });
  });
}

async function handleWalletTextOrMedia(ctx) {
  const step = ctx.session.awaitingInput;
  if (!step || !step.startsWith('pay:')) return false;

  ctx.session.paymentDraft = ctx.session.paymentDraft || {};

  if (step === 'pay:ref') {
    const ref = ctx.message?.text?.trim() || '';
    if (ref.length < 4) {
      await ctx.reply('❌ Reference number must be at least 4 characters.');
      return true;
    }
    ctx.session.paymentDraft.referenceNumber = ref;
    ctx.session.awaitingInput = 'pay:proof';
    await ctx.reply(
      '📸 Step 2/2: Please send a <b>screenshot/photo of your transfer receipt</b> (or tap Skip):',
      {
        parse_mode: 'HTML',
        ...Markup.inlineKeyboard([[Markup.button.callback('⏭️ Submit Without Photo', 'pay:skip_proof')]]),
      }
    );
    return true;
  }

  if (step === 'pay:proof') {
    const photos = ctx.message?.photo;
    const doc = ctx.message?.document;
    const proofFileId = photos?.length
      ? photos[photos.length - 1].file_id
      : doc?.file_id || null;

    if (!proofFileId) {
      await ctx.reply('❌ Please send a receipt photo/document or tap Submit Without Photo.');
      return true;
    }

    const draft = ctx.session.paymentDraft;
    const { payment } = await paymentsService.createManualPaymentRequest({
      userId: ctx.state.dbUser._id,
      packageId: draft.packageId,
      amountFiat: draft.amountFiat,
      referenceNumber: draft.referenceNumber,
      proofFileId,
    });

    ctx.session.paymentDraft = null;
    ctx.session.awaitingInput = null;
    await ctx.reply(
      `⏳ Payment request <code>${escapeHtml(payment.referenceNumber)}</code> submitted (<b>PENDING</b>).\n\n` +
        'Your wallet will be credited once an administrator verifies your bank transfer.',
      { parse_mode: 'HTML', ...backToMenuKeyboard() }
    );
    return true;
  }

  return false;
}

module.exports = {
  showWalletMenu,
  showCoinStore,
  registerWalletHandlers,
  handleWalletTextOrMedia,
};
