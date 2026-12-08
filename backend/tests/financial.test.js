'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { connectTestDb, resetTestDb, disconnectTestDb } = require('./helpers/testDb');
const { CURRENCY_TYPE, TRANSACTION_TYPE, PAYMENT_STATUS } = require('../src/config/constants');
const usersService = require('../src/modules/users/users.service');
const walletService = require('../src/modules/wallet/wallet.service');
const coinsService = require('../src/modules/coins/coins.service');
const paymentsService = require('../src/modules/payments/payments.service');
const { Transaction } = require('../src/modules/transactions');
const { AdminUser } = require('../src/modules/users');

test.before(async () => {
  await connectTestDb();
});

test.beforeEach(async () => {
  await resetTestDb();
});

test.after(async () => {
  await disconnectTestDb();
});

test('Wallet enforces segregated balances, idempotency, concurrency safety, and immutable ledger', async () => {
  const { user } = await usersService.registerOrFetchTelegramUser({ telegramId: 'fin-1001' });

  const credit1 = await walletService.creditWallet({
    userId: user._id,
    currencyType: CURRENCY_TYPE.COIN,
    amount: 100,
    type: TRANSACTION_TYPE.PURCHASE,
    idempotencyKey: 'credit-key-1',
    description: 'Initial coin top-up',
  });
  assert.equal(credit1.wallet.coinBalance, 100);
  assert.equal(credit1.wallet.fiatBalance, 0);
  assert.equal(credit1.idempotentReplay, false);

  // Duplicate idempotent credit must NOT add coins twice
  const creditReplay = await walletService.creditWallet({
    userId: user._id,
    currencyType: CURRENCY_TYPE.COIN,
    amount: 100,
    type: TRANSACTION_TYPE.PURCHASE,
    idempotencyKey: 'credit-key-1',
    description: 'Initial coin top-up',
  });
  assert.equal(creditReplay.idempotentReplay, true);
  assert.equal(creditReplay.wallet.coinBalance, 100);

  // Concurrent debits of 30 coins x 5 = 150 requested from 100 balance -> only 3 succeed, final balance = 10
  const results = await Promise.allSettled(
    Array.from({ length: 5 }, (_, idx) =>
      walletService.debitWallet({
        userId: user._id,
        currencyType: CURRENCY_TYPE.COIN,
        amount: 30,
        type: TRANSACTION_TYPE.DEBIT,
        idempotencyKey: `concurrent-debit-${idx}`,
        description: 'Concurrent test debit',
      })
    )
  );

  const fulfilled = results.filter((r) => r.status === 'fulfilled');
  const rejected = results.filter((r) => r.status === 'rejected');
  assert.equal(fulfilled.length, 3);
  assert.equal(rejected.length, 2);

  const summary = await walletService.getWalletSummary(user._id);
  assert.equal(summary.coinBalance, 10);

  // Ledger immutability check
  await assert.rejects(async () => {
    await Transaction.updateOne({ userId: user._id }, { $set: { amount: 999 } });
  }, /immutable/);

  // Refund one debit
  const txToRefund = fulfilled[0].value.transaction._id;
  const refundRes = await walletService.refundTransaction({
    transactionId: txToRefund,
    reason: 'Service rollback',
  });
  assert.equal(refundRes.wallet.coinBalance, 40);
});

test('Manual bank transfer never auto-credits on upload, detects duplicates, and credits once on approval', async () => {
  const { user } = await usersService.registerOrFetchTelegramUser({ telegramId: 'pay-2001' });
  const admin = await AdminUser.findOne({}).lean();
  const packages = await coinsService.listCoinPackages({ activeOnly: true });
  const basicPkg = packages.find((p) => p.slug === 'basic');
  assert.ok(basicPkg);

  const { payment } = await paymentsService.createManualPaymentRequest({
    userId: user._id,
    packageId: basicPkg._id,
    referenceNumber: 'TXN-998877',
    proofFileId: 'tg-photo-file-abc',
    bankName: 'Demo Bank',
    senderAccountName: 'Alice',
  });
  assert.equal(payment.status, PAYMENT_STATUS.PENDING);

  // Wallet must still be 0 before admin approval
  const walletBefore = await walletService.getWalletSummary(user._id);
  assert.equal(walletBefore.coinBalance, 0);

  // Duplicate reference number must fail
  await assert.rejects(
    async () =>
      paymentsService.createManualPaymentRequest({
        userId: user._id,
        packageId: basicPkg._id,
        referenceNumber: 'TXN-998877',
        proofFileId: 'tg-photo-file-other',
      }),
    /already been submitted/
  );

  // Duplicate proof must fail
  await assert.rejects(
    async () =>
      paymentsService.createManualPaymentRequest({
        userId: user._id,
        packageId: basicPkg._id,
        referenceNumber: 'TXN-NEW-REF',
        proofFileId: 'tg-photo-file-abc',
      }),
    /Duplicate payment proof/
  );

  // Approve payment -> credits exactly once
  const approval = await paymentsService.approvePayment({
    paymentId: payment._id,
    adminId: admin._id,
    adminNotes: 'Verified on bank statement',
  });
  assert.equal(approval.payment.status, PAYMENT_STATUS.APPROVED);
  assert.equal(approval.wallet.coinBalance, basicPkg.coins + basicPkg.bonusCoins);

  // Second approval must fail
  await assert.rejects(
    async () =>
      paymentsService.approvePayment({
        paymentId: payment._id,
        adminId: admin._id,
      }),
    /already been approved/
  );
});

test('Coin package purchase with fiat balance and admin wallet adjustment require valid inputs', async () => {
  const { user } = await usersService.registerOrFetchTelegramUser({ telegramId: 'fiat-3001' });
  const admin = await AdminUser.findOne({}).lean();
  const packages = await coinsService.listCoinPackages({ activeOnly: true });
  const basicPkg = packages.find((p) => p.slug === 'basic');

  await walletService.adminAdjustWallet({
    userId: user._id,
    currencyType: CURRENCY_TYPE.FIAT,
    delta: 20,
    reason: 'Manual fiat top-up for testing',
    adminId: admin._id,
  });

  const purchase = await coinsService.purchasePackageWithFiat({
    userId: user._id,
    packageId: basicPkg._id,
    idempotencyKey: 'buy-basic-1',
  });

  assert.equal(purchase.wallet.coinBalance, basicPkg.coins + basicPkg.bonusCoins);
  assert.ok(purchase.wallet.fiatBalance < 20);
});
