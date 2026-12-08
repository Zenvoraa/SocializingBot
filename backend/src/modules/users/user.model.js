'use strict';

const mongoose = require('mongoose');
const { ACCOUNT_STATUS, VERIFICATION_STATUS } = require('../../config/constants');

const userSchema = new mongoose.Schema(
  {
    telegramId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    username: {
      type: String,
      trim: true,
      default: null,
    },
    firstName: {
      type: String,
      trim: true,
      default: null,
    },
    lastName: {
      type: String,
      trim: true,
      default: null,
    },
    languageCode: {
      type: String,
      enum: ['en', 'fa'],
      default: 'en',
    },
    languageSelected: {
      type: Boolean,
      default: false,
    },
    accountStatus: {
      type: String,
      enum: Object.values(ACCOUNT_STATUS),
      default: ACCOUNT_STATUS.PENDING_VERIFICATION,
      index: true,
    },
    verificationStatus: {
      type: String,
      enum: Object.values(VERIFICATION_STATUS),
      default: VERIFICATION_STATUS.UNVERIFIED,
      index: true,
    },
    isAdultConfirmed: {
      type: Boolean,
      default: false,
    },
    adultVerifiedAt: {
      type: Date,
      default: null,
    },
    termsAccepted: {
      type: Boolean,
      default: false,
    },
    termsAcceptedAt: {
      type: Date,
      default: null,
    },
    profileCompleted: {
      type: Boolean,
      default: false,
    },
    registrationStep: {
      type: String,
      default: 'start',
    },
    isVip: {
      type: Boolean,
      default: false,
    },
    vipExpiresAt: {
      type: Date,
      default: null,
    },
    isOnline: {
      type: Boolean,
      default: false,
    },
    lastActiveAt: {
      type: Date,
      default: Date.now,
    },
    suspensionReason: {
      type: String,
      default: null,
    },
    suspendedUntil: {
      type: Date,
      default: null,
    },
    deletedAt: {
      type: Date,
      default: null,
    },
    referralCode: {
      type: String,
      trim: true,
      uppercase: true,
      unique: true,
      sparse: true,
    },
    referredBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    privacySettings: {
      hideOnlineStatus: { type: Boolean, default: false },
      allowDirectMessages: { type: Boolean, default: true },
      allowGifts: { type: Boolean, default: true },
      showCity: { type: Boolean, default: true },
    },
    notificationSettings: {
      matches: { type: Boolean, default: true },
      messages: { type: Boolean, default: true },
      gifts: { type: Boolean, default: true },
      promotions: { type: Boolean, default: true },
      system: { type: Boolean, default: true },
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

userSchema.index({ accountStatus: 1, lastActiveAt: -1 });
userSchema.index({ accountStatus: 1, verificationStatus: 1, profileCompleted: 1, lastActiveAt: -1 });
userSchema.index({ isVip: 1, vipExpiresAt: 1 });
userSchema.index({ referredBy: 1 });
userSchema.index({ createdAt: 1 });
userSchema.index({ lastActiveAt: -1 });

userSchema.methods.isEligibleForDating = function isEligibleForDating() {
  return (
    this.termsAccepted &&
    this.isAdultConfirmed &&
    this.verificationStatus === VERIFICATION_STATUS.VERIFIED &&
    this.accountStatus === ACCOUNT_STATUS.ACTIVE &&
    this.profileCompleted
  );
};

module.exports = mongoose.model('User', userSchema);
