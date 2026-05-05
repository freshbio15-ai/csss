// ═══════════════════════════════════════════════════
// CS2 Landing Page — Main JS
// ═══════════════════════════════════════════════════

const API_BASE = '/api';

// ─── DOM Elements ───
const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => document.querySelectorAll(sel);

const els = {
  bgImage: $('#bg-image'),
  bgImageNext: $('#bg-image-next'),
  loginSection: $('#login-section'),
  profileSection: $('#profile-section'),
  statsSection: $('#stats-section'),
  matchesSection: $('#matches-section'),
  inventorySection: $('#inventory-section'),
  steamidInput: $('#steamid-input'),
  loadBtn: $('#load-btn'),
  btnText: $('#load-btn .btn-text'),
  btnLoader: $('#load-btn .btn-loader'),
  loginError: $('#login-error'),
  profileAvatar: $('#profile-avatar'),
  profileStatus: $('#profile-status'),
  profileName: $('#profile-name'),
  profileId: $('#profile-id'),
  logoutBtn: $('#logout-btn'),
  inventoryGrid: $('#inventory-grid'),
  inventoryCount: $('#inventory-count'),
  matchesList: $('#matches-list'),
  skinModal: $('#skin-modal'),
  modalClose: $('#modal-close'),
  modalSkinImg: $('#modal-skin-img'),
  modalSkinName: $('#modal-skin-name'),
  modalSkinDetails: $('#modal-skin-details'),
};

let allItems = [];
let currentFilter = 'all';

// ─── Map Background Switcher ───
const mapThumbs = $$('.map-thumb');
mapThumbs.forEach((thumb) => {
  thumb.addEventListener('click', () => {
    const map = thumb.dataset.map;
    mapThumbs.forEach((t) => t.classList.remove('active'));
    thumb.classList.add('active');
    switchBackground(`/maps/${map}.png`);
  });
});

function switchBackground(url) {
  const current = els.bgImage;
  const next = els.bgImageNext;
  next.style.backgroundImage = `url('${url}')`;
  next.classList.add('bg-active');
  current.classList.remove('bg-active');
  setTimeout(() => {
    current.style.backgroundImage = `url('${url}')`;
    current.classList.add('bg-active');
    next.classList.remove('bg-active');
  }, 1300);
}

// ─── Load Profile ───
els.loadBtn.addEventListener('click', () => loadProfile());
els.steamidInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') loadProfile();
});

els.logoutBtn.addEventListener('click', () => {
  localStorage.removeItem('cs2_steamid');
  els.profileSection.hidden = true;
  els.statsSection.hidden = true;
  els.matchesSection.hidden = true;
  els.inventorySection.hidden = true;
  els.loginSection.hidden = false;
  els.steamidInput.value = '';
  els.loginError.hidden = true;
});

// Check saved ID
const savedId = localStorage.getItem('cs2_steamid');
if (savedId) {
  els.steamidInput.value = savedId;
  loadProfile();
}

async function loadProfile() {
  const steamid = els.steamidInput.value.trim();
  if (!steamid || !/^\d{17}$/.test(steamid)) {
    showError('Enter a valid Steam64 ID (17 digits)');
    return;
  }

  setLoading(true);
  els.loginError.hidden = true;

  try {
    // Fetch profile first
    const profile = await fetchJSON(`${API_BASE}/profile/${steamid}`);
    if (!profile || !profile.personaname) {
      showError('Profile not found. Check the Steam ID and make sure the profile is public.');
      setLoading(false);
      return;
    }

    localStorage.setItem('cs2_steamid', steamid);
    renderProfile(profile, steamid);

    els.loginSection.hidden = true;
    els.profileSection.hidden = false;

    // Load inventory, profile stats, and matches
    const [inventory, stats, matches] = await Promise.allSettled([
      fetchJSON(`${API_BASE}/inventory/${steamid}`),
      fetchJSON(`${API_BASE}/stats/${steamid}`),
      fetchJSON(`${API_BASE}/matches/${steamid}`)
    ]);

    if (inventory.status === 'fulfilled' && Array.isArray(inventory.value)) {
      renderInventory(inventory.value);
    } else {
      renderInventoryError(inventory.reason || 'Could not load inventory');
    }

    if (stats.status === 'fulfilled' && stats.value && !stats.value.error) {
      const matchData = (matches.status === 'fulfilled' && !matches.value.error) ? matches.value : [];
      renderStats(stats.value, matchData);
      renderMatches(matchData, steamid);
    } else {
      renderStatsError();
    }
  } catch (err) {
    showError(`Error: ${err.message}`);
  } finally {
    setLoading(false);
  }
}

