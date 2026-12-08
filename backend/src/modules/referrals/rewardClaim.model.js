'use strict';

const mongoose = require('mongoose');

const rewardClaimSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    rewardType: {
      type: String,
      enum: ['daily_checkin', 'profile_completion', 'promo_campaign', 'referral_bonus'],
      required: true,
    },
    claimKey: {
      type: String,
      required: true,
      unique: true,
    },
    coinsAwarded: {
      type: Number,
      required: true,
      min: 1,
    },
    transactionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Transaction',
      required: true,
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    versionKey: false,
  }
);

rewardClaimSchema.index({ userId: 1, rewardType: 1, createdAt: -1 });

module.exports = mongoose.model('RewardClaim', rewardClaimSchema);
