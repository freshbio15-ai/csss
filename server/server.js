import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __dirname = dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: join(__dirname, '.env') });

const app = express();
const PORT = process.env.PORT || 3001;

app.use(cors({ origin: ['http://localhost:5173', 'http://localhost:4173'] }));
app.use(express.json());

// ─── Simple in-memory cache ────────────────────────────────────────
const cache = new Map();
const CACHE_TTL = 5 * 60 * 1000; // 5 minutes

function getCached(key) {
  const entry = cache.get(key);
  if (entry && Date.now() - entry.time < CACHE_TTL) return entry.data;
  return null;
}

function setCache(key, data) {
  cache.set(key, { data, time: Date.now() });
}

// ─── Steam Profile ─────────────────────────────────────────────────
app.get('/api/profile/:steamid', async (req, res) => {
  const { steamid } = req.params;
  const cacheKey = `profile:${steamid}`;
  const cached = getCached(cacheKey);
  if (cached) return res.json(cached);

  try {
    const url = `https://api.steampowered.com/ISteamUser/GetPlayerSummaries/v0002/?key=${process.env.STEAM_API_KEY}&steamids=${steamid}`;
    const response = await fetch(url);
    const data = await response.json();
    const player = data?.response?.players?.[0] || null;
    setCache(cacheKey, player);
    res.json(player);
  } catch (err) {
    console.error('Steam profile error:', err.message);
    res.status(500).json({ error: 'Failed to fetch Steam profile' });
  }
});

// ─── Steam Inventory (CS2 = appid 730) ─────────────────────────────
app.get('/api/inventory/:steamid', async (req, res) => {
  const { steamid } = req.params;
  const cacheKey = `inventory:${steamid}`;
  const cached = getCached(cacheKey);
  if (cached) return res.json(cached);

  try {
    const url = `https://steamcommunity.com/inventory/${steamid}/730/2?l=english&count=2000`;
    const response = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
      }
    });

    if (response.status === 429) {
      return res.status(429).json({ error: 'Rate limited by Steam. Try again later.' });
    }
    if (response.status === 403) {
      return res.status(403).json({ error: 'Inventory is private. Make it public in Steam settings.' });
    }
    if (!response.ok) {
      return res.status(response.status).json({ error: `Steam returned ${response.status}` });
    }

    const text = await response.text();
    if (!text || text.trim() === '' || text.trim() === 'null') {
      return res.json([]);
    }

    let data;
    try {
      data = JSON.parse(text);
    } catch (e) {
      console.error('Inventory JSON parse error:', e.message, text.substring(0, 200));
      return res.status(500).json({ error: 'Invalid response from Steam' });
    }

    if (!data) {
      return res.json([]);
    }

    // Map assets to descriptions for richer data
    const items = [];
    if (data.descriptions && data.assets) {
      for (const asset of data.assets) {
        const desc = data.descriptions.find(
          d => d.classid === asset.classid && d.instanceid === asset.instanceid
        );
        if (desc) {
          // Determine rarity from tags
          let rarity = 'Common';
          let rarityColor = '#b0c3d9';
          let type = 'Other';
          let weapon = '';
          if (desc.tags) {
            for (const tag of desc.tags) {
              if (tag.category === 'Rarity') {
                rarity = tag.localized_tag_name;
                rarityColor = tag.color ? `#${tag.color}` : rarityColor;
              }
              if (tag.category === 'Type') {
                type = tag.localized_tag_name;
              }
              if (tag.category === 'Weapon') {
                weapon = tag.localized_tag_name;
              }
            }
          }

          items.push({
            assetid: asset.assetid,
            name: desc.market_hash_name || desc.name,
            icon: `https://community.akamai.steamstatic.com/economy/image/${desc.icon_url}`,
            iconLarge: desc.icon_url_large
              ? `https://community.akamai.steamstatic.com/economy/image/${desc.icon_url_large}`
              : null,
            rarity,
            rarityColor,
            type,
            weapon,
            tradable: desc.tradable === 1,
            marketable: desc.marketable === 1,
            nameColor: desc.name_color ? `#${desc.name_color}` : '#ffffff'
          });
        }
      }
    }

    if (items.length > 0) {
      setCache(cacheKey, items);
    }
    res.json(items);
  } catch (err) {
    console.error('Inventory error:', err.message);
    res.status(500).json({ error: 'Failed to fetch inventory' });
  }
});

// ─── Leetify Profile / Premier Stats ────────────────────────────────
app.get('/api/stats/:steamid', async (req, res) => {
  const { steamid } = req.params;
  const cacheKey = `stats:${steamid}`;
  const cached = getCached(cacheKey);
  if (cached) return res.json(cached);

  try {
    const url = `https://api-public.cs-prod.leetify.com/v3/profile?steam64_id=${steamid}`;
    const response = await fetch(url, {
      headers: {
        'Authorization': `Bearer ${process.env.LEETIFY_API_KEY}`,
        'Accept': 'application/json'
      }
    });

    if (!response.ok) {
      const text = await response.text();
      console.error('Leetify stats error:', response.status, text);
      return res.status(response.status).json({ error: `Leetify error: ${response.status}` });
    }

    const data = await response.json();
    setCache(cacheKey, data);
    res.json(data);
  } catch (err) {
    console.error('Leetify stats error:', err.message);
    res.status(500).json({ error: 'Failed to fetch Leetify stats' });
  }
});

// ─── Leetify Match History ──────────────────────────────────────────
app.get('/api/matches/:steamid', async (req, res) => {
  const { steamid } = req.params;
  const cacheKey = `matches:${steamid}`;
  const cached = getCached(cacheKey);
  if (cached) return res.json(cached);

  try {
    const url = `https://api-public.cs-prod.leetify.com/v3/profile/matches?steam64_id=${steamid}`;
    const response = await fetch(url, {
      headers: {
        'Authorization': `Bearer ${process.env.LEETIFY_API_KEY}`,
        'Accept': 'application/json'
      }
    });

    if (!response.ok) {
      const text = await response.text();
      console.error('Leetify matches error:', response.status, text);
      return res.status(response.status).json({ error: `Leetify error: ${response.status}` });
    }

    const data = await response.json();
    setCache(cacheKey, data);
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── Production Static Serving ─────────────────────────────────────
// Serve frontend dist/ files directly
app.use(express.static(join(__dirname, '../dist')));

// SPA Catch-all: Send index.html for any unknown paths
app.get('*', (req, res) => {
  res.sendFile(join(__dirname, '../dist/index.html'));
});

app.listen(PORT, () => {
  console.log(`🎮 CS2 Landing API running on port ${PORT}`);
});
