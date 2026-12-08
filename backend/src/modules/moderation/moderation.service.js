'use strict';

const {
  REPORT_STATUS,
  ACCOUNT_STATUS,
  NOTIFICATION_TYPE,
} = require('../../config/constants');
const { ValidationError, NotFoundError } = require('../../utils/AppError');
const { parsePagination, buildPaginationMeta } = require('../../utils/pagination');
const { Report, Block, AuditLog } = require('./index');
const { User } = require('../users');

async function logAudit({
  actorType = 'system',
  actorId = null,
  action,
  targetType,
  targetId = null,
  details = {},
  ipAddress = null,
  userAgent = null,
}) {
  return AuditLog.create({
    actorType,
    actorId,
    action,
    targetType,
    targetId: targetId ? String(targetId) : null,
    details,
    ipAddress,
    userAgent,
  });
}

async function blockUser({ blockerId, blockedId, reason = '' }) {
  if (String(blockerId) === String(blockedId)) {
    throw new ValidationError('Users cannot block themselves');
  }

  const block = await Block.findOneAndUpdate(
    { blockerId, blockedId },
    { $set: { blockerId, blockedId, reason } },
    { new: true, upsert: true, setDefaultsOnInsert: true }
  );

  return block;
}

async function unblockUser({ blockerId, blockedId }) {
  const deleted = await Block.findOneAndDelete({ blockerId, blockedId });
  return Boolean(deleted);
}

async function isBlockedBetween(userA, userB) {
  const existing = await Block.findOne({
    $or: [
      { blockerId: userA, blockedId: userB },
      { blockerId: userB, blockedId: userA },
    ],
  }).lean();
  return Boolean(existing);
}

async function getBlockedUserIds(userId) {
  const blocks = await Block.find({
    $or: [{ blockerId: userId }, { blockedId: userId }],
  }).lean();

  const ids = new Set();
  for (const b of blocks) {
    const blocker = String(b.blockerId);
    const blocked = String(b.blockedId);
    if (blocker !== String(userId)) ids.add(blocker);
    if (blocked !== String(userId)) ids.add(blocked);
  }
  return Array.from(ids);
}

async function createReport({
  reporterId,
  reportedUserId,
  reason,
  description = '',
  contextType = 'profile',
  contextId = null,
}) {
  if (String(reporterId) === String(reportedUserId)) {
    throw new ValidationError('You cannot report yourself');
  }

  const reported = await User.findById(reportedUserId).lean();
  if (!reported) {
    throw new NotFoundError('Reported user not found');
  }

  return Report.create({
    reporterId,
    reportedUserId,
    reason,
    description,
    contextType,
    contextId: contextId ? String(contextId) : null,
    status: REPORT_STATUS.OPEN,
  });
}

async function listReports(query = {}) {
  const { page, limit, skip } = parsePagination(query);
  const filter = {};
  if (query.status) filter.status = query.status;
  if (query.reason) filter.reason = query.reason;
  if (query.reportedUserId) filter.reportedUserId = query.reportedUserId;

  const [items, total] = await Promise.all([
    Report.find(filter)
      .populate('reporterId', 'telegramId username firstName')
      .populate('reportedUserId', 'telegramId username firstName accountStatus')
      .populate('reviewedBy', 'email name role')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Report.countDocuments(filter),
  ]);

  return {
    items,
    pagination: buildPaginationMeta({ page, limit, total }),
  };
}

async function reviewReport({
  reportId,
  adminId,
  status,
  actionTaken = 'none',
  resolutionNotes = '',
  suspendDays = 7,
}) {
  const report = await Report.findById(reportId);
  if (!report) {
    throw new NotFoundError('Report not found');
  }

  report.status = status;
  report.actionTaken = actionTaken;
  report.resolutionNotes = resolutionNotes;
  report.reviewedBy = adminId;
  report.reviewedAt = new Date();
  await report.save();

  if (actionTaken === 'suspended') {
    const until = new Date(Date.now() + Math.max(1, Number(suspendDays)) * 86400000);
    await User.findByIdAndUpdate(report.reportedUserId, {
      $set: {
        accountStatus: ACCOUNT_STATUS.SUSPENDED,
        suspensionReason: resolutionNotes || `Report resolved (${report.reason})`,
        suspendedUntil: until,
      },
    });
  } else if (actionTaken === 'banned') {
    await User.findByIdAndUpdate(report.reportedUserId, {
      $set: {
        accountStatus: ACCOUNT_STATUS.BANNED,
        suspensionReason: resolutionNotes || `Banned following report (${report.reason})`,
      },
    });
  }

  await logAudit({
    actorType: 'admin',
    actorId: adminId,
    action: 'report.review',
    targetType: 'Report',
    targetId: String(report._id),
    details: {
      reportedUserId: String(report.reportedUserId),
      status,
      actionTaken,
      resolutionNotes,
    },
  });

  if (['warning', 'suspended', 'banned'].includes(actionTaken)) {
    const notificationsService = require('../notifications/notifications.service');
    await notificationsService.notifyUser({
      userId: report.reportedUserId,
      type: NOTIFICATION_TYPE.MODERATION,
      title: 'Account Moderation Notice',
      body: `Action taken on your account (${actionTaken}): ${resolutionNotes || report.reason}`,
      data: { reportId: String(report._id), actionTaken },
    });
  }

  return report;
}

async function listBlocks(query = {}) {
  const { page, limit, skip } = parsePagination(query);
  const [items, total] = await Promise.all([
    Block.find({})
      .populate('blockerId', 'telegramId username firstName')
      .populate('blockedId', 'telegramId username firstName accountStatus')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Block.countDocuments({}),
  ]);
  return {
    items,
    pagination: buildPaginationMeta({ page, limit, total }),
  };
}

async function listAuditLogs(query = {}) {
  const { page, limit, skip } = parsePagination(query);
  const filter = {};
  if (query.action) filter.action = query.action;
  if (query.targetType) filter.targetType = query.targetType;
  if (query.actorId) filter.actorId = query.actorId;

  const [items, total] = await Promise.all([
    AuditLog.find(filter)
      .populate('actorId', 'email name role')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    AuditLog.countDocuments(filter),
  ]);

  return {
    items,
    pagination: buildPaginationMeta({ page, limit, total }),
  };
}

module.exports = {
  logAudit,
  blockUser,
  unblockUser,
  isBlockedBetween,
  getBlockedUserIds,
  createReport,
  listReports,
  reviewReport,
  listBlocks,
  listAuditLogs,
};
