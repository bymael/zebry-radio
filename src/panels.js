const { EmbedBuilder, ActionRowBuilder, StringSelectMenuBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const radios = require('./radios');
const state = require('./state');
const manager = require('./manager');

/**
 * Panneau d'aide (identique à Crow Bots)
 */
function buildHelpPanel() {
  const embed = new EmbedBuilder()
    .setColor(0xED4245) // Couleur rouge pour correspondre au design
    .setTitle('Liste des commandes disponibles')
    .addFields(
      { name: '`/join [salon]`', value: 'Me fait rejoindre un salon' },
      { name: '`/leave`', value: 'Me fait quitter mon salon actuel' },
      { name: '`/mode <automatic/manual>`', value: 'En mode automatique, je rejoins automatiquement quand quelqu\'un va dans mon salon, en mode manuel je ne rejoins que quand quelqu\'un utilise la commande `/join`' },
      { name: '`/ephemeral <admin/dj/other> <on/off>`', value: 'Configure les messages invisibles pour certains membres du serveur' },
      { name: '`/dj <add/del> <rôle>`', value: 'Ajoute ou supprime un rôle DJ' },
      { name: '`/settings`', value: 'Affiche les paramètres du bot' },
      { name: '`/zebry`', value: 'Affiche une invitation pour rejoindre le serveur de support du bot' }
    )
    .setFooter({ text: 'Zebry Radio' });

  return { embeds: [embed] };
}

/**
 * Panneau utilisateur interactif (boutons/menus)
 */
function buildUserPanel(guildId, guildName = 'ce serveur') {
  const s = state.getGuild(guildId);
  const running = manager.isRunning(guildId);
  const isCustom = s.radio_key === 'custom';
  const radio = radios[s.radio_key];

  const radioLabel = isCustom
    ? '📁 Fichier perso'
    : `${radio?.emoji || ''} ${radio?.name || '?'}`;

  const embed = new EmbedBuilder()
    .setColor(running ? 0x57F287 : 0x2B2D31)
    .setAuthor({ name: 'Zebry Radio' })
    .setTitle(`🦓 Panneau radio — ${guildName}`)
    .setDescription(running
      ? `Le bot radio **joue actuellement** dans <#${s.channel_id}>.`
      : `Le bot radio est **arrêté sur ce serveur**.`)
    .addFields(
      { name: '📻 Radio', value: radioLabel, inline: true },
      { name: '🔊 Salon', value: s.channel_id ? `<#${s.channel_id}>` : '*Aucun*', inline: true },
      { name: '⏱️ Statut', value: running ? '🟢 En ligne' : '⚪ Arrêté', inline: true },
    )
    .setFooter({ text: s.changed_by ? `Dernier changement par ${s.changed_by}` : 'Zebry Radio' })
    .setTimestamp();

  const radioOptions = Object.entries(radios).map(([k, v]) => ({
    label: v.name,
    value: k,
    emoji: v.emoji,
    default: k === s.radio_key,
  }));

  const components = [
    new ActionRowBuilder().addComponents(
      new StringSelectMenuBuilder().setCustomId(`pick_radio_${guildId}`)
        .setPlaceholder('📻 Choisir une radio')
        .addOptions(radioOptions)
    ),
    new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`pick_channel_${guildId}`).setLabel('Choisir salon').setEmoji('🔊').setStyle(ButtonStyle.Secondary),
      running
        ? new ButtonBuilder().setCustomId(`stop_radio_${guildId}`).setLabel('Arrêter').setEmoji('⏹️').setStyle(ButtonStyle.Danger)
        : new ButtonBuilder().setCustomId(`start_radio_${guildId}`).setLabel('Démarrer').setEmoji('▶️').setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId(`refresh_${guildId}`).setLabel('Rafraîchir').setEmoji('🔄').setStyle(ButtonStyle.Secondary),
    ),
  ];

  if (isCustom) {
    components[1].addComponents(
      new ButtonBuilder().setCustomId(`custom_url_${guildId}`).setLabel('Changer l\'URL').setEmoji('🔗').setStyle(ButtonStyle.Primary)
    );
  }

  return { embeds: [embed], components };
}

/**
 * Panneau admin global
 */
function buildAdminPanel(client) {
  const guilds = state.listGuilds();
  const running = manager.listRunning();

  const embed = new EmbedBuilder()
    .setColor(0xED4245)
    .setAuthor({ name: 'Zebry Radio • Admin' })
    .setTitle('👑 Panneau administrateur')
    .setDescription(`**${guilds.length}** serveur(s) • **${running.length}** en vocal`)
    .setTimestamp();

  const fields = [];
  for (const gid of guilds.slice(0, 10)) {
    const s = state.getGuild(gid);
    const guild = client.guilds.cache.get(gid);
    const name = guild?.name || `Serveur ${gid}`;
    const status = running.includes(gid) ? '🟢' : '⚪';
    const radioLabel = s.radio_key === 'custom' ? '📁 Fichier perso' : `${radios[s.radio_key]?.emoji || ''} ${radios[s.radio_key]?.name || '?'}`;
    fields.push({
      name: `${status} ${name}`,
      value: `${radioLabel} • ${s.channel_id ? `<#${s.channel_id}>` : '*Pas de salon*'}`,
      inline: false,
    });
  }
  if (fields.length) embed.addFields(fields);

  return {
    embeds: [embed],
    components: [new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('admin_stop_all').setLabel('Tout arrêter').setEmoji('⏹️').setStyle(ButtonStyle.Danger),
      new ButtonBuilder().setCustomId('admin_reset_all').setLabel('Reset global').setEmoji('🔄').setStyle(ButtonStyle.Danger),
      new ButtonBuilder().setCustomId('admin_reload').setLabel('Rafraîchir').setEmoji('♻️').setStyle(ButtonStyle.Secondary),
    )],
  };
}

module.exports = { buildHelpPanel, buildUserPanel, buildAdminPanel };
