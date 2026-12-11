const fs = require('fs');
const path = require('path');

const FILE = './data/state.json';
fs.mkdirSync(path.dirname(FILE), { recursive: true });

let states = {};
if (fs.existsSync(FILE)) {
  try { states = JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch { states = {}; }
}

function save() {
  try { fs.writeFileSync(FILE, JSON.stringify(states, null, 2)); } catch (e) { console.error('save:', e); }
}

function getGuild(guildId) {
  if (!states[guildId]) {
    states[guildId] = {
      radio_key: 'mouv',
      custom_url: null,        // URL du fichier perso si radio_key === 'custom'
      channel_id: null,
      changed_by: null,
      changed_at: null,
      last_used: {},
    };
    save();
  }
  return states[guildId];
}

function updateGuild(guildId, patch) {
  const current = getGuild(guildId);
  states[guildId] = { ...current, ...patch };
  save();
  return states[guildId];
}

function resetGuild(guildId) {
  states[guildId] = {
    radio_key: 'mouv', custom_url: null, channel_id: null,
    changed_by: null, changed_at: null, last_used: {},
  };
  save();
  return states[guildId];
}

function listGuilds() { return Object.keys(states); }

function touchUser(guildId, userId) {
  const s = getGuild(guildId);
  const last = { ...(s.last_used || {}), [userId]: Date.now() };
  const entries = Object.entries(last).sort((a, b) => b[1] - a[1]).slice(0, 100);
  updateGuild(guildId, { last_used: Object.fromEntries(entries) });
}

function getCooldown(guildId, userId, cooldownMs) {
  const s = getGuild(guildId);
  const last = (s.last_used || {})[userId] || 0;
  const diff = Date.now() - last;
  return diff < cooldownMs ? Math.ceil((cooldownMs - diff) / 1000) : 0;
}

module.exports = { getGuild, updateGuild, resetGuild, listGuilds, touchUser, getCooldown, save };