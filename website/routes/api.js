const express = require('express');
const fs = require('fs');
const path = require('path');
const router = express.Router();

const DATA_FILE = path.join(__dirname, '..', 'data', 'users.json');

const DEMO_USER = {
    id: 'demo-user-001',
    name: 'Demo User',
    email: 'demo@systech.com'
};

function readUsers() {
    try {
        const data = fs.readFileSync(DATA_FILE, 'utf8');
        return JSON.parse(data);
    } catch {
        return {};
    }
}

function writeUsers(users) {
    fs.writeFileSync(DATA_FILE, JSON.stringify(users, null, 2), 'utf8');
}

function getUserId(req) {
    if (req.isAuthenticated() && req.user) {
        return req.user.oid || req.user.id;
    }
    if (req.session && req.session.user) {
        return req.session.user.id;
    }
    return DEMO_USER.id;
}

function getUserInfo(req) {
    if (req.isAuthenticated() && req.user) {
        return {
            email: req.user._json?.preferred_username || req.user.email || req.user.username,
            name: req.user.displayName || req.user.name
        };
    }
    if (req.session && req.session.user) {
        return { email: req.session.user.email, name: req.session.user.name };
    }
    return { email: DEMO_USER.email, name: DEMO_USER.name };
}

router.get('/selections', (req, res) => {
    const userId = getUserId(req);
    const userInfo = getUserInfo(req);
    const users = readUsers();
    const user = users[userId];
    res.json({
        userId,
        email: userInfo.email,
        name: userInfo.name,
        apps: user ? user.apps : []
    });
});

router.get('/selections/:userId', (req, res) => {
    const { userId } = req.params;
    const users = readUsers();
    const user = users[userId];
    if (!user) {
        return res.json({ userId, apps: [] });
    }
    res.json({ userId, apps: user.apps });
});

router.post('/selections', (req, res) => {
    const userId = getUserId(req);
    const userInfo = getUserInfo(req);
    const { apps } = req.body;

    if (!Array.isArray(apps)) {
        return res.status(400).json({ error: 'apps must be an array' });
    }

    const validApps = ['outlook', 'teams', 'chrome', 'edge', 'word', 'excel', 'powerbi', 'vscode', 'notepad'];
    const filteredApps = apps.filter(app => validApps.includes(app));

    const users = readUsers();
    users[userId] = {
        apps: filteredApps,
        email: userInfo.email,
        name: userInfo.name,
        updatedAt: new Date().toISOString()
    };

    writeUsers(users);
    res.json({ success: true, apps: filteredApps });
});

router.delete('/selections', (req, res) => {
    const userId = getUserId(req);
    const users = readUsers();
    delete users[userId];
    writeUsers(users);
    res.json({ success: true });
});

module.exports = router;
