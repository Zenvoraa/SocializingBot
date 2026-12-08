'use strict';

const { database } = require('../src/config');
const { Profile } = require('../src/modules/profiles');

async function migrate() {
  await database.connectDatabase();
  const result = await Profile.updateMany(
    { 'photos.0': { $exists: true } },
    { $set: { photos: [] } }
  );
  console.log(`Profile photos cleared: ${result.modifiedCount}`);
  await database.disconnectDatabase();
}

migrate().catch(async (error) => {
  console.error(error.message);
  try { await database.disconnectDatabase(); } catch {}
  process.exit(1);
});
