'use strict';

const mongoose = require('mongoose');
const { RANDOM_CHAT_STATUS } = require('../../config/constants');

const randomChatSessionSchema = new mongoose.Schema(
  {
    participants: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true }],
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length === 2,
        message: 'Random chat session must have exactly two participants',
      },
      required: true,
    },
    status: {
      type: String,
      enum: Object.values(RANDOM_CHAT_STATUS),
      default: RANDOM_CHAT_STATUS.ACTIVE,
      index: true,
    },
    startedAt: {
      type: Date,
      default: Date.now,
    },
    endedAt: {
      type: Date,
      default: null,
    },
    endedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    coinsCharged: {
      type: Number,
      default: 0,
      min: 0,
    },
    chargeTransactionIds: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Transaction' }],
      default: [],
    },
    connectionRequestedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    convertedMatchId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Match',
      default: null,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

randomChatSessionSchema.index({ participants: 1, status: 1 });
randomChatSessionSchema.index({ createdAt: -1 });

module.exports = mongoose.model('RandomChatSession', randomChatSessionSchema);
