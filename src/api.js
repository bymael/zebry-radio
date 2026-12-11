const express = require('express');
const db = require('./db');
const manager = require('./manager');
const radios = require('./radios');
const state = require('./state');

const app = express();
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

function auth(req, res, next) {
  if (req.headers['x-password'] === process.env.DASHBOARD_PASSWORD) return next();
  if (req.cookies?.auth === process.env.DASHBOARD_PASSWORD) return next();
  return res.status(401).json({ error: 'Non autorisé' });
}

// Login
app.get('/', (req, res) => {
  res.send(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>Zebry Radio</title>
<style>body{font-family:system-ui;background:#1e1f22;color:#fff;display:flex;align-items:center;justify-content:center;height:100vh;margin:0}
.box{background:#2b2d31;padding:32px;border-radius:12px;width:340px;box-shadow:0 4px 24px rgba(0,0,0,.4)}
h1{margin:0 0 4px;font-size:22px}.sub{color:#aaa;font-size:13px;margin-bottom:20px}
input{width:100%;padding:11px;border-radius:6px;border:none;background:#1e1f22;color:#fff;margin-bottom:12px;box-sizing:border-box;font-size:14px}
button{width:100%;padding:11px;border-radius:6px;border:none;background:#5865F2;color:#fff;cursor:pointer;font-weight:600;font-size:14px}
button:hover{background:#4752c4}.err{color:#ED4245;font-size:13px;margin-top:8px;display:none}</style>
</head><body><div class="box"><h1>🦓 Zebry Radio</h1><div class="sub">Dashboard administrateur</div>
<form onsubmit="event.preventDefault();const p=document.querySelector('input').value;fetch('/api/ping',{headers:{'x-password':p}}).then(r=>{if(r.ok){localStorage.setItem('pw',p);location.href='/dashboard'}else{document.querySelector('.err').style.display='block'}})">
<input type="password" placeholder="Mot de passe" autofocus><button>Connexion</button>
<div class="err">❌ Mot de passe incorrect</div></form></div></body></html>`);
});

app.get('/api/ping', auth, (req, res) => res.json({ ok: true }));

// Dashboard
app.get('/dashboard', (req, res) => {
  res.send(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>Zebry Radio — Dashboard</title>
<style>
*{box-sizing:border-box}body{font-family:system-ui;background:#1e1f22;color:#fff;margin:0;padding:24px}
h1{margin:0 0 4px}.sub{color:#aaa;font-size:13px;margin-bottom:24px}
.stats{display:flex;gap:16px;margin-bottom:24px;flex-wrap:wrap}
.stat{background:#2b2d31;padding:16px 24px;border-radius:8px;min-width:130px}
.stat .l{font-size:12px;color:#aaa;text-transform:uppercase;letter-spacing:.5px}
.stat .v{font-size:28px;font-weight:700;margin-top:4px}
table{width:100%;border-collapse:collapse;background:#2b2d31;border-radius:8px;overflow:hidden}
th{text-align:left;color:#aaa;font-size:12px;padding:12px;background:#25262a;text-transform:uppercase;letter-spacing:.5px}
td{padding:12px;border-top:1px solid #1e1f22}code{background:#1e1f22;padding:2px 6px;border-radius:4px;font-size:13px}
button{padding:7px 14px;border-radius:6px;border:none;cursor:pointer;margin-right:4px;font-weight:600;font-size:13px}
.start{background:#57F287;color:#000}.stop{background:#ED4245;color:#fff}
.delete{background:#444;color:#fff}.radio-btn{background:#5865F2;color:#fff}
button:hover{opacity:.85}
#ws{position:fixed;bottom:16px;right:16px;font-size:12px;padding:8px 14px;border-radius:20px;background:#2b2d31;font-weight:600}
.logout{position:fixed;top:16px;right:16px;background:#444;color:#fff;padding:8px 14px;border-radius:6px;border:none;cursor:pointer}
</style></head><body>
<button class="logout" onclick="localStorage.removeItem('pw');location.href='/'">Déconnexion</button>
<h1>🦓 Zebry Radio</h1><div class="sub">Dashboard administrateur — tous les serveurs</div>
<div class="stats" id="stats"></div>
<table><thead><tr><th>Serveur</th><th>Radio</th><th>Salon</th><th>Statut</th><th>Actions</th></tr></thead>
<tbody id="rows"></tbody></table>
<div id="ws">🔴</div>
<script src="/socket.io/socket.io.js"></script>
<script>
const pw = localStorage.getItem('pw'); if (!pw) location.href = '/';
const H = { 'x-password': pw };
const RADIOS = ${JSON.stringify(radios)};

async function api(path, method='GET', body) {
  const opts = { method, headers: { ...H, ...(body ? {'Content-Type':'application/json'} : {}) } };
  if (body) opts.body = JSON.stringify(body);
  const r = await fetch(path, opts);
  if (r.status === 401) { localStorage.removeItem('pw'); location.href = '/'; return null; }
  return r.json();
}

async function refresh() {
  const [guilds, stats] = await Promise.all([api('/api/guilds'), api('/api/stats')]);
  if (!guilds) return;
  document.getElementById('stats').innerHTML = [
    ['Serveurs', stats.total], ['En ligne', stats.running], ['Radios', Object.keys(RADIOS).length]
  ].map(([k,v]) => \`<div class="stat"><div class="l">\${k}</div><div class="v">\${v}</div></div>\`).join('');
  document.getElementById('rows').innerHTML = guilds.length ? guilds.map(g => \`
    <tr>
      <td><b>\${g.name}</b><br><small style="color:#888">\${g.id}</small></td>
      <td>\${g.radio_key === 'custom' ? '📁 Fichier perso' : (RADIOS[g.radio_key]?.emoji + ' ' + RADIOS[g.radio_key]?.name)}</td>
      <td>\${g.channel_id ? '<code>'+g.channel_id+'</code>' : '<i style="color:#888">Aucun</i>'}</td>
      <td>\${g.running ? '🟢 En ligne' : '⚪ Arrêté'}</td>
      <td>
        <button class="\${g.running ? 'stop' : 'start'}" onclick="toggle('\${g.id}', \${g.running})">\${g.running ? '⏹️' : '▶️'}</button>
        <button class="radio-btn" onclick="changeRadio('\${g.id}')">📻</button>
      </td>
    </tr>\`).join('') : '<tr><td colspan="5" style="text-align:center;color:#888;padding:32px">Aucun serveur</td></tr>';
}

async function toggle(id, running) { await api(\`/api/guilds/\${id}/\${running ? 'stop' : 'start'}\`, 'POST'); refresh(); }
function changeRadio(id) {
  const keys = Object.keys(RADIOS).filter(k => k !== 'custom');
  const list = keys.map((k, i) => \`\${i+1}. \${RADIOS[k].emoji} \${RADIOS[k].name}\`).join('\\n');
  const c = parseInt(prompt(\`Choisir radio :\\n\\n\${list}\`)) - 1;
  if (c >= 0 && c < keys.length) api(\`/api/guilds/\${id}/radio\`, 'POST', { radio_key: keys[c] }).then(refresh);
}

const socket = io();
socket.on('connect', () => document.getElementById('ws').textContent = '🟢 Temps réel');
socket.on('disconnect', () => document.getElementById('ws').textContent = '🔴');
socket.on('bot:started', refresh);
socket.on('bot:stopped', refresh);
refresh();
</script></body></html>`);
});

// API
app.get('/api/guilds', auth, (req, res) => {
  const guilds = state.listGuilds();
  res.json(guilds.map(gid => {
    const s = state.getGuild(gid);
    const guild = req.app.get('client')?.guilds.cache.get(gid);
    return {
      id: gid,
      name: guild?.name || `Serveur ${gid}`,
      radio_key: s.radio_key,
      channel_id: s.channel_id,
      running: manager.isRunning(gid),
    };
  }));
});

app.get('/api/stats', auth, (req, res) => {
  res.json({
    total: state.listGuilds().length,
    running: manager.listRunning().length,
  });
});

app.post('/api/guilds/:id/start', auth, async (req, res) => {
  const s = state.getGuild(req.params.id);
  if (!s.channel_id) return res.status(400).json({ error: 'Aucun salon configuré pour ce serveur.' });
  try {
    await manager.startRadio(req.params.id, s.channel_id, s.radio_key, 'dashboard', s.custom_url);
    res.json({ ok: true });
  } catch (e) { res.status(400).json({ error: e.message }); }
});

app.post('/api/guilds/:id/stop', auth, async (req, res) => {
  try { await manager.stopRadio(req.params.id); res.json({ ok: true }); }
  catch (e) { res.status(400).json({ error: e.message }); }
});

app.post('/api/guilds/:id/radio', auth, async (req, res) => {
  const { radio_key } = req.body;
  if (!radios[radio_key] || radio_key === 'custom') return res.status(400).json({ error: 'Radio invalide.' });
  try {
    await manager.changeRadio(req.params.id, radio_key, 'dashboard');
    res.json({ ok: true });
  } catch (e) { res.status(400).json({ error: e.message }); }
});

module.exports = app;