// ─── Render Profile ───
function renderProfile(player, steamid) {
  els.profileAvatar.src = player.avatarfull || player.avatar;
  els.profileName.textContent = player.personaname;
  els.profileId.textContent = `Steam64: ${steamid}`;

  const isOnline = player.personastate > 0;
  els.profileStatus.className = `status-badge ${isOnline ? 'online' : 'offline'}`;
}

// ─── Render Stats ───
function renderStats(profile, matches) {
  els.statsSection.hidden = false;

  const premierRating = profile.ranks?.premier || null;
  const totalGames = profile.total_matches || '—';
  const winrate = profile.winrate ? (profile.winrate * 100).toFixed(1) : '—';

  // Calculate recent stats from matches if available
  let totalKills = 0, totalDeaths = 0, totalDamage = 0, totalRounds = 0, totalHs = 0;
  let statsGamesCount = 0;

  for (const match of matches) {
    const pStats = match.stats?.find(s => s.steam64_id === profile.steam64_id);
    if (pStats) {
      totalKills += pStats.total_kills || 0;
      totalDeaths += pStats.total_deaths || 0;
      totalDamage += pStats.total_damage || 0;
      totalRounds += pStats.rounds_count || 1;
      totalHs += pStats.accuracy_head || 0;
      statsGamesCount++;
    }
  }

  const kd = totalDeaths > 0 ? (totalKills / totalDeaths).toFixed(2) : '—';
  const adr = totalRounds > 0 ? (totalDamage / Math.max(totalRounds, 1)).toFixed(1) : '—';
  const hs = statsGamesCount > 0 ? (totalHs / statsGamesCount).toFixed(1) : '—';

  animateValue('stat-rating-val', premierRating || '—');
  animateValue('stat-kd-val', kd);
  animateValue('stat-adr-val', adr);
  animateValue('stat-hs-val', hs !== '—' ? `${hs}%` : '—');
  animateValue('stat-winrate-val', winrate !== '—' ? `${winrate}%` : '—');
  animateValue('stat-matches-val', totalGames);
}

function renderStatsError() {
  els.statsSection.hidden = false;
  ['stat-rating-val', 'stat-kd-val', 'stat-adr-val', 'stat-hs-val', 'stat-winrate-val', 'stat-matches-val']
    .forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.textContent = '—';
    });
}

function animateValue(elId, value) {
  const el = document.getElementById(elId);
  if (!el) return;
  el.style.animation = 'none';
  el.offsetHeight; // trigger reflow
  el.style.animation = 'countUp 0.6s ease forwards';
  el.textContent = value;
}

// ─── Render Matches ───
function renderMatches(games, steamid) {
  if (!Array.isArray(games) || games.length === 0) return;

  els.matchesSection.hidden = false;
  els.matchesList.innerHTML = '';

  const recent = games.slice(0, 15);

  for (const game of recent) {
    const mapName = game.map_name || game.mapName || 'Unknown';
    const pStats = game.stats?.find(s => s.steam64_id === steamid) || {};
    
    let ownScore = '?';
    let enemyScore = '?';
    
    if (game.team_scores && pStats.initial_team_number !== undefined) {
      const ownTeam = game.team_scores.find(t => t.team_number === pStats.initial_team_number);
      const enemyTeam = game.team_scores.find(t => t.team_number !== pStats.initial_team_number);
      ownScore = ownTeam ? ownTeam.score : '?';
      enemyScore = enemyTeam ? enemyTeam.score : '?';
    }

    const result = ownScore > enemyScore ? 'win' : ownScore < enemyScore ? 'loss' : 'draw';
    const kills = pStats.total_kills ?? '?';
    const deaths = pStats.total_deaths ?? '?';
    const assists = pStats.total_assists ?? '?';
    const rating = pStats.leetify_rating?.toFixed(2) || '—';
    const date = game.finished_at || game.gameFinishedAt || '';
    const dateStr = date ? new Date(date).toLocaleDateString() : '';

    const row = document.createElement('div');
    row.className = 'match-row';
    row.innerHTML = `
      <span class="match-map">${cleanMapName(mapName)}</span>
      <span class="match-score ${result}">${ownScore} : ${enemyScore}</span>
      <span class="match-kda">${kills}/${deaths}/${assists}</span>
      <span class="match-rating">${rating}</span>
      <span class="match-date">${dateStr}</span>
    `;
    els.matchesList.appendChild(row);
  }
}

function cleanMapName(name) {
  return name.replace(/^de_/, '').replace(/_/g, ' ');
}

