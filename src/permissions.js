const OWNER = process.env.OWNER_DISCORD_ID;
const state = require('./state');

/**
 * Vérifie si un membre est l'owner
 */
function isOwner(userId) {
  return userId === OWNER;
}

/**
 * Vérifie si un membre a un rôle DJ sur ce serveur
 */
function isDJ(member, guildId) {
  if (!member) return false;
  if (isOwner(member.id)) return true;
  const s = state.getGuild(guildId);
  const djRoles = s.dj_roles || [];
  if (djRoles.length === 0) return false;
  return member.roles.cache.some(r => djRoles.includes(r.id));
}

/**
 * Renvoie le niveau d'accès : 'owner' | 'dj' | 'other'
 */
function getLevel(member, guildId) {
  if (isOwner(member.id)) return 'owner';
  if (isDJ(member, guildId)) return 'dj';
  return 'other';
}

/**
 * Vérifie si le message doit être éphémère selon le groupe
 */
function shouldBeEphemeral(member, guildId) {
  const level = getLevel(member, guildId);
  const s = state.getGuild(guildId);
  const eph = s.ephemeral || { admin: false, dj: false, other: false };
  return eph[level] === true;
}

module.exports = { isOwner, isDJ, getLevel, shouldBeEphemeral };
