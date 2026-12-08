'use strict';

function buildPairKey(userIdA, userIdB) {
  const a = String(userIdA);
  const b = String(userIdB);
  if (a === b) {
    throw new Error('Cannot build pairKey for identical user IDs');
  }
  return a < b ? `${a}:${b}` : `${b}:${a}`;
}

module.exports = {
  buildPairKey,
};