// ─── Render Inventory ───
function renderInventory(items) {
  // Filter out non-skin items (cases, stickers, agents, graffiti, etc.)
  allItems = items.filter((item) => {
    const type = item.type.toLowerCase();
    return (
      type.includes('pistol') ||
      type.includes('rifle') ||
      type.includes('smg') ||
      type.includes('shotgun') ||
      type.includes('sniper') ||
      type.includes('machinegun') ||
      type.includes('knife') ||
      type.includes('gloves') ||
      type.includes('bayonet')
    );
  });

  // Sort by rarity (rarest first)
  const rarityOrder = {
    'Contraband': 0, 'Covert': 1, 'Classified': 2,
    'Restricted': 3, 'Mil-Spec Grade': 4, 'Industrial Grade': 5,
    'Consumer Grade': 6, 'Common': 7
  };
  allItems.sort((a, b) => (rarityOrder[a.rarity] ?? 99) - (rarityOrder[b.rarity] ?? 99));

  els.inventorySection.hidden = false;
  els.inventoryCount.textContent = `${allItems.length} skins`;
  renderFilteredItems();
}

function renderInventoryError(err) {
  els.inventorySection.hidden = false;
  els.inventoryGrid.innerHTML = `
    <div style="grid-column:1/-1; text-align:center; padding:40px; color:var(--text-dim);">
      <p>⚠️ Could not load inventory</p>
      <p style="font-size:0.8rem; margin-top:8px;">${err || 'Make sure inventory is set to Public'}</p>
    </div>
  `;
}

// ─── Inventory Filters ───
$$('.filter-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    $$('.filter-btn').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    currentFilter = btn.dataset.filter;
    renderFilteredItems();
  });
});

function renderFilteredItems() {
  const filtered = currentFilter === 'all'
    ? allItems
    : allItems.filter((item) => {
        const type = item.type.toLowerCase();
        const weapon = (item.weapon || '').toLowerCase();
        const filterLower = currentFilter.toLowerCase();
        // Special case for knife — check type or weapon
        if (filterLower === 'knife') {
          return type.includes('knife') || type.includes('bayonet') || weapon.includes('knife') || weapon.includes('bayonet');
        }
        return type.includes(filterLower) || weapon.includes(filterLower);
      });

  els.inventoryGrid.innerHTML = '';

  if (filtered.length === 0) {
    els.inventoryGrid.innerHTML = `
      <div style="grid-column:1/-1; text-align:center; padding:40px; color:var(--text-dim);">
        No items found in this category
      </div>
    `;
    return;
  }

  filtered.forEach((item, i) => {
    const card = document.createElement('div');
    card.className = 'skin-card';
    card.style.animationDelay = `${Math.min(i * 0.04, 1)}s`;
    card.innerHTML = `
      <div class="rarity-strip" style="background:${item.rarityColor}"></div>
      <img class="skin-card-img" src="${item.icon}" alt="${item.name}" loading="lazy" />
      <div class="skin-card-info">
        <div class="skin-card-name" style="color:${item.nameColor}">${item.name}</div>
        <div class="skin-card-type">${item.rarity}</div>
      </div>
    `;
    card.addEventListener('click', () => openSkinModal(item));
    els.inventoryGrid.appendChild(card);
  });
}

// ─── Skin Modal ───
function openSkinModal(item) {
  els.modalSkinImg.src = item.iconLarge || item.icon;
  els.modalSkinName.textContent = item.name;
  els.modalSkinName.style.color = item.nameColor;
  els.modalSkinDetails.innerHTML = `
    <span style="border-left:3px solid ${item.rarityColor}; padding-left:8px">${item.rarity}</span>
    <span>${item.type}</span>
    ${item.weapon ? `<span>${item.weapon}</span>` : ''}
    ${item.tradable ? '<span>Tradable ✓</span>' : '<span>Not Tradable</span>'}
    ${item.marketable ? '<span>Marketable ✓</span>' : ''}
  `;
  els.skinModal.hidden = false;
}

els.modalClose.addEventListener('click', () => { els.skinModal.hidden = true; });
els.skinModal.addEventListener('click', (e) => {
  if (e.target === els.skinModal) els.skinModal.hidden = true;
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !els.skinModal.hidden) els.skinModal.hidden = true;
});

// ─── Helpers ───
async function fetchJSON(url) {
  const res = await fetch(url);
  if (!res.ok) {
    const errData = await res.json().catch(() => ({}));
    throw new Error(errData.error || `HTTP ${res.status}`);
  }
  return res.json();
}

function setLoading(loading) {
  els.loadBtn.disabled = loading;
  els.btnText.hidden = loading;
  els.btnLoader.hidden = !loading;
}

function showError(msg) {
  els.loginError.textContent = msg;
  els.loginError.hidden = false;
}
