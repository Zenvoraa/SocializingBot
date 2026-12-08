'use strict';

const mongoose = require('mongoose');

const subscriptionPlanSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },
    slug: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    durationDays: {
      type: Number,
      required: true,
      min: 1,
    },
    priceCoins: {
      type: Number,
      required: true,
      min: 0,
    },
    priceFiat: {
      type: Number,
      default: 0,
      min: 0,
    },
    benefits: {
      extraDiscoveryLimit: { type: Number, default: 50 },
      advancedFilters: { type: Boolean, default: true },
      dailyMatchLimit: { type: Number, default: 30 },
      vipBadge: { type: Boolean, default: true },
      priorityVisibility: { type: Boolean, default: true },
    },
    description: {
      type: String,
      default: '',
    },
    isActive: {
      type: Boolean,
      default: true,
      index: true,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

module.exports = mongoose.model('SubscriptionPlan', subscriptionPlanSchema);
