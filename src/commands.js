const { SlashCommandBuilder, ChannelType, PermissionFlagsBits } = require('discord.js');

module.exports = [
  // ===== PUBLIC =====
  new SlashCommandBuilder()
    .setName('panel')
    .setDescription('🦓 Ouvrir le panneau radio'),

  new SlashCommandBuilder()
    .setName('join')
    .setDescription('Rejoindre un salon vocal')
    .addChannelOption(o =>
      o.setName('salon')
        .setDescription('Salon vocal (optionnel — utilise ton salon actuel par défaut)')
        .addChannelTypes(ChannelType.GuildVoice)
        .setRequired(false)
    ),

  new SlashCommandBuilder()
    .setName('leave')
    .setDescription('Quitter le salon vocal actuel'),

  new SlashCommandBuilder()
    .setName('settings')
    .setDescription('Afficher les paramètres actuels du bot sur ce serveur'),

  new SlashCommandBuilder()
    .setName('crowbots')
    .setDescription('Obtenir l\'invitation du serveur de support Zebry'),

  // ===== DJ / MODÉRATION =====
  new SlashCommandBuilder()
    .setName('mode')
    .setDescription('Définir le mode de connexion vocale (DJ uniquement)')
    .addStringOption(o =>
      o.setName('mode')
        .setDescription('Mode de fonctionnement')
        .setRequired(true)
        .addChoices(
          { name: '🤖 Automatic — le bot suit les membres', value: 'automatic' },
          { name: '✋ Manual — seulement sur /join', value: 'manual' }
        )
    ),

  new SlashCommandBuilder()
    .setName('ephemeral')
    .setDescription('Activer/désactiver les messages éphémères par groupe (DJ uniquement)')
    .addStringOption(o =>
      o.setName('groupe')
        .setDescription('Groupe concerné')
        .setRequired(true)
        .addChoices(
          { name: 'Admin (owner)', value: 'admin' },
          { name: 'DJ', value: 'dj' },
          { name: 'Autres membres', value: 'other' }
        )
    )
    .addStringOption(o =>
      o.setName('etat')
        .setDescription('Activer ou désactiver')
        .setRequired(true)
        .addChoices(
          { name: 'On (caché)', value: 'on' },
          { name: 'Off (visible)', value: 'off' }
        )
    ),

  new SlashCommandBuilder()
    .setName('dj')
    .setDescription('Gérer les rôles DJ (owner uniquement)')
    .addStringOption(o =>
      o.setName('action')
        .setDescription('Action à effectuer')
        .setRequired(true)
        .addChoices(
          { name: 'add — Ajouter un rôle DJ', value: 'add' },
          { name: 'del — Retirer un rôle DJ', value: 'del' },
          { name: 'list — Lister les rôles DJ', value: 'list' }
        )
    )
    .addRoleOption(o =>
      o.setName('role')
        .setDescription('Rôle à ajouter/retirer (ignoré pour "list")')
        .setRequired(false)
    ),

  // ===== ADMIN =====
  new SlashCommandBuilder()
    .setName('admin')
    .setDescription('👑 Panneau administrateur global (owner uniquement)'),
];
