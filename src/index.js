require('dotenv').config();
const http = require('http');
const { Server } = require('socket.io');
const {
  Client, GatewayIntentBits, SlashCommandBuilder, Events,
  ModalBuilder, TextInputBuilder, TextInputStyle, ActionRowBuilder, MessageFlags,
  ChannelType,
} = require('discord.js');

const state = require('./state');
const manager = require('./manager');
const panels = require('./panels');
const apiApp = require('./api');
const { encrypt } = require('./crypto');

if (!process.env.MASTER_TOKEN) { console.error('❌ MASTER_TOKEN manquant'); process.exit(1); }
if (!process.env.OWNER_DISCORD_ID) { console.error('❌ OWNER_DISCORD_ID manquant'); process.exit(1); }
if (!process.env.DASHBOARD_PASSWORD) { console.error('❌ DASHBOARD_PASSWORD manquant'); process.exit(1); }

const OWNER = process.env.OWNER_DISCORD_ID;
const COOLDOWN = parseInt(process.env.COOLDOWN_SECONDS || '30') * 1000;

const client = new Client({ intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildVoiceStates] });

const commands = [
  new SlashCommandBuilder().setName('panel').setDescription('🦓 Ouvrir le panneau radio'),
  new SlashCommandBuilder().setName('admin').setDescription('👑 Panneau administrateur (owner)'),
].map(c => c.toJSON());

client.once(Events.ClientReady, async (c) => {
  console.log(`🦓 Zebry Radio connecté : ${c.user.tag}`);
  console.log(`🌐 Dashboard : http://localhost:${process.env.API_PORT || 3000}`);
  await c.application.commands.set(commands);
  try { c.user.setActivity('🦓 /panel', { type: 3 }); } catch {}
});

client.on(Events.InteractionCreate, async (i) => {
  if (!i.guildId) {
    if (i.isRepliable() && !i.replied && !i.deferred)
      return i.reply({ content: '❌ Utilise dans un serveur.', flags: MessageFlags.Ephemeral });
    return;
  }

  const isOwner = i.user.id === OWNER;
  const guildId = i.guildId;
  const guildName = i.guild?.name || 'ce serveur';

  try {
    // ===== SLASH =====
    if (i.isChatInputCommand()) {
      if (i.commandName === 'panel') {
        return i.reply({ ...panels.buildUserPanel(guildId, guildName), flags: MessageFlags.Ephemeral });
      }
      if (i.commandName === 'admin') {
        if (!isOwner) return i.reply({ content: '❌ Admin uniquement.', flags: MessageFlags.Ephemeral });
        return i.reply({ ...panels.buildAdminPanel(client), flags: MessageFlags.Ephemeral });
      }
    }

    // ===== BUTTONS =====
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

      // Bouton "Changer l'URL" pour le fichier perso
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
        if (s.radio_key === 'custom' && !s.custom_url) return i.reply({ content: '❌ Configure l\'URL du fichier perso d\'abord.', flags: MessageFlags.Ephemeral });

        const cd = state.getCooldown(guildId, i.user.id, COOLDOWN);
        if (cd > 0 && !isOwner) return i.reply({ content: `⏱️ Patiente ${cd}s.`, flags: MessageFlags.Ephemeral });

        await i.deferUpdate();
        try {
          await manager.startRadio(guildId, s.channel_id, s.radio_key, i.user.id, s.custom_url);
          state.touchUser(guildId, i.user.id);
          return i.editReply(panels.buildUserPanel(guildId, guildName));
        } catch (e) { return i.followUp({ content: `❌ ${e.message}`, flags: MessageFlags.Ephemeral }); }
      }

      if (i.customId.startsWith('stop_radio_')) {
        await i.deferUpdate();
        await manager.stopRadio(guildId);
        state.touchUser(guildId, i.user.id);
        return i.editReply(panels.buildUserPanel(guildId, guildName));
      }

      // Admin
      if (i.customId.startsWith('admin_')) {
        if (!isOwner) return i.reply({ content: '❌ Admin uniquement.', flags: MessageFlags.Ephemeral });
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

    // ===== SELECT radio =====
    if (i.isStringSelectMenu() && i.customId.startsWith('pick_radio_')) {
      const radioKey = i.values[0];
      const cd = state.getCooldown(guildId, i.user.id, COOLDOWN);
      if (cd > 0 && !isOwner) return i.reply({ content: `⏱️ Patiente ${cd}s.`, flags: MessageFlags.Ephemeral });

      await i.deferUpdate();
      try {
        if (radioKey === 'custom') {
          // Demande l'URL via un modal
          const s = state.getGuild(guildId);
          if (s.custom_url) {
            // Déjà configuré → on utilise
            if (manager.isRunning(guildId)) await manager.changeRadio(guildId, 'custom', i.user.id, s.custom_url);
            else state.updateGuild(guildId, { radio_key: 'custom' });
          } else {
            // Pas encore d'URL → ouvre un modal
            const m = new ModalBuilder().setCustomId(`modal_custom_${guildId}`).setTitle('URL du fichier audio');
            m.addComponents(new ActionRowBuilder().addComponents(
              new TextInputBuilder().setCustomId('url').setLabel('URL directe (MP3/AAC/HLS)').setStyle(TextInputStyle.Short).setRequired(true)
            ));
            return i.showModal(m);
          }
        } else {
          if (manager.isRunning(guildId)) await manager.changeRadio(guildId, radioKey, i.user.id);
          else state.updateGuild(guildId, { radio_key: radioKey });
        }
        state.touchUser(guildId, i.user.id);
        return i.editReply(panels.buildUserPanel(guildId, guildName));
      } catch (e) { return i.followUp({ content: `❌ ${e.message}`, flags: MessageFlags.Ephemeral }); }
    }

    // ===== MODALS =====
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
        if (!/^https?:\/\/.+/i.test(url)) return i.reply({ content: '❌ URL invalide (http/https requis).', flags: MessageFlags.Ephemeral });
        state.updateGuild(guildId, { radio_key: 'custom', custom_url: url });
        if (manager.isRunning(guildId)) {
          await manager.changeRadio(guildId, 'custom', i.user.id, url);
        }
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

// ===== HTTP (API + WS) =====
const server = http.createServer(apiApp);
const io = new Server(server);
io.on('connection', (s) => console.log('🔌 WS:', s.id));
manager.setIO?.(io);
apiApp.set('client', client);

server.listen(process.env.API_PORT || 3000, () => {
  console.log(`🌐 Dashboard : http://localhost:${process.env.API_PORT || 3000}`);
});

client.login(process.env.MASTER_TOKEN);