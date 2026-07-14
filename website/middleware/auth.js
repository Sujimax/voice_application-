const { OIDCStrategy } = require('passport-azure-ad');
const passport = require('passport');

const SYSTECH_DOMAIN = process.env.SYSTECH_DOMAIN || 'systech';

const azureConfig = {
    identityMetadata: `https://login.microsoftonline.com/${process.env.AZURE_TENANT_ID}/v2.0/.well-known/openid-configuration`,
    clientID: process.env.AZURE_CLIENT_ID,
    clientSecret: process.env.AZURE_CLIENT_SECRET,
    responseType: 'code',
    responseMode: 'query',
    redirectUrl: `http://localhost:${process.env.PORT || 3000}/auth/callback`,
    allowHttpForRedirectUrl: true,
    validateIssuer: false,
    passReqToCallback: false,
    scope: ['openid', 'profile', 'email', 'User.Read'],
    prompt: 'select_account'
};

passport.use(new OIDCStrategy(azureConfig, (profile, done) => {
    const email = profile._json?.preferred_username || profile._json?.email || '';

    if (!email.endsWith(`@${SYSTECH_DOMAIN}.onmicrosoft.com`) &&
        !email.endsWith(`@${SYSTECH_DOMAIN}.com`) &&
        !email.includes(SYSTECH_DOMAIN)) {
        return done(null, false, { message: 'Only Systech accounts are allowed.' });
    }

    return done(null, profile);
}));

function ensureAuthenticated(req, res, next) {
    if (req.isAuthenticated()) {
        return next();
    }
    res.redirect('/login');
}

module.exports = { ensureAuthenticated };
