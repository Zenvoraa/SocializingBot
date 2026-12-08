'use strict';

const mongoose = require('mongoose');
const { REPORT_STATUS, REPORT_REASON } = require('../../config/constants');

const reportSchema = new mongoose.Schema(
  {
    reporterId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    reportedUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    reason: {
      type: String,
      enum: Object.values(REPORT_REASON),
      required: true,
    },
    description: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: '',
    },
    contextType: {
      type: String,
      enum: ['profile', 'message', 'random_chat', 'other'],
      default: 'profile',
    },
    contextId: {
      type: String,
      default: null,
    },
    status: {
      type: String,
      enum: Object.values(REPORT_STATUS),
      default: REPORT_STATUS.OPEN,
      index: true,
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
    resolutionNotes: {
      type: String,
      default: '',
    },
    actionTaken: {
      type: String,
      enum: ['none', 'warning', 'suspended', 'banned'],
      default: 'none',
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

reportSchema.index({ status: 1, createdAt: -1 });
reportSchema.index({ reportedUserId: 1, status: 1 });

module.exports = mongoose.model('Report', reportSchema);
