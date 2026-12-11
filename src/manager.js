const { Client, GatewayIntentBits } = require('discord.js');
const { joinVoiceChannel, createAudioPlayer, createAudioResource, AudioPlayerStatus, StreamType, VoiceConnectionStatus, entersState } = require('@discordjs/voice');
const radios = require('./radios');
const state = require('./state');

const sessions = new Map(); // guildId -> { connection, player }
let client = null;

async function initClient() {
  if (client) return client;
  client = new Client({ intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildVoiceStates] });
  await new Promise((res, rej) => {
    const t = setTimeout(() => rej(new Error('Timeout Discord')), 20000);
    client.once('ready', () => { clearTimeout(t); res(); });
    client.login(process.env.MASTER_TOKEN).catch((e) => { clearTimeout(t); rej(e); });
  });
  return client;
}

/**
 * Renvoie l'URL à jouer selon le state (radio standard ou URL custom)
 */
function getStreamUrl(guildId) {
  const s = state.getGuild(guildId);
  if (s.radio_key === 'custom') {
    if (!s.custom_url) throw new Error('Aucun fichier perso configuré.');
    return s.custom_url;
  }
  const radio = radios[s.radio_key];
  if (!radio?.url) throw new Error('Radio invalide.');
  return radio.url;
}

async function startRadio(guildId, channelId, radioKey, userId, customUrl = null) {
  if (!client) await initClient();

  // Si déjà en marche → stoppe
  if (sessions.has(guildId)) await stopRadio(guildId, false);

  // Valide l'URL avant de se connecter
  let streamUrl;
  if (radioKey === 'custom') {
    if (!customUrl) throw new Error('URL du fichier perso manquante.');
    streamUrl = customUrl;
  } else {
    const radio = radios[radioKey];
    if (!radio?.url) throw new Error('Radio inconnue.');
    streamUrl = radio.url;
  }

  const guild = await client.guilds.fetch(guildId);
  const channel = await guild.channels.fetch(channelId);
  if (!channel) throw new Error('Salon introuvable.');

  const connection = joinVoiceChannel({
    channelId: channel.id, guildId: guild.id,
    adapterCreator: guild.voiceAdapterCreator, selfDeaf: true,
  });

  const player = createAudioPlayer();
  const res = createAudioResource(streamUrl, { inputType: StreamType.Arbitrary, inlineVolume: true });
  res.volume.setVolume(0.8);
  player.play(res);
  connection.subscribe(player);

  // Reconnexion auto
  connection.on(VoiceConnectionStatus.Disconnected, async () => {
    try {
      await Promise.race([
        entersState(connection, VoiceConnectionStatus.Signalling, 5000),
        entersState(connection, VoiceConnectionStatus.Connecting, 5000),
      ]);
    } catch {
      try { connection.destroy(); } catch {}
      sessions.delete(guildId);
    }
  });

  // Replay si coupure
  player.on(AudioPlayerStatus.Idle, () => {
    if (!sessions.has(guildId)) return;
    try {
      const url = getStreamUrl(guildId);
      player.play(createAudioResource(url, { inputType: StreamType.Arbitrary }));
    } catch (e) { console.error(`[${guildId}]`, e.message); }
  });
  player.on('error', (e) => console.error(`[${guildId}]`, e.message));

  sessions.set(guildId, { connection, player });

  const radio = radios[radioKey];
  const label = radioKey === 'custom' ? '📁 Fichier perso' : `${radio.emoji} ${radio.name}`;

  state.updateGuild(guildId, {
    radio_key: radioKey,
    custom_url: radioKey === 'custom' ? customUrl : null,
    channel_id: channelId,
    changed_by: userId,
    changed_at: Date.now(),
  });

  updateActivity();
  console.log(`✅ [${guild.name}] Zebry → ${label}`);
  return { radio: label, channel: channel.name, guildName: guild.name };
}

async function stopRadio(guildId, updateState = true) {
  const s = sessions.get(guildId);
  if (!s) return;
  try { s.player.stop(); } catch {}
  try { s.connection.destroy(); } catch {}
  sessions.delete(guildId);
  if (updateState) state.updateGuild(guildId, { changed_at: Date.now() });
  updateActivity();
  console.log(`🛑 [${guildId}] arrêté`);
}

async function changeRadio(guildId, radioKey, userId, customUrl = null) {
  if (radioKey === 'custom') {
    if (!customUrl) throw new Error('URL manquante.');
  } else {
    const radio = radios[radioKey];
    if (!radio?.url) throw new Error('Radio invalide.');
  }

  const s = sessions.get(guildId);
  if (!s) {
    // Pas en marche : on stocke juste le choix
    state.updateGuild(guildId, {
      radio_key: radioKey,
      custom_url: radioKey === 'custom' ? customUrl : null,
      changed_by: userId,
      changed_at: Date.now(),
    });
    return radioKey === 'custom' ? '📁 Fichier perso' : radios[radioKey].name;
  }

  const url = radioKey === 'custom' ? customUrl : radios[radioKey].url;
  const res = createAudioResource(url, { inputType: StreamType.Arbitrary, inlineVolume: true });
  res.volume.setVolume(0.8);
  s.player.play(res);

  state.updateGuild(guildId, {
    radio_key: radioKey,
    custom_url: radioKey === 'custom' ? customUrl : null,
    changed_by: userId,
    changed_at: Date.now(),
  });

  const label = radioKey === 'custom' ? '📁 Fichier perso' : radios[radioKey].name;
  console.log(`📻 [${guildId}] → ${label}`);
  return label;
}

function isRunning(guildId) { return sessions.has(guildId); }
function listRunning() { return Array.from(sessions.keys()); }

function updateActivity() {
  if (!client) return;
  const count = sessions.size;
  try {
    if (count === 0) client.user.setActivity('🦓 /panel', { type: 3 });
    else client.user.setActivity(`🦓 ${count} serveur${count > 1 ? 's' : ''}`, { type: 2 });
  } catch {}
}

module.exports = { initClient, startRadio, stopRadio, changeRadio, isRunning, listRunning };