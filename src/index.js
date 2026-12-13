require('dotenv').config();
const http = require('http');
const { Server } = require('socket.io');
const {
  Client, GatewayIntentBits, Events, MessageFlags,
  ChannelType, ActivityType,
  ModalBuilder, TextInputBuilder, TextInputStyle, ActionRowBuilder,
} = require('discord.js');

const state = require('./state');
const manager = require('./manager');
const panels = require('./panels');
const apiApp = require('./api');
const commandDefs = require('./commands');
const { isOwner, isDJ, getLevel, shouldBeEphemeral } = require('./permissions');
const radios = require('./radios');

// ===== VÉRIFICATIONS DE SÉCURITÉ =====
if (!process.env.MASTER_TOKEN) { console.error('❌ MASTER_TOKEN manquant dans .env'); process.exit(1); }
if (!process.env.OWNER_DISCORD_ID) { console.error('❌ OWNER_DISCORD_ID manquant dans .env'); process.exit(1); }
if (!process.env.DASHBOARD_PASSWORD) { console.error('❌ DASHBOARD_PASSWORD manquant dans .env'); process.exit(1); }

const COOLDOWN = parseInt(process.env.COOLDOWN_SECONDS || '30') * 1000;
const SUPPORT_URL = process.env.SUPPORT_URL || 'https://discord.gg/zebry';

// ===== INITIALISATION DU BOT =====
const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildVoiceStates,
    GatewayIntentBits.GuildPresences,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
  ],
});

// ===== 1. ÉVÉNEMENT READY =====
client.once(Events.ClientReady, async (c) => {
  console.log(`🦓 Zebry Radio connecté : ${c.user.tag}`);
  console.log(`👑 Owner : ${process.env.OWNER_DISCORD_ID}`);
  console.log(`🌍 Serveurs : ${c.guilds.cache.size}`);

  try {
    await c.application.commands.set(commandDefs.map(cmd => cmd.toJSON()));
    console.log('✅ Commandes slash enregistrées.');
  } catch (e) {
    console.error('❌ Erreur d\'enregistrement des commandes :', e.message);
  }

  // Statut Streaming
  try {
    c.user.setActivity('Zebry Dev 1.0', {
      type: ActivityType.Streaming,
      url: 'https://twitch.tv/zebrydev',
    });
  } catch (e) { console.error('setActivity:', e.message); }
});

// ===== 2. PING (Mention du bot) =====
client.on(Events.MessageCreate, async (msg) => {
  if (!msg.guild || msg.author.bot) return;
  if (!msg.mentions.has(client.user)) return;

  const prefix = process.env.PREFIX || '!';
  await msg.reply({
    content: `🦓 **Zebry Radio** — préfixe : \`${prefix}\`\nUtilise \`/panel\` pour voir la liste des commandes ou \`/settings\` pour voir la config du serveur.`,
    allowedMentions: { repliedUser: true },
  });
});

// ===== 3. AUTO-JOIN (Mode automatique) =====
client.on(Events.VoiceStateUpdate, async (oldState, newState) => {
  if (!newState.guild) return;
  const guildId = newState.guild.id;
  const s = state.getGuild(guildId);
  
  if (s.mode !== 'automatic') return;
  if (!newState.channelId) return;
  if (!newState.member || newState.member.user.bot) return;

  const me = newState.guild.members.me;
  const myChannel = me?.voice?.channelId;
  
  if (!myChannel || myChannel === newState.channelId) return;

  try {
    const channel = await newState.guild.channels.fetch(newState.channelId);
    if (channel?.type === ChannelType.GuildVoice) {
      await manager.startRadio(guildId, newState.channelId, s.radio_key, newState.member.id, s.custom_url);
    }
  } catch (e) { console.error('auto-join:', e.message); }
});

