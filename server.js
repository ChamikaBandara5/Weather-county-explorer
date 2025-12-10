require('dotenv').config();

console.log('GOOGLE_CLIENT_ID:', process.env.GOOGLE_CLIENT_ID);
console.log('GOOGLE_CLIENT_SECRET:', process.env.GOOGLE_CLIENT_SECRET);


require('dotenv').config();
const express = require('express');
const cors = require('cors');
const session = require('express-session');
const passport = require('passport');
const GoogleStrategy = require('passport-google-oauth20').Strategy;
const path = require('path');
const fs = require('fs');
const jwt = require('jsonwebtoken');

// Node fetch support
const fetch = (...args) => import('node-fetch').then(({default: fetch}) => fetch(...args));

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors({
    origin: ['http://localhost:3000', 'http://localhost:5500'],
    credentials: true
}));
app.use(express.json());
app.use(express.static(__dirname));

app.use(session({
    secret: process.env.SESSION_SECRET || 'soc-project-secret-key-2025',
    resave: false,
    saveUninitialized: false,
    cookie: { secure: false, maxAge: 24 * 60 * 60 * 1000 }
}));

app.use(passport.initialize());
app.use(passport.session());

// Passport serialization
passport.serializeUser((user, done) => done(null, user));
passport.deserializeUser((user, done) => done(null, user));

// Google OAuth Strategy
if (!process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET) {
    console.error('❌ Google OAuth credentials missing in .env file!');
    process.exit(1); // Stop server if credentials missing
}

passport.use(new GoogleStrategy({
    clientID: process.env.GOOGLE_CLIENT_ID,
    clientSecret: process.env.GOOGLE_CLIENT_SECRET,
    callbackURL: `http://localhost:${PORT}/auth/google/callback`,
    proxy: true
},
(accessToken, refreshToken, profile, done) => {
    const user = {
        id: profile.id,
        name: profile.displayName,
        email: profile.emails ? profile.emails[0].value : `${profile.id}@google.com`,
        picture: profile.photos ? profile.photos[0].value : `https://ui-avatars.com/api/?name=${encodeURIComponent(profile.displayName)}&background=667eea&color=fff`
    };
    
    // JWT token
    const token = jwt.sign(
        { userId: user.id, email: user.email, name: user.name },
        process.env.JWT_SECRET || 'soc-project-jwt-secret-2025',
        { expiresIn: '24h' }
    );
    user.token = token;
    return done(null, user);
}));

// File-based storage
const DATA_FILE = 'data.json';
if (!fs.existsSync(DATA_FILE)) fs.writeFileSync(DATA_FILE, JSON.stringify([]));

function readData() {
    try { return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8')); } 
    catch { return []; }
}

function writeData(data) {
    try { fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2)); return true; } 
    catch (err) { console.error(err); return false; }
}

// Auth middleware
const authenticateToken = (req, res, next) => {
    const token = req.headers['authorization']?.split(' ')[1];
    if (!token) return res.status(401).json({ error: 'Authentication required' });

    try {
        req.user = jwt.verify(token, process.env.JWT_SECRET || 'soc-project-jwt-secret-2025');
        next();
    } catch {
        res.status(403).json({ error: 'Invalid or expired token' });
    }
};

// API key middleware
const validateApiKey = (req, res, next) => {
    const apiKey = req.headers['x-api-key'];
    if (!apiKey) return res.status(401).json({ error: 'API key required' });

    const validKeys = ['soc-project-api-key-2025', 'weather-api-key-2025'];
    if (!validKeys.includes(apiKey)) return res.status(403).json({ error: 'Invalid API key' });

    req.apiKey = apiKey;
    next();
};

// ================== GOOGLE OAUTH ROUTES ==================
app.get('/auth/google', passport.authenticate('google', { scope: ['profile','email'], prompt: 'select_account' }));

app.get('/auth/google/callback', 
    passport.authenticate('google', { failureRedirect: '/login-error.html', session: false }),
    (req, res) => {
        const token = req.user.token;
        res.redirect(`/callback.html?token=${token}&user=${encodeURIComponent(JSON.stringify(req.user))}`);
    }
);

