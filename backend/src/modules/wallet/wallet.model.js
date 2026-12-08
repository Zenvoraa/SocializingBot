'use strict';

const mongoose = require('mongoose');

const walletSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      unique: true,
    },
    currency: {
      type: String,
      default: 'USD',
      uppercase: true,
      trim: true,
    },
    fiatBalance: {
      type: Number,
      default: 0,
      min: 0,
    },
    coinBalance: {
      type: Number,
      default: 0,
      min: 0,
      validate: {
        validator: Number.isInteger,
        message: 'coinBalance must be an integer',
      },
    },
    totalPurchasedCoins: {
      type: Number,
      default: 0,
      min: 0,
    },
    totalSpentCoins: {
      type: Number,
      default: 0,
      min: 0,
    },
    totalEarnedCoins: {
      type: Number,
      default: 0,
      min: 0,
    },
    isFrozen: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: true,
    optimisticConcurrency: true,
  }
);

module.exports = mongoose.model('Wallet', walletSchema);
