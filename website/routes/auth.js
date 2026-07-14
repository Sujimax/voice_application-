const express = require('express');
const router = express.Router();

const DEMO_USER = {
    id: 'demo-user-001',
    name: 'Demo User',
    email: 'demo@systech.com'
};

router.get('/login', (req, res) => {
    req.session.user = DEMO_USER;
    res.redirect('/dashboard');
});

router.get('/callback', (req, res) => {
    req.session.user = DEMO_USER;
    res.redirect('/dashboard');
});

router.get('/logout', (req, res) => {
    req.session.destroy(() => {
        res.redirect('/');
    });
});

module.exports = router;
