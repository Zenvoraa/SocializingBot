'use strict';

const mongoose = require('mongoose');

const profileInteractionSchema = new mongoose.Schema(
  {
    actorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    targetId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    action: {
      type: String,
      enum: ['view', 'like', 'pass', 'special_request'],
      required: true,
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    versionKey: false,
  }
);

profileInteractionSchema.index({ actorId: 1, targetId: 1 }, { unique: true });
profileInteractionSchema.index({ actorId: 1, createdAt: -1 });

module.exports = mongoose.model('ProfileInteraction', profileInteractionSchema);
