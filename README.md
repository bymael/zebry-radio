# 🦓 Zebry Radio

> Bot Discord de radio multi-serveurs avec dashboard web, 14 radios intégrées, lecture de fichiers personnalisés et gestion avancée des permissions (owner / DJ / membres).

![Node.js](https://img.shields.io/badge/Node.js-18%2B-green)
![Discord.js](https://img.shields.io/badge/discord.js-v14-blue)
![License](https://img.shields.io/badge/license-MIT-lightgrey)

---

## ✨ Fonctionnalités

- 🎵 **14 radios françaises** prêtes à l'emploi (Skyrock, NRJ, RTL, Europe 1, France Info, Rire & Chansons…)
- 🌍 **Multi-serveurs** — chaque serveur a sa propre radio, salon et configuration
- 🌐 **Dashboard web** — pilote tous les serveurs depuis ton navigateur (http://localhost:3000)
- 📁 **Fichiers personnalisés** — joue n'importe quel MP3/AAC/HLS via une URL directe
- 👥 **Accessible à tous** — n'importe quel membre peut utiliser `/panel` et `/join`
- 🎧 **Rôles DJ** — permissions intermédiaires pour la gestion radio
- 👑 **Mode owner** — commandes sensibles réservées à l'administrateur
- 🤖 **Mode automatique** — le bot suit automatiquement les membres qui changent de salon
- 🛡️ **Anti-spam** — cooldown configurable par utilisateur et par serveur
- ⚡ **Temps réel** — le dashboard se met à jour via WebSocket
- 🟣 **Statut Streaming** — le bot apparaît comme "en stream" sur Discord (`Zebry Dev 1.0`)

---

## 📋 Prérequis

- **Node.js 18+** — [télécharger](https://nodejs.org)
- Un **compte Discord** et une **application Discord** (gratuit)
- Un serveur (VPS, PC perso, Raspberry Pi…) pour héberger 24/7 *(facultatif pour tester)*
- **FFmpeg** (inclus via `ffmpeg-static`, pas d'installation manuelle requise)
- **Permissions Discord** requises : `Connect`, `Speak`, `Send Messages`, `View Channels`, `Read Message History`

---

## 🚀 Installation

### 1. Cloner le projet

```bash
git clone https://github.com/bymael/zebry-radio.git
cd zebry-radio
