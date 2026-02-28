const express = require('express');
const router = express.Router();

// Polymarket Gamma API base URL
const GAMMA_API = 'https://gamma-api.polymarket.com';
const CLOB_API = 'https://clob.polymarket.com';

// Cache for API responses
let marketCache = { data: null, timestamp: 0 };
let priceCache = {};
const CACHE_TTL = 30000; // 30 seconds

// Fetch markets from Polymarket
async function fetchPolymarkets(category = null, limit = 50) {
    const now = Date.now();
    const cacheKey = `${category || 'all'}-${limit}`;

    if (marketCache[cacheKey] && (now - marketCache[cacheKey].timestamp) < CACHE_TTL) {
        return marketCache[cacheKey].data;
    }

    try {
        let url = `${GAMMA_API}/markets?closed=false&limit=${limit}`;
        if (category) {
            url += `&tag=${encodeURIComponent(category)}`;
        }

        const response = await fetch(url);
        if (!response.ok) throw new Error('Failed to fetch markets');

        const data = await response.json();
        marketCache[cacheKey] = { data, timestamp: now };
        return data;
    } catch (error) {
        console.error('Polymarket fetch error:', error);
        return [];
    }
}

// Fetch events from Polymarket
async function fetchEvents(limit = 20) {
    try {
        const response = await fetch(`${GAMMA_API}/events?closed=false&limit=${limit}&active=true`);
        if (!response.ok) throw new Error('Failed to fetch events');
        return await response.json();
    } catch (error) {
        console.error('Events fetch error:', error);
        return [];
    }
}

// Fetch price for a specific market
async function fetchPrice(tokenId) {
    const now = Date.now();

    if (priceCache[tokenId] && (now - priceCache[tokenId].timestamp) < CACHE_TTL) {
        return priceCache[tokenId].data;
    }

    try {
        const response = await fetch(`${CLOB_API}/price?token_id=${tokenId}&side=buy`);
        if (!response.ok) throw new Error('Failed to fetch price');

        const data = await response.json();
        priceCache[tokenId] = { data, timestamp: now };
        return data;
    } catch (error) {
        console.error('Price fetch error:', error);
        return null;
    }
}

// Fetch XAUUSD from multiple sources
async function fetchXAUUSD() {
    try {
        // Try multiple free APIs for gold price
        const apis = [
            {
                url: 'https://api.metals.live/v1/spot/gold',
                parse: (data) => ({ price: data[0]?.price || data.price, change: 0 })
            },
            {
                url: 'https://api.gold-api.com/price/XAU',
                parse: (data) => ({ price: data.price, change: data.change || 0 })
            }
        ];

        for (const api of apis) {
            try {
                const response = await fetch(api.url, { timeout: 5000 });
                if (response.ok) {
                    const data = await response.json();
                    return api.parse(data);
                }
            } catch (e) {
                continue;
            }
        }

        // Fallback: return simulated data if APIs fail
        return {
            price: 2650 + (Math.random() * 50 - 25),
            change: (Math.random() * 2 - 1).toFixed(2),
            simulated: true
        };
    } catch (error) {
        console.error('XAUUSD fetch error:', error);
        return { price: 2650, change: 0, error: true };
    }
}

// Fetch multiple commodity prices
async function fetchCommodities() {
    try {
        const response = await fetch('https://api.metals.live/v1/spot');
        if (response.ok) {
            const data = await response.json();
            return data;
        }
    } catch (error) {
        console.error('Commodities fetch error:', error);
    }

    // Fallback data
    return [
        { metal: 'gold', price: 2650 + Math.random() * 20 },
        { metal: 'silver', price: 31.5 + Math.random() * 0.5 },
        { metal: 'platinum', price: 985 + Math.random() * 10 },
        { metal: 'palladium', price: 1020 + Math.random() * 15 }
    ];
}

// API Routes

// Get Polymarket markets
router.get('/markets', async (req, res) => {
    const { category, limit = 50 } = req.query;
    const markets = await fetchPolymarkets(category, parseInt(limit));
    res.json(markets);
});

// Get Polymarket events
router.get('/events', async (req, res) => {
    const { limit = 20 } = req.query;
    const events = await fetchEvents(parseInt(limit));
    res.json(events);
});

// Get trending/hot markets
router.get('/trending', async (req, res) => {
    try {
        const response = await fetch(`${GAMMA_API}/markets?closed=false&limit=20&order=volume24hr&ascending=false`);
        if (!response.ok) throw new Error('Failed to fetch trending');
        const data = await response.json();
        res.json(data);
    } catch (error) {
        res.json([]);
    }
});

// Get market by ID
router.get('/markets/:id', async (req, res) => {
    try {
        const response = await fetch(`${GAMMA_API}/markets/${req.params.id}`);
        if (!response.ok) throw new Error('Market not found');
        const data = await response.json();
        res.json(data);
    } catch (error) {
        res.status(404).json({ error: 'Market not found' });
    }
});

// Get XAUUSD price
router.get('/xauusd', async (req, res) => {
    const data = await fetchXAUUSD();
    res.json(data);
});

// Get all commodities
router.get('/commodities', async (req, res) => {
    const data = await fetchCommodities();
    res.json(data);
});

// Search markets
router.get('/search', async (req, res) => {
    const { q } = req.query;
    if (!q) return res.json([]);

    try {
        const response = await fetch(`${GAMMA_API}/markets?closed=false&limit=20`);
        if (!response.ok) throw new Error('Search failed');

        const markets = await response.json();
        const filtered = markets.filter(m =>
            m.question?.toLowerCase().includes(q.toLowerCase()) ||
            m.description?.toLowerCase().includes(q.toLowerCase())
        );
        res.json(filtered);
    } catch (error) {
        res.json([]);
    }
});

// Get market categories
router.get('/categories', async (req, res) => {
    try {
        const response = await fetch(`${GAMMA_API}/markets?closed=false&limit=100`);
        if (!response.ok) throw new Error('Failed to fetch');

        const markets = await response.json();
        const tags = new Set();
        markets.forEach(m => {
            if (m.tags) m.tags.forEach(t => tags.add(t));
        });

        res.json(Array.from(tags).sort());
    } catch (error) {
        res.json(['Politics', 'Sports', 'Crypto', 'Economics', 'Entertainment', 'Science']);
    }
});

module.exports = router;
