'use strict';

const mongoose = require('mongoose');
const { ADMIN_ROLES } = require('../../config/constants');

const adminUserSchema = new mongoose.Schema(
  {
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
    },
    passwordHash: {
      type: String,
      required: true,
      select: false,
    },
    telegramId: {
      type: String,
      trim: true,
      unique: true,
      sparse: true,
      index: true,
    },
    telegramUsername: {
      type: String,
      trim: true,
      default: null,
    },
    isMainOwner: {
      type: Boolean,
      default: false,
      index: true,
    },
    addedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'AdminUser',
      default: null,
    },
    sessionVersion: {
      type: Number,
      default: 0,
      min: 0,
    },
    role: {
      type: String,
      enum: Object.values(ADMIN_ROLES),
      default: ADMIN_ROLES.SUPPORT_AGENT,
      index: true,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    twoFactorEnabled: {
      type: Boolean,
      default: false,
    },
    twoFactorSecret: {
      type: String,
      select: false,
      default: null,
    },
    lastLoginAt: {
      type: Date,
      default: null,
    },
    failedLoginAttempts: {
      type: Number,
      default: 0,
      min: 0,
    },
    lockedUntil: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

adminUserSchema.index({ isActive: 1, role: 1 });
adminUserSchema.index({ telegramId: 1, isActive: 1 });

module.exports = mongoose.model('AdminUser', adminUserSchema);
