require('dotenv').config();
const express = require('express');
const session = require('express-session');
const path = require('path');
const fs = require('fs');

const app = express();
const PORT = 3001;

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use((req, res, next) => {
    res.header('Access-Control-Allow-Origin', '*');
    res.header('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
    res.header('Access-Control-Allow-Headers', 'Content-Type');
    if (req.method === 'OPTIONS') return res.sendStatus(200);
    next();
});

app.use(session({
    secret: 'voice-assistant-secret',
    resave: false,
    saveUninitialized: false,
    cookie: { secure: false }
}));

const DATA_DIR = path.join(__dirname, 'data');
const DATA_FILE = path.join(DATA_DIR, 'users.json');

if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
if (!fs.existsSync(DATA_FILE)) fs.writeFileSync(DATA_FILE, '{}', 'utf8');

function readData() {
    try {
        const raw = fs.readFileSync(DATA_FILE, 'utf8').trim();
        if (!raw) return {};
        return JSON.parse(raw);
    } catch { return {}; }
}

function writeData(data) {
    fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2), 'utf8');
}

app.use(express.static(__dirname));

app.get('/', (req, res) => res.sendFile(path.join(__dirname, 'index.html')));
app.get('/login', (req, res) => res.sendFile(path.join(__dirname, 'login.html')));
app.get('/apps', (req, res) => res.sendFile(path.join(__dirname, 'apps.html')));
app.get('/dashboard', (req, res) => res.sendFile(path.join(__dirname, 'views', 'dashboard.html')));

app.get('/api/selections', (req, res) => {
    const uid = 'demo-user-001';
    const data = readData();
    const user = data[uid];
    res.json({ userId: uid, apps: user ? user.apps : [] });
});

app.get('/api/selections/:userId', (req, res) => {
    const data = readData();
    const user = data[req.params.userId];
    res.json({ userId: req.params.userId, apps: user ? user.apps : [] });
});

app.post('/api/selections/reset', (req, res) => {
    const uid = 'demo-user-001';
    const data = readData();
    data[uid] = { apps: [], updatedAt: new Date().toISOString() };
    writeData(data);
    console.log('Selections reset for', uid);
    res.json({ success: true, apps: [] });
});

app.post('/api/selections', (req, res) => {
    const { apps, userId } = req.body;
    const uid = userId || 'demo-user-001';

    if (!Array.isArray(apps)) {
        return res.status(400).json({ error: 'apps must be an array' });
    }

    const validApps = ['outlook', 'teams', 'chrome', 'edge', 'word', 'excel', 'powerbi', 'vscode'];
    const filteredApps = apps.filter(app => validApps.includes(app));

    const data = readData();
    data[uid] = { apps: filteredApps, updatedAt: new Date().toISOString() };
    writeData(data);

    console.log('Saved for', uid, ':', filteredApps);
    res.json({ success: true, apps: filteredApps });
});

app.listen(PORT, () => {
    console.log('Server running at http://localhost:' + PORT);
    const { exec } = require('child_process');
    exec('start http://localhost:' + PORT);
    exec('npx electron .', { cwd: path.join(__dirname, '..') });
});
