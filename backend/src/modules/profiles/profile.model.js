'use strict';

const mongoose = require('mongoose');
const {
  GENDER,
  PREFERRED_GENDER,
  MIN_ADULT_AGE,
  MAX_ALLOWED_AGE,
} = require('../../config/constants');

const profilePhotoSchema = new mongoose.Schema(
  {
    fileId: { type: String, required: true, trim: true },
    url: { type: String, default: null },
    isPrimary: { type: Boolean, default: false },
    uploadedAt: { type: Date, default: Date.now },
  },
  { _id: true }
);

const profileSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      unique: true,
    },
    displayName: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 60,
    },
    gender: {
      type: String,
      enum: Object.values(GENDER),
      required: true,
    },
    preferredGender: {
      type: String,
      enum: Object.values(PREFERRED_GENDER),
      default: PREFERRED_GENDER.ALL,
    },
    age: {
      type: Number,
      required: true,
      min: MIN_ADULT_AGE,
      max: MAX_ALLOWED_AGE,
    },
    preferredAgeMin: {
      type: Number,
      default: MIN_ADULT_AGE,
      min: MIN_ADULT_AGE,
      max: MAX_ALLOWED_AGE,
    },
    preferredAgeMax: {
      type: Number,
      default: 45,
      min: MIN_ADULT_AGE,
      max: MAX_ALLOWED_AGE,
    },
    city: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80,
    },
    country: {
      type: String,
      trim: true,
      maxlength: 80,
      default: '',
    },
    bio: {
      type: String,
      trim: true,
      maxlength: 500,
      default: '',
    },
    interests: {
      type: [String],
      default: [],
    },
    photos: {
      type: [profilePhotoSchema],
      default: [],
      set: () => [],
    },
    isVisible: {
      type: Boolean,
      default: true,
    },
    boostedUntil: {
      type: Date,
      default: null,
    },
    completionPercentage: {
      type: Number,
      default: 0,
      min: 0,
      max: 100,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

profileSchema.index({ isVisible: 1, gender: 1, age: 1, city: 1 });
profileSchema.index({ isVisible: 1, boostedUntil: -1, updatedAt: -1 });
profileSchema.index({ boostedUntil: -1, updatedAt: -1 });
profileSchema.index({ interests: 1 });

profileSchema.pre('validate', function enforceNoProfilePhotos(next) {
  this.photos = [];
  next();
});

profileSchema.pre('findOneAndUpdate', function enforceNoProfilePhotos(next) {
  this.setUpdate({ ...this.getUpdate(), $set: { ...(this.getUpdate().$set || {}), photos: [] } });
  next();
});

module.exports = mongoose.model('Profile', profileSchema);
