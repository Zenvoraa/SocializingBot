'use strict';

const ACCOUNT_STATUS = Object.freeze({
  PENDING_VERIFICATION: 'pending_verification',
  ACTIVE: 'active',
  PAUSED: 'paused',
  SUSPENDED: 'suspended',
  BANNED: 'banned',
  DELETED: 'deleted',
});

const VERIFICATION_STATUS = Object.freeze({
  UNVERIFIED: 'unverified',
  PENDING: 'pending',
  VERIFIED: 'verified',
  REJECTED: 'rejected',
});

const GENDER = Object.freeze({
  MALE: 'male',
  FEMALE: 'female',
  NON_BINARY: 'non_binary',
});

const PREFERRED_GENDER = Object.freeze({
  MALE: 'male',
  FEMALE: 'female',
  NON_BINARY: 'non_binary',
  ALL: 'all',
});

const ADMIN_ROLES = Object.freeze({
  SUPER_ADMIN: 'super_admin',
  ADMIN: 'admin',
  FINANCE_MANAGER: 'finance_manager',
  MODERATOR: 'moderator',
  SUPPORT_AGENT: 'support_agent',
});

const CURRENCY_TYPE = Object.freeze({
  FIAT: 'fiat',
  COIN: 'coin',
});

const TRANSACTION_TYPE = Object.freeze({
  CREDIT: 'credit',
  DEBIT: 'debit',
  REFUND: 'refund',
  PURCHASE: 'purchase',
  ADMIN_ADJUSTMENT: 'admin_adjustment',
  SUBSCRIPTION_PAYMENT: 'subscription_payment',
  GIFT_PURCHASE: 'gift_purchase',
  REWARD: 'reward',
});

const TRANSACTION_STATUS = Object.freeze({
  PENDING: 'pending',
  COMPLETED: 'completed',
  FAILED: 'failed',
  REVERSED: 'reversed',
});

const PAYMENT_STATUS = Object.freeze({
  PENDING: 'pending',
  APPROVED: 'approved',
  REJECTED: 'rejected',
  CANCELLED: 'cancelled',
});

const PAYMENT_METHOD = Object.freeze({
  MANUAL_BANK_TRANSFER: 'manual_bank_transfer',
  GATEWAY: 'gateway',
});

const SUBSCRIPTION_STATUS = Object.freeze({
  ACTIVE: 'active',
  EXPIRED: 'expired',
  CANCELLED: 'cancelled',
});

const MATCH_STATUS = Object.freeze({
  PENDING: 'pending',
  MATCHED: 'matched',
  REJECTED: 'rejected',
  EXPIRED: 'expired',
  BLOCKED: 'blocked',
});

const RANDOM_CHAT_STATUS = Object.freeze({
  ACTIVE: 'active',
  ENDED: 'ended',
  CONVERTED: 'converted',
  TERMINATED_BY_MODERATION: 'terminated_by_moderation',
});

const MESSAGE_TYPE = Object.freeze({
  TEXT: 'text',
  IMAGE: 'image',
  VOICE: 'voice',
  MEDIA: 'media',
  GIFT: 'gift',
  SYSTEM: 'system',
});

const REPORT_STATUS = Object.freeze({
  OPEN: 'open',
  UNDER_REVIEW: 'under_review',
  RESOLVED: 'resolved',
  DISMISSED: 'dismissed',
});

const REPORT_REASON = Object.freeze({
  SPAM: 'spam',
  HARASSMENT: 'harassment',
  INAPPROPRIATE_CONTENT: 'inappropriate_content',
  UNDERAGE_SUSPICION: 'underage_suspicion',
  SCAM_OR_FRAUD: 'scam_or_fraud',
  FAKE_PROFILE: 'fake_profile',
  OTHER: 'other',
});

const NOTIFICATION_TYPE = Object.freeze({
  SYSTEM: 'system',
  MATCH: 'match',
  MESSAGE: 'message',
  PAYMENT: 'payment',
  GIFT: 'gift',
  SUBSCRIPTION: 'subscription',
  MODERATION: 'moderation',
  REWARD: 'reward',
});

const MIN_ADULT_AGE = 18;
const MAX_ALLOWED_AGE = 100;

module.exports = {
  ACCOUNT_STATUS,
  VERIFICATION_STATUS,
  GENDER,
  PREFERRED_GENDER,
  ADMIN_ROLES,
  CURRENCY_TYPE,
  TRANSACTION_TYPE,
  TRANSACTION_STATUS,
  PAYMENT_STATUS,
  PAYMENT_METHOD,
  SUBSCRIPTION_STATUS,
  MATCH_STATUS,
  RANDOM_CHAT_STATUS,
  MESSAGE_TYPE,
  REPORT_STATUS,
  REPORT_REASON,
  NOTIFICATION_TYPE,
  MIN_ADULT_AGE,
  MAX_ALLOWED_AGE,
};