// ===== 4. INTERACTIONS =====
client.on(Events.InteractionCreate, async (i) => {
  if (!i.guildId) {
    if (i.isRepliable() && !i.replied && !i.deferred)
      return i.reply({ content: '❌ Utilise cette commande dans un serveur.', flags: MessageFlags.Ephemeral });
    return;
  }

  const guildId = i.guildId;
  const guildName = i.guild?.name || 'ce serveur';
  const member = i.member;
  const level = getLevel(member, guildId);
  const eph = shouldBeEphemeral(member, guildId);

  const reply = (payload) => i.reply({ ...payload, flags: eph ? MessageFlags.Ephemeral : undefined });

  try {
    // ========== A. SLASH COMMANDS ==========
    if (i.isChatInputCommand()) {
      const cmd = i.commandName;

      // --- /panel ---
      if (cmd === 'panel') {
        return i.reply(panels.buildHelpPanel());
      }

      // --- /admin ---
      if (cmd === 'admin') {
        if (!isOwner(i.user.id)) return reply({ content: '❌ Commande réservée à l\'administrateur.' });
        return reply(panels.buildAdminPanel(client));
      }

      // --- /join ---
      if (cmd === 'join') {
        const target = i.options.getChannel('salon') || member.voice?.channel;
        if (!target) return reply({ content: '❌ Rejoins un salon vocal ou précise-en un avec `/join salon:#salon`.' });

        const s = state.getGuild(guildId);
        await i.deferReply({ flags: eph ? MessageFlags.Ephemeral : undefined });
        try {
          await manager.startRadio(guildId, target.id, s.radio_key, i.user.id, s.custom_url);
          state.touchUser(guildId, i.user.id);
          const radioName = s.radio_key === 'custom' ? '📁 Fichier perso' : `${radios[s.radio_key]?.emoji} ${radios[s.radio_key]?.name}`;
          return i.editReply(`✅ Connecté à **${target.name}** — ${radioName}`);
        } catch (e) {
          return i.editReply(`❌ ${e.message}`);
        }
      }

      // --- /leave ---
      if (cmd === 'leave') {
        if (!isDJ(member, guildId)) return reply({ content: '❌ Réservé aux DJ.' });
        await manager.stopRadio(guildId);
        return reply({ content: '👋 Déconnecté du salon vocal.' });
      }

      // --- /settings ---
      if (cmd === 'settings') {
        const s = state.getGuild(guildId);
        const r = radios[s.radio_key];
        const djRoles = s.dj_roles || [];
        const ephSettings = s.ephemeral || {};

        const lines = [
          `🦓 **Paramètres Zebry Radio** — ${guildName}`,
          '',
          `📻 **Radio** : ${s.radio_key === 'custom' ? '📁 Fichier perso' : `${r?.emoji || ''} ${r?.name || '?'}`}`,
          `🔊 **Salon** : ${s.channel_id ? `<#${s.channel_id}>` : '*Aucun*'}`,
          `⏱️ **Statut** : ${manager.isRunning(guildId) ? '🟢 En ligne' : '⚪ Arrêté'}`,
          `⚙️ **Mode** : ${s.mode === 'automatic' ? '🤖 Automatic' : '✋ Manual'}`,
          '',
          `🎧 **Rôles DJ** (${djRoles.length}) : ${djRoles.length ? djRoles.map(id => `<@&${id}>`).join(', ') : '*Aucun*'}`,
          `💬 **Éphémère** : admin=${ephSettings.admin ? '✅' : '❌'} • dj=${ephSettings.dj ? '✅' : '❌'} • other=${ephSettings.other ? '✅' : '❌'}`,
          `⏱️ **Cooldown** : ${COOLDOWN / 1000}s`,
        ];
        return reply({ content: lines.join('\n') });
      }

      // --- /zebrybot (ex /crowbots) ---
      if (cmd === 'zebrybot') {
        return reply({ content: `🔗 **Serveur de support Zebry** : ${SUPPORT_URL}` });
      }

      // --- /mode (DJ) ---
      if (cmd === 'mode') {
        if (!isDJ(member, guildId)) return reply({ content: '❌ Réservé aux DJ.' });
        const mode = i.options.getString('mode');
        state.updateGuild(guildId, { mode });
        return reply({ content: `✅ Mode défini sur **${mode === 'automatic' ? '🤖 Automatic' : '✋ Manual'}**.` });
      }

      // --- /ephemeral (DJ) ---
      if (cmd === 'ephemeral') {
        if (!isDJ(member, guildId)) return reply({ content: '❌ Réservé aux DJ.' });
        const groupe = i.options.getString('groupe');
        const etat = i.options.getString('etat') === 'on';
        const s = state.getGuild(guildId);
        const ephData = { ...(s.ephemeral || {}), [groupe]: etat };
        state.updateGuild(guildId, { ephemeral: ephData });
        return reply({ content: `✅ Éphémère **${groupe}** : **${etat ? 'activé' : 'désactivé'}**.` });
      }

      // --- /dj (Owner) ---
      if (cmd === 'dj') {
        if (!isOwner(i.user.id)) return reply({ content: '❌ Réservé à l\'administrateur (owner).' });
        const action = i.options.getString('action');
        const role = i.options.getRole('role');
        const s = state.getGuild(guildId);
        let dj = [...(s.dj_roles || [])];

        if (action === 'list') {
          return reply({
            content: dj.length
              ? `🎧 **Rôles DJ** (${dj.length}) :\n${dj.map(id => `• <@&${id}>`).join('\n')}`
              : '🎧 Aucun rôle DJ configuré.',
          });
        }

        if (!role) return reply({ content: '❌ Précise un rôle avec l\'option `role`.' });

        if (action === 'add') {
          if (!dj.includes(role.id)) dj.push(role.id);
          state.updateGuild(guildId, { dj_roles: dj });
          return reply({ content: `✅ Rôle DJ ajouté : ${role.name}` });
        }

        if (action === 'del') {
          dj = dj.filter(id => id !== role.id);
          state.updateGuild(guildId, { dj_roles: dj });
          return reply({ content: `✅ Rôle DJ retiré : ${role.name}` });
        }
      }
    }

    // ========== B. BOUTONS ==========
    if (i.isButton()) {
      if (i.customId.startsWith('refresh_') || i.customId.startsWith('back_')) {
        return i.update(panels.buildUserPanel(guildId, guildName));
      }

      if (i.customId.startsWith('pick_channel_')) {
        const m = new ModalBuilder().setCustomId(`modal_channel_${guildId}`).setTitle('Choisir un salon vocal');
        m.addComponents(new ActionRowBuilder().addComponents(
          new TextInputBuilder().setCustomId('channel_id').setLabel('ID du salon vocal').setStyle(TextInputStyle.Short).setRequired(true)
        ));
        return i.showModal(m);
      }

      if (i.customId.startsWith('custom_url_')) {
        const m = new ModalBuilder().setCustomId(`modal_custom_${guildId}`).setTitle('URL du fichier audio');
        m.addComponents(new ActionRowBuilder().addComponents(
          new TextInputBuilder().setCustomId('url').setLabel('URL directe (MP3/AAC/HLS)').setStyle(TextInputStyle.Short).setRequired(true).setPlaceholder('https://exemple.com/musique.mp3')
        ));
        return i.showModal(m);
      }

      if (i.customId.startsWith('start_radio_')) {
        const s = state.getGuild(guildId);
        if (!s.channel_id) return i.reply({ content: '❌ Choisis d\'abord un salon.', flags: MessageFlags.Ephemeral });
        if (s.radio_key === 'custom' && !s.custom_url) return i.reply({ content: '❌ Configure l\'URL du fichier perso.', flags: MessageFlags.Ephemeral });

        const cd = state.getCooldown(guildId, i.user.id, COOLDOWN);
        if (cd > 0 && !isOwner(i.user.id) && !isDJ(member, guildId)) {
          return i.reply({ content: `⏱️ Patiente **${cd}s**.`, flags: MessageFlags.Ephemeral });
        }

        await i.deferUpdate();
        try {
          await manager.startRadio(guildId, s.channel_id, s.radio_key, i.user.id, s.custom_url);
          state.touchUser(guildId, i.user.id);
          return i.editReply(panels.buildUserPanel(guildId, guildName));
        } catch (e) {
          return i.followUp({ content: `❌ ${e.message}`, flags: MessageFlags.Ephemeral });
        }
      }

      if (i.customId.startsWith('stop_radio_')) {
        if (!isDJ(member, guildId)) return i.reply({ content: '❌ Réservé aux DJ.', flags: MessageFlags.Ephemeral });
        await i.deferUpdate();
        await manager.stopRadio(guildId);
        state.touchUser(guildId, i.user.id);
        return i.editReply(panels.buildUserPanel(guildId, guildName));
      }

      // --- Boutons Admin ---
      if (i.customId.startsWith('admin_')) {
        if (!isOwner(i.user.id)) return i.reply({ content: '❌ Admin uniquement.', flags: MessageFlags.Ephemeral });

        if (i.customId === 'admin_stop_all') {
          await i.deferUpdate();
          for (const gid of manager.listRunning()) await manager.stopRadio(gid);
          return i.editReply(panels.buildAdminPanel(client));
        }
        if (i.customId === 'admin_reset_all') {
          await i.deferUpdate();
          for (const gid of manager.listRunning()) await manager.stopRadio(gid);
          for (const gid of state.listGuilds()) state.resetGuild(gid);
          return i.editReply(panels.buildAdminPanel(client));
        }
        if (i.customId === 'admin_reload') return i.update(panels.buildAdminPanel(client));
      }
    }

    // ========== C. SELECT MENU ==========
    if (i.isStringSelectMenu() && i.customId.startsWith('pick_radio_')) {
      const radioKey = i.values[0];
      const cd = state.getCooldown(guildId, i.user.id, COOLDOWN);
      if (cd > 0 && !isOwner(i.user.id) && !isDJ(member, guildId)) {
        return i.reply({ content: `⏱️ Patiente **${cd}s**.`, flags: MessageFlags.Ephemeral });
      }

      await i.deferUpdate();
      try {
        if (radioKey === 'custom') {
          const s = state.getGuild(guildId);
          if (s.custom_url) {
            if (manager.isRunning(guildId)) await manager.changeRadio(guildId, 'custom', i.user.id, s.custom_url);
            else state.updateGuild(guildId, { radio_key: 'custom' });
          } else {
            const m = new ModalBuilder().setCustomId(`modal_custom_${guildId}`).setTitle('URL du fichier audio');
            m.addComponents(new ActionRowBuilder().addComponents(
              new TextInputBuilder().setCustomId('url').setLabel('URL directe').setStyle(TextInputStyle.Short).setRequired(true)
            ));
            return i.showModal(m);
          }
        } else {
          if (manager.isRunning(guildId)) await manager.changeRadio(guildId, radioKey, i.user.id);
          else state.updateGuild(guildId, { radio_key: radioKey });
        }
        state.touchUser(guildId, i.user.id);
        return i.editReply(panels.buildUserPanel(guildId, guildName));
      } catch (e) {
        return i.followUp({ content: `❌ ${e.message}`, flags: MessageFlags.Ephemeral });
      }
    }

    // ========== D. MODALS ==========
    if (i.isModalSubmit()) {
      if (i.customId.startsWith('modal_channel_')) {
        const channelId = i.fields.getTextInputValue('channel_id').trim();
        if (!/^\d{15,20}$/.test(channelId)) return i.reply({ content: '❌ ID invalide.', flags: MessageFlags.Ephemeral });
        try {
          const ch = await i.guild.channels.fetch(channelId);
          if (!ch || ch.type !== ChannelType.GuildVoice) return i.reply({ content: '❌ Pas un salon vocal.', flags: MessageFlags.Ephemeral });
        } catch { return i.reply({ content: '❌ Salon introuvable.', flags: MessageFlags.Ephemeral }); }

        const s = state.getGuild(guildId);
        const wasRunning = manager.isRunning(guildId);
        state.updateGuild(guildId, { channel_id: channelId });

        if (wasRunning) {
          await i.deferUpdate();
          try {
            await manager.startRadio(guildId, channelId, s.radio_key, i.user.id, s.custom_url);
            state.touchUser(guildId, i.user.id);
            return i.editReply(panels.buildUserPanel(guildId, guildName));
          } catch (e) { return i.followUp({ content: `❌ ${e.message}`, flags: MessageFlags.Ephemeral }); }
        }
        return i.update(panels.buildUserPanel(guildId, guildName));
      }

      if (i.customId.startsWith('modal_custom_')) {
        const url = i.fields.getTextInputValue('url').trim();
        if (!/^https?:\/\/.+/i.test(url)) return i.reply({ content: '❌ URL invalide.', flags: MessageFlags.Ephemeral });
        state.updateGuild(guildId, { radio_key: 'custom', custom_url: url });
        if (manager.isRunning(guildId)) await manager.changeRadio(guildId, 'custom', i.user.id, url);
        return i.update(panels.buildUserPanel(guildId, guildName));
      }
    }
  } catch (e) {
    console.error('[Interaction error]', e);
    try {
      const p = { content: `❌ ${e.message}`, flags: MessageFlags.Ephemeral };
      if (i.deferred || i.replied) await i.followUp(p); else await i.reply(p);
    } catch {}
  }
});

// ===== 5. SERVEUR WEB (Dashboard + Websocket) =====
const server = http.createServer(apiApp);
const io = new Server(server);
io.on('connection', (s) => console.log('🔌 WebSocket connecté :', s.id));

if (manager.setIO) manager.setIO(io);
apiApp.set('client', client);

const PORT = process.env.API_PORT || 3000;
server.listen(PORT, '0.0.0.0', () => {
  console.log(`🌐 Dashboard Web : http://0.0.0.0:${PORT}`);
});

// ===== CONNEXION DISCORD =====
client.login(process.env.MASTER_TOKEN);
