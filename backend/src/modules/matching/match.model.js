'use strict';

const mongoose = require('mongoose');
const { MATCH_STATUS } = require('../../config/constants');

const matchSchema = new mongoose.Schema(
  {
    users: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true }],
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length === 2,
        message: 'A match must reference exactly two users',
      },
      required: true,
    },
    pairKey: {
      type: String,
      required: true,
      unique: true,
    },
    initiatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    status: {
      type: String,
      enum: Object.values(MATCH_STATUS),
      default: MATCH_STATUS.PENDING,
      index: true,
    },
    matchScore: {
      type: Number,
      default: 0,
    },
    isSpecialRequest: {
      type: Boolean,
      default: false,
    },
    matchedAt: {
      type: Date,
      default: null,
    },
    expiresAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

matchSchema.index({ users: 1, status: 1 });
matchSchema.index({ initiatedBy: 1, createdAt: -1 });

module.exports = mongoose.model('Match', matchSchema);
