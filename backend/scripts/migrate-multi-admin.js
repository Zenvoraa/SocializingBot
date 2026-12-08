'use strict';

const { database, env } = require('../src/config');
const { AdminUser, User } = require('../src/modules/users');
const { ADMIN_ROLES } = require('../src/config/constants');
const bcrypt = require('bcryptjs');

async function migrate() {
  await database.connectDatabase();

  await AdminUser.updateMany({ telegramId: null }, { $unset: { telegramId: '' } });
  await AdminUser.updateMany({ telegramId: '' }, { $unset: { telegramId: '' } });

  const ownerTelegramId = String(env.telegram.mainOwnerId || '').trim();
  if (!/^\d{5,20}$/.test(ownerTelegramId)) {
    throw new Error('MAIN_OWNER_TELEGRAM_ID must contain a numeric Telegram ID');
  }

  const ownerUser = await User.findOne({ telegramId: ownerTelegramId }).lean();
  let owner = await AdminUser.findOne({ telegramId: ownerTelegramId });

  if (!owner) {
    owner = await AdminUser.findOne({ email: env.adminSeed.email });
  }

  if (!owner) {
    const passwordHash = await bcrypt.hash(env.adminSeed.password, env.security.bcryptRounds);
    owner = await AdminUser.create({
      email: env.adminSeed.email,
      name: ownerUser ? [ownerUser.firstName, ownerUser.lastName].filter(Boolean).join(' ') || 'Main Owner' : 'Main Owner',
      passwordHash,
      telegramId: ownerTelegramId,
      telegramUsername: ownerUser?.username || null,
      role: ADMIN_ROLES.SUPER_ADMIN,
      isMainOwner: true,
      isActive: true,
    });
  } else {
    owner.telegramId = ownerTelegramId;
    owner.telegramUsername = ownerUser?.username || owner.telegramUsername || null;
    owner.role = ADMIN_ROLES.SUPER_ADMIN;
    owner.isMainOwner = true;
    owner.isActive = true;
    await owner.save();
  }

  await AdminUser.updateMany(
    { _id: { $ne: owner._id }, role: ADMIN_ROLES.SUPER_ADMIN },
    { $set: { role: ADMIN_ROLES.ADMIN } }
  );

  console.log(`Multi-admin migration completed. Main owner Telegram ID: ${ownerTelegramId}`);
  await database.disconnectDatabase();
}

migrate().catch(async (error) => {
  console.error(error.message);
  try {
    await database.disconnectDatabase();
  } catch {}
  process.exit(1);
});
