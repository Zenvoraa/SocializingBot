'use strict';

const mongoose = require('mongoose');
const { PAYMENT_STATUS, PAYMENT_METHOD } = require('../../config/constants');

const paymentSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    packageId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'CoinPackage',
      default: null,
    },
    method: {
      type: String,
      enum: Object.values(PAYMENT_METHOD),
      default: PAYMENT_METHOD.MANUAL_BANK_TRANSFER,
    },
    amountFiat: {
      type: Number,
      required: true,
      min: 0.01,
    },
    currency: {
      type: String,
      default: 'USD',
      uppercase: true,
      trim: true,
    },
    coinsToCredit: {
      type: Number,
      default: 0,
      min: 0,
    },
    referenceNumber: {
      type: String,
      required: true,
      trim: true,
    },
    proofFileId: {
      type: String,
      default: null,
    },
    proofUrl: {
      type: String,
      default: null,
    },
    proofHash: {
      type: String,
      default: null,
      index: true,
    },
    bankName: {
      type: String,
      trim: true,
      default: '',
    },
    senderAccountName: {
      type: String,
      trim: true,
      default: '',
    },
    status: {
      type: String,
      enum: Object.values(PAYMENT_STATUS),
      default: PAYMENT_STATUS.PENDING,
      index: true,
    },
    idempotencyKey: {
      type: String,
      trim: true,
      unique: true,
      sparse: true,
    },
    reviewedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'AdminUser',
      default: null,
    },
    reviewedAt: {
      type: Date,
      default: null,
    },
    rejectionReason: {
      type: String,
      default: null,
    },
    adminNotes: {
      type: String,
      default: null,
    },
    creditedTransactionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Transaction',
      default: null,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

paymentSchema.index({ status: 1, createdAt: -1 });
paymentSchema.index({ status: 1, reviewedAt: 1 });
paymentSchema.index({ userId: 1, createdAt: -1 });
paymentSchema.index(
  { referenceNumber: 1 },
  {
    unique: true,
    partialFilterExpression: {
      status: { $in: [PAYMENT_STATUS.PENDING, PAYMENT_STATUS.APPROVED] },
    },
  }
);

module.exports = mongoose.model('Payment', paymentSchema);