// ================== DATA STORAGE ROUTES ==================
app.post('/api/store', authenticateToken, validateApiKey, (req, res) => {
    try {
        const { aggregatedData } = req.body;
        if (!aggregatedData) return res.status(400).json({ error: 'Data required' });

        const newRecord = {
            id: Date.now().toString(),
            timestamp: new Date().toISOString(),
            userId: req.user.userId,
            userEmail: req.user.email,
            userName: req.user.name,
            city: aggregatedData.city,
            country: aggregatedData.weather?.location?.country || 'Unknown',
            aggregatedData,
            apiKeyUsed: req.apiKey,
            ipAddress: req.ip
        };

        const data = readData();
        data.unshift(newRecord);
        if (data.length > 1000) data.pop();
        if (!writeData(data)) return res.status(500).json({ error: 'Failed to save data' });

        res.status(201).json({ message: 'Data stored successfully', id: newRecord.id, timestamp: newRecord.timestamp });
    } catch (err) { res.status(500).json({ error: 'Failed to store data' }); }
});

app.get('/api/records', authenticateToken, validateApiKey, (req, res) => {
    try {
        const { limit = 10, page = 1 } = req.query;
        let data = readData();
        if (req.user.email !== 'admin@soc.com') data = data.filter(r => r.userId === req.user.userId);

        const start = (page-1)*limit, end = start + parseInt(limit);
        const records = data.slice(start,end).map(r => ({
            id: r.id, timestamp: r.timestamp, city: r.city, country: r.country,
            userName: r.userName, userEmail: r.userEmail
        }));

        res.json({ records, total: data.length, page: parseInt(page), totalPages: Math.ceil(data.length/limit) });
    } catch { res.status(500).json({ error: 'Failed to retrieve records' }); }
});

// ================== API PROXY ROUTES ==================
app.get('/api/weather', async (req,res) => {
    try {
        const { city, lat, lon } = req.query;
        const apiKey = process.env.WEATHER_API_KEY;
        if (!city && (!lat || !lon)) return res.status(400).json({ error: 'City or coordinates required' });

        const url = city ? 
            `https://api.weatherapi.com/v1/forecast.json?key=${apiKey}&q=${encodeURIComponent(city)}&days=7&aqi=yes&alerts=yes` :
            `https://api.weatherapi.com/v1/forecast.json?key=${apiKey}&q=${lat},${lon}&days=7&aqi=yes&alerts=yes`;

        const response = await fetch(url);
        if (!response.ok) throw new Error('Failed to fetch weather data');

        res.json(await response.json());
    } catch (err) { res.status(500).json({ error: err.message }); }
});

app.get('/api/country', async (req,res) => {
    try {
        const { name } = req.query;
        if (!name) return res.status(400).json({ error: 'Country name required' });

        const response = await fetch(`https://restcountries.com/v3.1/name/${encodeURIComponent(name)}`);
        if (!response.ok) throw new Error('Failed to fetch country data');

        res.json(await response.json());
    } catch (err) { res.status(500).json({ error: err.message }); }
});

app.get('/api/covid', async (req,res) => {
    try {
        const { country } = req.query;
        if (!country) return res.status(400).json({ error: 'Country name required' });

        const response = await fetch(`https://disease.sh/v3/covid-19/countries/${encodeURIComponent(country)}`);
        if (!response.ok) throw new Error('Failed to fetch COVID data');

        res.json(await response.json());
    } catch (err) { res.status(500).json({ error: err.message }); }
});

// ================== STATIC FILES & ERROR HANDLING ==================
app.get('/callback.html', (req,res) => res.sendFile(path.join(__dirname,'callback.html')));
app.get('/login-error.html', (req,res) => res.sendFile(path.join(__dirname,'login-error.html')));
app.get('*', (req,res) => res.sendFile(path.join(__dirname,'index.html')));

app.use((err, req, res, next) => {
    console.error(err.stack);
    res.status(500).json({ error:'Something went wrong!', message:err.message });
});

app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
    console.log('✅ Real Google OAuth enabled');
    console.log('Login URL: http://localhost:' + PORT + '/auth/google');
});
