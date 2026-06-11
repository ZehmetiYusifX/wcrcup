const API = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1'
  ? 'http://localhost:8080/api'
  : 'https://atb.hopandgo.az/api';

// ── AUTH STATE ──
let auth = JSON.parse(localStorage.getItem('atbcup_auth') || 'null');
let matchCache = {};
let predictionsCache = null;
let betsCache = null;

function saveAuth(data) {
  auth = data;
  if (data) localStorage.setItem('atbcup_auth', JSON.stringify(data));
  else localStorage.removeItem('atbcup_auth');
  updateNavAuth();
}

// ── API ──
async function apiFetch(path, options = {}) {
  const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
  if (auth?.token) headers['Authorization'] = `Bearer ${auth.token}`;
  const res = await fetch(API + path, { ...options, headers });
  if (!res.ok) {
    let msg = `HTTP ${res.status}`;
    try { const j = await res.json(); msg = j.message || j.error || msg; } catch {}
    throw new Error(msg);
  }
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

// ── TOAST ──
function toast(msg, type = 'info', duration = 3500) {
  const container = document.getElementById('toast');
  const el = document.createElement('div');
  el.className = `toast-item ${type}`;
  el.textContent = msg;
  container.appendChild(el);
  setTimeout(() => { el.style.opacity = '0'; el.style.transition = 'opacity 0.3s'; setTimeout(() => el.remove(), 300); }, duration);
}

// ── FLAG ──
function isUrl(str) {
  return str && (str.startsWith('http') || str.startsWith('/'));
}

function getFlagHtml(team, size = 32) {
  if (!team) return '<span class="team-flag-emoji">🏳️</span>';
  const f = team.flag;
  if (isUrl(f)) {
    return `<img class="team-flag-img" src="${f}" alt="${team.fifaCode || ''}" width="${size}" height="${size}" style="border-radius:3px;object-fit:cover;">`;
  }
  // fallback: emoji from iso2
  const iso = team.iso2 || team.fifaCode || f || '';
  if (iso.length === 2) {
    const emoji = String.fromCodePoint(...[...iso.toUpperCase()].map(c => 0x1F1E6 + c.charCodeAt(0) - 65));
    return `<span class="team-flag-emoji">${emoji}</span>`;
  }
  return '<span class="team-flag-emoji">🏳️</span>';
}

// used in group standings where only flag string available
function getFlagHtmlRaw(flag, iso2, size = 22) {
  if (isUrl(flag)) {
    return `<img class="team-flag-img" src="${flag}" alt="" width="${size}" height="${size}" style="border-radius:2px;object-fit:cover;">`;
  }
  const iso = iso2 || flag || '';
  if (iso.length === 2) {
    return String.fromCodePoint(...[...iso.toUpperCase()].map(c => 0x1F1E6 + c.charCodeAt(0) - 65));
  }
  return '🏳️';
}

// ── OUTCOME LABELS ──
function outcomeLabel(outcome) {
  if (outcome === 'HOME_WIN') return '1';
  if (outcome === 'AWAY_WIN') return '2';
  if (outcome === 'DRAW') return 'X';
  return outcome;
}

function outcomeClass(outcome) {
  if (outcome === 'HOME_WIN') return 'outcome-home';
  if (outcome === 'AWAY_WIN') return 'outcome-away';
  return 'outcome-draw';
}

// ── FORMAT DATE ──
const USER_TZ = Intl.DateTimeFormat().resolvedOptions().timeZone;

function fmtDate(dateStr) {
  if (!dateStr) return '';
  try {
    const d = new Date(dateStr);
    if (isNaN(d)) return dateStr;
    return d.toLocaleDateString(undefined, { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: USER_TZ });
  } catch { return dateStr; }
}

function fmtDateTime(dateStr) {
  if (!dateStr) return '';
  try {
    const d = new Date(dateStr);
    if (isNaN(d)) return dateStr;
    return d.toLocaleString(undefined, { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: USER_TZ });
  } catch { return dateStr; }
}

function fmtMatchDate(dateStr) {
  if (!dateStr) return dateStr;
  try {
    const d = new Date(dateStr);
    if (isNaN(d)) return dateStr;
    return d.toLocaleString(undefined, {
      month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit',
      timeZone: USER_TZ
    });
  } catch { return dateStr; }
}

function todayStr() {
  return new Date().toISOString().split('T')[0];
}

// ── AVATAR ──
function avatarHtml(profilePictureUrl, nickname, size = 32) {
  if (profilePictureUrl) {
    return `<img class="avatar" src="${profilePictureUrl}" alt="${nickname}" width="${size}" height="${size}" style="width:${size}px;height:${size}px;">`;
  }
  const initials = (nickname || '?').slice(0, 2).toUpperCase();
  const hue = [...(nickname || 'A')].reduce((a, c) => a + c.charCodeAt(0), 0) % 360;
  return `<div class="avatar avatar-initials" style="width:${size}px;height:${size}px;font-size:${Math.round(size*0.38)}px;background:hsl(${hue},55%,38%)">${initials}</div>`;
}

// ── NAV ──
function updateNavAuth() {
  const authArea = document.getElementById('nav-auth');
  if (auth) {
    const ava = avatarHtml(auth.profilePictureUrl, auth.nickname, 34);
    authArea.innerHTML = `
      <div class="nav-user">
        <div class="nav-points">⚽ ${auth.points ?? 0}</div>
        <div class="nav-coins">💰 ${auth.rtmCoins ?? 0} RTMCoin</div>
        <button class="nav-avatar-btn" onclick="showOwnProfile()">${ava}<span class="nav-nickname">${auth.nickname}</span></button>
        <button class="btn btn-ghost btn-sm" onclick="logout()">Çıxış</button>
      </div>`;
  } else {
    authArea.innerHTML = `
      <button class="btn btn-ghost btn-sm" onclick="showAuthModal('login')">Giriş</button>
      <button class="btn btn-primary btn-sm" onclick="showAuthModal('register')">Qeydiyyat</button>`;
  }
}

function setActiveNav(page) {
  document.querySelectorAll('.nav-links button, .mobile-nav button, .bottom-nav-btn').forEach(b => {
    b.classList.toggle('active', b.dataset.page === page);
  });
}

function navigate(page) {
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  const target = document.getElementById('page-' + page);
  if (target) target.classList.add('active');
  setActiveNav(page);
  closeMobileMenu();

  if (page === 'home') loadHome();
  else if (page === 'matches') loadMatches();
  else if (page === 'groups') loadGroups();
  else if (page === 'leaderboard') loadLeaderboard();
  else if (page === 'activity') loadActivity();
}

// ── MOBILE MENU ──
function toggleMobileMenu() {
  document.getElementById('mobile-nav').classList.toggle('open');
}
function closeMobileMenu() {
  document.getElementById('mobile-nav').classList.remove('open');
}

// ── HOME ──
async function loadHome() {
  const container = document.getElementById('home-content');
  container.innerHTML = '<div class="loading"><div class="spinner"></div> Yüklənir...</div>';

  try {
    const [todayGames, allGames] = await Promise.all([
      apiFetch('/matches/today').catch(() => []),
      apiFetch('/matches').catch(() => [])
    ]);

    const live = todayGames.filter(g => g.finished === 'false' && g.timeElapsed);
    const finished = allGames.filter(g => g.finished === 'true');

    container.innerHTML = `
      <div class="stats-row">
        <div class="stat-card"><div class="stat-value">${allGames.length}</div><div class="stat-label">Ümumi Oyun</div></div>
        <div class="stat-card"><div class="stat-value">${live.length}</div><div class="stat-label">Canlı <span class="live-dot"></span></div></div>
        <div class="stat-card"><div class="stat-value">${finished.length}</div><div class="stat-label">Tamamlandı</div></div>
        <div class="stat-card"><div class="stat-value">${todayGames.length}</div><div class="stat-label">Bu gün</div></div>
      </div>

      ${live.length ? `
      <div class="section-header">
        <div class="section-title"><span class="live-dot"></span> Canlı Oyunlar</div>
      </div>
      <div class="matches-grid" style="margin-bottom:36px">
        ${live.map(g => renderMatchCard(g)).join('')}
      </div>` : ''}

      <div class="section-header">
        <div class="section-title">📅 Bu günün oyunları</div>
        <button class="btn btn-ghost btn-sm" onclick="navigate('matches')">Hamısı →</button>
      </div>
      <div class="matches-grid">
        ${todayGames.length
          ? todayGames.map(g => renderMatchCard(g)).join('')
          : '<div class="empty"><div class="empty-icon">📭</div>Bu gün oyun yoxdur</div>'}
      </div>`;
  } catch (e) {
    container.innerHTML = `<div class="empty"><div class="empty-icon">⚠️</div>${e.message}</div>`;
  }
}

// ── MATCHES ──
let matchesTab = 'today';
let matchesDate = todayStr();

async function loadMatches() {
  const container = document.getElementById('matches-list');
  container.innerHTML = '<div class="loading"><div class="spinner"></div> Yüklənir...</div>';

  try {
    let games = [];
    if (matchesTab === 'today') games = await apiFetch('/matches/today');
    else if (matchesTab === 'tomorrow') games = await apiFetch('/matches/tomorrow');
    else if (matchesTab === 'date') games = await apiFetch('/matches/date?date=' + matchesDate);
    else games = await apiFetch('/matches');

    container.innerHTML = games.length
      ? `<div class="matches-grid">${games.map(g => renderMatchCard(g)).join('')}</div>`
      : '<div class="empty"><div class="empty-icon">📭</div>Bu tarixdə oyun tapılmadı</div>';
  } catch (e) {
    container.innerHTML = `<div class="empty"><div class="empty-icon">⚠️</div>${e.message}</div>`;
  }
}

function setMatchesTab(tab) {
  matchesTab = tab;
  document.querySelectorAll('#matches-tabs .tab-btn').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
  document.getElementById('date-row').style.display = tab === 'date' ? 'flex' : 'none';
  loadMatches();
}

// ── 5 DƏQİQƏ QAYDA ──
function isLocked(game) {
  const dateStr = game?.utcDate || game?.localDate;
  if (!dateStr) return false;
  try {
    const matchTime = new Date(dateStr);
    const diff = matchTime - Date.now();
    return diff > 0 && diff <= 5 * 60 * 1000;
  } catch { return false; }
}

// ── MATCH CARD ──
function renderMatchCard(g) {
  const homeFlag = getFlagHtml(g.homeTeam, 36);
  const awayFlag = getFlagHtml(g.awayTeam, 36);
  const homeName = g.homeTeam?.nameEn || g.homeTeamLabel || 'TBD';
  const awayName = g.awayTeam?.nameEn || g.awayTeamLabel || 'TBD';
  const homeCode = g.homeTeam?.fifaCode || '';
  const awayCode = g.awayTeam?.fifaCode || '';

  const isFinished = g.finished === 'true';
  const isLive = !isFinished && g.timeElapsed && g.timeElapsed !== '0';
  const locked = !isFinished && !isLive && isLocked(g);
  const hasScore = g.homeScore !== null && g.homeScore !== undefined && g.homeScore !== '';

  const statusBadge = isFinished
    ? '<span class="match-badge badge-finished">✓ Bitdi</span>'
    : isLive
      ? `<span class="match-badge badge-live">⚡ ${g.timeElapsed}'</span>`
      : locked
        ? '<span class="match-badge badge-locked">🔒 Kilidli</span>'
        : '<span class="match-badge badge-upcoming">Gözlənilir</span>';

  const groupBadge = g.group ? `<span class="match-badge badge-group">${g.group}</span>` : '';
  const typeBadge = g.type && g.type !== 'GROUP_STAGE' ? `<span class="match-badge badge-type">${g.type}</span>` : '';

  const scoreHtml = hasScore
    ? `<div class="score">${g.homeScore} : ${g.awayScore}</div>`
    : `<div class="score-vs">VS</div>`;

  const scorers = (g.homeScorers || g.awayScorers)
    ? `<div class="match-scorers">⚽ ${[g.homeScorers, g.awayScorers].filter(Boolean).join(' | ')}</div>`
    : '';

  const canAct = !isFinished && !locked && auth;
  const lockedMsg = locked && auth ? '<span style="font-size:12px;color:var(--text3)">🔒 Oyuna 5 dəqiqədən az qalıb — mərc/proqnoz bağlıdır</span>' : '';
  const actionsHtml = canAct ? `
    <div class="match-actions">
      <button class="btn btn-sm btn-secondary" onclick="showPredictModal('${g.id}','${homeName}','${awayName}')">🎯 Proqnoz</button>
      <button class="btn btn-sm btn-gold" onclick="showBetModal('${g.id}','${homeName}','${awayName}')">🪙 Mərc</button>
    </div>` : lockedMsg;

  const cardClass = isFinished ? 'match-card finished' : isLive ? 'match-card live' : locked ? 'match-card locked' : 'match-card';
  const gameJson = JSON.stringify(g).replace(/'/g, '&#39;').replace(/"/g, '&quot;');

  return `
    <div class="${cardClass} match-card-clickable" onclick="handleMatchCardClick(event, '${g.id}', '${homeName}', '${awayName}')">
      <div class="match-meta">
        ${statusBadge}${groupBadge}${typeBadge}
        ${(g.utcDate || g.localDate) ? `<span class="match-date-time">${fmtMatchDate(g.utcDate || g.localDate)}</span>` : ''}
        <span class="match-detail-hint">↗ Detallara bax</span>
      </div>
      <div class="match-teams">
        <div class="team">
          ${homeFlag}
          <div><div class="team-name">${homeName}</div><div class="team-code">${homeCode}</div></div>
        </div>
        <div class="score-block">${scoreHtml}</div>
        <div class="team away">
          ${awayFlag}
          <div><div class="team-name">${awayName}</div><div class="team-code">${awayCode}</div></div>
        </div>
      </div>
      ${scorers}
      ${actionsHtml}
    </div>`;
}

// ── GROUPS ──
async function loadGroups() {
  const container = document.getElementById('groups-container');
  container.innerHTML = '<div class="loading"><div class="spinner"></div> Yüklənir...</div>';

  try {
    const groups = await apiFetch('/matches/groups');
    if (!groups.length) { container.innerHTML = '<div class="empty"><div class="empty-icon">📋</div>Qrup məlumatı yoxdur</div>'; return; }

    container.innerHTML = `<div class="groups-grid">${groups.map(renderGroupCard).join('')}</div>`;
  } catch (e) {
    container.innerHTML = `<div class="empty"><div class="empty-icon">⚠️</div>${e.message}</div>`;
  }
}

function renderGroupCard(group) {
  const rows = (group.standings || []).map((row, i) => {
    const flag = getFlagHtmlRaw(row.flag, row.iso2 || row.fifaCode, 22);
    const promoted = i < 2 ? 'promoted' : '';
    return `<tr class="${promoted}">
      <td><span class="rank-cell">${i + 1}</span></td>
      <td><div class="team-cell"><span>${flag}</span><span>${row.nameEn || row.nameFa || row.teamId}</span></div></td>
      <td>${row.mp ?? 0}</td>
      <td>${row.w ?? 0}</td>
      <td>${row.d ?? 0}</td>
      <td>${row.l ?? 0}</td>
      <td>${row.gf ?? 0}:${row.ga ?? 0}</td>
      <td>${row.gd >= 0 ? '+' : ''}${row.gd ?? 0}</td>
      <td class="pts-cell">${row.pts ?? 0}</td>
    </tr>`;
  }).join('');

  return `<div class="group-card">
    <div class="group-header">Qrup ${group.name}</div>
    <table class="standings-table">
      <thead><tr>
        <th>#</th><th style="text-align:left">Komanda</th>
        <th>O</th><th>Q</th><th>B</th><th>M</th>
        <th>QF</th><th>FQ</th><th>X</th>
      </tr></thead>
      <tbody>${rows}</tbody>
    </table>
  </div>`;
}

// ── LEADERBOARD ──
let lbTab = 'points';

async function loadLeaderboard() {
  const container = document.getElementById('lb-container');
  container.innerHTML = '<div class="loading"><div class="spinner"></div> Yüklənir...</div>';

  try {
    const path = lbTab === 'coins' ? '/leaderboard/coins' : '/leaderboard';
    const entries = await apiFetch(path);

    if (!entries.length) { container.innerHTML = '<div class="empty"><div class="empty-icon">🏆</div>Lider cədvəli boşdur</div>'; return; }

    const rows = entries.map(e => {
      const rankClass = e.rank === 1 ? 'lb-row top1' : e.rank === 2 ? 'lb-row top2' : e.rank === 3 ? 'lb-row top3' : 'lb-row';
      const rankNum = e.rank === 1 ? '🥇' : e.rank === 2 ? '🥈' : e.rank === 3 ? '🥉' : e.rank;
      const rankC = e.rank <= 3 ? `r${e.rank}` : '';
      const ava = avatarHtml(e.profilePictureUrl || null, e.nickname, 32);
      return `<div class="${rankClass}">
        <div class="lb-rank ${rankC}">${rankNum}</div>
        <button class="lb-player-btn" onclick="showUserProfile('${e.nickname}')">${ava}<span class="lb-nickname">${e.nickname}</span></button>
        <div class="lb-points">⚽ ${e.points ?? 0}</div>
        <div class="lb-coins">💰 ${e.rtmCoins ?? 0}</div>
      </div>`;
    }).join('');

    container.innerHTML = `
      <div class="leaderboard-table">
        <div class="lb-header">
          <div>Sıra</div><div>Oyunçu</div>
          <div style="text-align:right">Xal</div>
          <div style="text-align:right">RTMCoin</div>
        </div>
        ${rows}
      </div>`;
  } catch (e) {
    container.innerHTML = `<div class="empty"><div class="empty-icon">⚠️</div>${e.message}</div>`;
  }
}

function setLbTab(tab) {
  lbTab = tab;
  document.querySelectorAll('#lb-tabs .tab-btn').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
  loadLeaderboard();
}

// ── MY ACTIVITY ──
let activityTab = 'predictions';

async function loadActivity() {
  if (!auth) {
    document.getElementById('activity-container').innerHTML =
      '<div class="empty"><div class="empty-icon">🔒</div>Aktivliyinizi görmək üçün daxil olun<br><br><button class="btn btn-primary" onclick="showAuthModal(\'login\')">Daxil ol</button></div>';
    return;
  }

  const container = document.getElementById('activity-container');
  container.innerHTML = '<div class="loading"><div class="spinner"></div> Yüklənir...</div>';

  try {
    if (activityTab === 'predictions') {
      const preds = await apiFetch('/predictions/my');
      predictionsCache = preds;
      renderPredictions(preds, container);
    } else {
      const bets = await apiFetch('/bets/my');
      betsCache = bets;
      renderBets(bets, container);
    }
  } catch (e) {
    container.innerHTML = `<div class="empty"><div class="empty-icon">⚠️</div>${e.message}</div>`;
  }
}

function renderPredictions(preds, container) {
  if (!preds.length) {
    container.innerHTML = '<div class="empty"><div class="empty-icon">🎯</div>Hələ proqnoz verməmisiniz</div>';
    return;
  }
  const html = preds.map(p => {
    const statusClass = p.settled ? (p.correct ? 'correct' : 'incorrect') : 'pending-badge';
    const statusLabel = p.settled ? (p.correct ? '✓ Düzgün' : '✗ Yanlış') : '⏳ Gözlənilir';
    return `<div class="prediction-card">
      <div class="prediction-outcome ${outcomeClass(p.predictedOutcome)}">${outcomeLabel(p.predictedOutcome)}</div>
      <div class="card-game-info">
        <div class="card-game-teams">Oyun #${p.gameId}</div>
        <div class="card-game-meta">${fmtDateTime(p.createdAt)}</div>
      </div>
      <div class="prediction-outcome ${statusClass}">${statusLabel}</div>
    </div>`;
  }).join('');
  container.innerHTML = `<div class="activity-grid">${html}</div>`;
}

function renderBets(bets, container) {
  if (!bets.length) {
    container.innerHTML = '<div class="empty"><div class="empty-icon">💰</div>Hələ mərc etməmisiniz</div>';
    return;
  }
  const html = bets.map(b => {
    const netHtml = b.netChange !== null && b.netChange !== undefined
      ? `<div class="bet-net ${b.netChange >= 0 ? 'net-pos' : 'net-neg'}">${b.netChange >= 0 ? '+' : ''}${b.netChange} RTMCoin</div>`
      : '';
    const statusCls = b.status === 'SETTLED' ? 'correct' : 'pending-badge';
    return `<div class="bet-card">
      <div class="prediction-outcome ${outcomeClass(b.betOutcome)}">${outcomeLabel(b.betOutcome)}</div>
      <div class="card-game-info">
        <div class="card-game-teams">Oyun #${b.gameId}</div>
        <div class="card-game-meta">${fmtDateTime(b.createdAt)}</div>
      </div>
      <div class="bet-amount">${b.amount} RTMCoin mərc</div>
      ${netHtml}
      <div class="prediction-outcome ${statusCls}">${b.status}</div>
    </div>`;
  }).join('');
  container.innerHTML = `<div class="activity-grid">${html}</div>`;
}

function setActivityTab(tab) {
  activityTab = tab;
  document.querySelectorAll('#activity-tabs .tab-btn').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
  loadActivity();
}

// ── PREDICT MODAL ──
let predictState = { gameId: null, outcome: null };

async function showPredictModal(gameId, homeName, awayName) {
  if (!auth) { showAuthModal('login'); return; }
  predictState = { gameId, outcome: null, isUpdate: false };

  document.getElementById('predict-modal-sub').textContent = `${homeName} vs ${awayName}`;
  document.querySelectorAll('#predict-options .outcome-btn').forEach(b => b.classList.remove('selected'));
  document.getElementById('predict-options').querySelector('[data-outcome="HOME_WIN"] .outcome-team').textContent = homeName;
  document.getElementById('predict-options').querySelector('[data-outcome="AWAY_WIN"] .outcome-team').textContent = awayName;
  document.getElementById('predict-error').textContent = '';
  document.getElementById('predict-submit-btn').textContent = 'Proqnozu Göndər';
  openModal('predict-modal');

  try {
    const data = await apiFetch(`/matches/${gameId}/activity`);
    const myPred = (data.predictions || []).find(p => p.nickname === auth.nickname);
    if (myPred) {
      predictState.isUpdate = true;
      selectPredictOutcome(myPred.outcome);
      document.getElementById('predict-submit-btn').textContent = 'Yenilə';
    }
  } catch {}
}

function selectPredictOutcome(outcome) {
  predictState.outcome = outcome;
  document.querySelectorAll('#predict-options .outcome-btn').forEach(b => {
    b.classList.toggle('selected', b.dataset.outcome === outcome);
  });
}

async function submitPredict() {
  if (!predictState.outcome) { document.getElementById('predict-error').textContent = 'Nəticə seçin'; return; }
  const btn = document.getElementById('predict-submit-btn');
  const isUpdate = predictState.isUpdate;
  btn.disabled = true; btn.textContent = 'Göndərilir...';
  try {
    await apiFetch('/predictions', { method: 'POST', body: JSON.stringify({ gameId: predictState.gameId, outcome: predictState.outcome }) });
    toast(isUpdate ? 'Proqnoz yeniləndi!' : 'Proqnoz verildi!', 'success');
    closeModal('predict-modal');
  } catch (e) {
    document.getElementById('predict-error').textContent = e.message;
  } finally {
    btn.disabled = false; btn.textContent = isUpdate ? 'Yenilə' : 'Proqnozu Göndər';
  }
}

// ── BET MODAL ──
let betState = { gameId: null, outcome: null, coefficients: { HOME_WIN: 2.0, DRAW: 2.0, AWAY_WIN: 2.0 } };

function showBetModal(gameId, homeName, awayName) {
  if (!auth) { showAuthModal('login'); return; }
  betState = { gameId, outcome: null, coefficients: { HOME_WIN: 2.0, DRAW: 2.0, AWAY_WIN: 2.0 }, isUpdate: false, existingAmount: 0 };

  document.getElementById('bet-modal-sub').textContent = `${homeName} vs ${awayName}`;
  document.querySelectorAll('#bet-options .outcome-btn').forEach(b => b.classList.remove('selected'));
  document.getElementById('bet-options').querySelector('[data-outcome="HOME_WIN"] .outcome-team').textContent = homeName;
  document.getElementById('bet-options').querySelector('[data-outcome="AWAY_WIN"] .outcome-team').textContent = awayName;
  document.getElementById('bet-amount-input').value = '';
  document.getElementById('bet-error').textContent = '';
  document.getElementById('bet-coins-display').textContent = `Balans: 💰 ${auth.rtmCoins ?? 0} RTMCoin`;
  document.getElementById('bet-potential-win').textContent = '';
  document.getElementById('bet-submit-btn').textContent = 'Mərc Et';
  document.getElementById('bet-summary-section').innerHTML =
    '<div class="loading" style="padding:10px 0"><div class="spinner"></div></div>';

  openModal('bet-modal');
  loadBetSummaryAndCoefficients(gameId);
}

async function loadBetSummaryAndCoefficients(gameId) {
  const el = document.getElementById('bet-summary-section');
  try {
    const data = await apiFetch(`/matches/${gameId}/activity`);
    const preds = data.predictions || [];
    const s = data.betSummary;
    const total = preds.length;

    // Əmsal proqnoz sayına görə (backend ilə eyni düstur)
    const countO = (o) => preds.filter(p => p.outcome === o).length;
    const calcCoeff = (o) => {
      const c = countO(o);
      if (total === 0 || c === 0) return 2.00;
      return Math.min(20, Math.max(1.1, total / c));
    };
    betState.coefficients = {
      HOME_WIN: calcCoeff('HOME_WIN'),
      DRAW:     calcCoeff('DRAW'),
      AWAY_WIN: calcCoeff('AWAY_WIN'),
    };
    updateBetOutcomeCoefficients();

    // Pre-fill user's existing bet if any
    const myBet = auth ? (data.bets || []).find(b => b.nickname === auth.nickname) : null;
    if (myBet) {
      betState.isUpdate = true;
      betState.existingAmount = myBet.amount;
      selectBetOutcome(myBet.outcome);
      document.getElementById('bet-amount-input').value = myBet.amount;
      document.getElementById('bet-submit-btn').textContent = 'Yenilə';
      updateBetPotentialWin();
    }

    const homeC = countO('HOME_WIN'), drawC = countO('DRAW'), awayC = countO('AWAY_WIN');
    const bar = total || 1;
    el.innerHTML = `
      <div style="margin-bottom:12px">
        <div style="font-size:11px;color:var(--text3);font-weight:700;text-transform:uppercase;margin-bottom:6px">
          Proqnoz statistikası · ${total} nəfər
        </div>
        <div class="as-bar" style="height:8px;margin-bottom:6px">
          <div class="as-seg home" style="width:${Math.round(homeC/bar*100)}%"></div>
          <div class="as-seg draw" style="width:${Math.round(drawC/bar*100)}%"></div>
          <div class="as-seg away" style="width:${Math.round(awayC/bar*100)}%"></div>
        </div>
        <div class="as-labels">
          <span style="color:var(--blue)">🏠 ${homeC}</span>
          <span style="color:var(--text2)">🤝 ${drawC}</span>
          <span style="color:var(--red)">✈️ ${awayC}</span>
        </div>
      </div>
      <div class="bet-summary-bar">
        <div class="bet-summary-item"><div class="bet-summary-label">🏠 Ev</div><div class="bet-summary-value" style="color:var(--blue)">${s?.totalHomeWinCoins ?? 0} RTM</div></div>
        <div class="bet-summary-item"><div class="bet-summary-label">🤝 Heç</div><div class="bet-summary-value" style="color:var(--text2)">${s?.totalDrawCoins ?? 0} RTM</div></div>
        <div class="bet-summary-item"><div class="bet-summary-label">✈️ Qonaq</div><div class="bet-summary-value" style="color:var(--red)">${s?.totalAwayWinCoins ?? 0} RTM</div></div>
      </div>`;
  } catch { el.innerHTML = ''; }
}

function updateBetOutcomeCoefficients() {
  const c = betState.coefficients;
  document.querySelectorAll('#bet-options .outcome-btn').forEach(btn => {
    const o = btn.dataset.outcome;
    let el = btn.querySelector('.outcome-coeff');
    if (!el) { el = document.createElement('div'); el.className = 'outcome-coeff'; btn.appendChild(el); }
    el.textContent = `×${(c[o] || 2).toFixed(2)}`;
  });
}

function updateBetPotentialWin() {
  const amount = parseInt(document.getElementById('bet-amount-input')?.value) || 0;
  const o = betState.outcome;
  const coeff = o ? (betState.coefficients[o] || 2.0) : null;
  const el = document.getElementById('bet-potential-win');
  if (el && amount > 0 && coeff) {
    const payout = Math.round(amount * coeff);
    el.innerHTML = `Potensial qazanc: <strong style="color:var(--green)">${payout} RTMCoin</strong> <span style="color:var(--text3)">(×${coeff.toFixed(2)})</span>`;
  } else if (el) {
    el.textContent = '';
  }
}

function selectBetOutcome(outcome) {
  betState.outcome = outcome;
  document.querySelectorAll('#bet-options .outcome-btn').forEach(b => {
    b.classList.toggle('selected', b.dataset.outcome === outcome);
  });
  updateBetPotentialWin();
}

async function submitBet() {
  if (!betState.outcome) { document.getElementById('bet-error').textContent = 'Nəticə seçin'; return; }
  const amount = parseInt(document.getElementById('bet-amount-input').value);
  if (!amount || amount < 1) { document.getElementById('bet-error').textContent = 'Mərc miqdarını daxil edin'; return; }

  const isUpdate = betState.isUpdate;
  const coinCost = isUpdate ? amount - betState.existingAmount : amount; // diff for update, full for new
  if (coinCost > (auth.rtmCoins ?? 0)) { document.getElementById('bet-error').textContent = 'Kifayət qədər RTMCoin yoxdur'; return; }

  const btn = document.getElementById('bet-submit-btn');
  btn.disabled = true; btn.textContent = 'Göndərilir...';
  try {
    await apiFetch('/bets', { method: 'POST', body: JSON.stringify({ gameId: betState.gameId, outcome: betState.outcome, amount }) });
    auth.rtmCoins = (auth.rtmCoins ?? 0) - coinCost;
    saveAuth(auth);
    toast(isUpdate ? `Mərc yeniləndi! (${amount} RTMCoin)` : `${amount} RTMCoin mərc edildi!`, 'success');
    closeModal('bet-modal');
  } catch (e) {
    document.getElementById('bet-error').textContent = e.message;
  } finally {
    btn.disabled = false; btn.textContent = isUpdate ? 'Yenilə' : 'Mərc Et';
  }
}

// ── AUTH MODAL ──
let authTab = 'login';

function showAuthModal(tab = 'login') {
  authTab = tab;
  document.getElementById('auth-login-form').style.display = tab === 'login' ? '' : 'none';
  document.getElementById('auth-register-form').style.display = tab === 'register' ? '' : 'none';
  document.querySelectorAll('.auth-tab').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
  document.getElementById('login-error').textContent = '';
  document.getElementById('register-error').textContent = '';
  openModal('auth-modal');
}

function switchAuthTab(tab) {
  authTab = tab;
  document.getElementById('auth-login-form').style.display = tab === 'login' ? '' : 'none';
  document.getElementById('auth-register-form').style.display = tab === 'register' ? '' : 'none';
  document.querySelectorAll('.auth-tab').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
}

async function submitLogin() {
  const nickname = document.getElementById('login-nickname').value.trim();
  const password = document.getElementById('login-password').value;
  if (!nickname || !password) { document.getElementById('login-error').textContent = 'Bütün sahələri doldurun'; return; }

  const btn = document.getElementById('login-btn');
  btn.disabled = true; btn.textContent = 'Daxil olunur...';
  try {
    const data = await apiFetch('/auth/login', { method: 'POST', body: JSON.stringify({ nickname, password }) });
    saveAuth(data);
    closeModal('auth-modal');
    toast(`Xoş gəldiniz, ${data.nickname}!`, 'success');
    navigate('home');
  } catch (e) {
    document.getElementById('login-error').textContent = e.message;
  } finally {
    btn.disabled = false; btn.textContent = 'Daxil ol';
  }
}

async function submitRegister() {
  const nickname = document.getElementById('reg-nickname').value.trim();
  const password = document.getElementById('reg-password').value;
  if (!nickname || !password) { document.getElementById('register-error').textContent = 'Bütün sahələri doldurun'; return; }

  const btn = document.getElementById('register-btn');
  btn.disabled = true; btn.textContent = 'Qeydiyyat...';
  try {
    const data = await apiFetch('/auth/register', { method: 'POST', body: JSON.stringify({ nickname, password }) });
    saveAuth(data);
    closeModal('auth-modal');
    toast(`Uğurla qeydiyyatdan keçdiniz, ${data.nickname}!`, 'success');
    navigate('home');
  } catch (e) {
    document.getElementById('register-error').textContent = e.message;
  } finally {
    btn.disabled = false; btn.textContent = 'Qeydiyyat';
  }
}

function logout() {
  saveAuth(null);
  toast('Çıxış edildi', 'info');
  navigate('home');
}

// ── MODAL HELPERS ──
function openModal(id) {
  document.getElementById(id).classList.add('open');
}
function closeModal(id) {
  document.getElementById(id).classList.remove('open');
}

// Close on overlay click
document.addEventListener('click', e => {
  if (e.target.classList.contains('modal-overlay')) {
    e.target.classList.remove('open');
  }
});

// ── MATCH DETAIL MODAL ──
let matchModalData = null;
let matchModalTab = 'predictions';

function handleMatchCardClick(event, gameId, homeName, awayName) {
  // düymələrə click edildikdə modal açılmasın
  if (event.target.closest('button') || event.target.closest('.match-actions')) return;
  showMatchDetail(gameId, homeName, awayName);
}

async function showMatchDetail(gameId, homeName, awayName) {
  openModal('match-modal');
  matchModalTab = 'predictions';
  document.querySelectorAll('#match-modal-tabs .tab-btn').forEach(b =>
    b.classList.toggle('active', b.dataset.tab === 'predictions'));

  document.getElementById('match-modal-header').innerHTML = `
    <div class="match-modal-title">${homeName} <span style="color:var(--text3)">vs</span> ${awayName}</div>
    <div class="match-modal-id" style="font-size:12px;color:var(--text3);margin-top:4px">Oyun #${gameId}</div>`;

  document.getElementById('match-modal-body').innerHTML =
    '<div class="loading"><div class="spinner"></div> Yüklənir...</div>';

  try {
    const data = await apiFetch(`/matches/${gameId}/activity`);
    matchModalData = data;
    renderMatchModalTab();
  } catch (e) {
    document.getElementById('match-modal-body').innerHTML =
      `<div class="empty"><div class="empty-icon">⚠️</div>${e.message}</div>`;
  }
}

function setMatchModalTab(tab) {
  matchModalTab = tab;
  document.querySelectorAll('#match-modal-tabs .tab-btn').forEach(b =>
    b.classList.toggle('active', b.dataset.tab === tab));
  renderMatchModalTab();
}

function renderMatchModalTab() {
  const body = document.getElementById('match-modal-body');
  if (!matchModalData) return;

  if (matchModalTab === 'predictions') {
    body.innerHTML = renderMatchPredictions(matchModalData);
  } else {
    body.innerHTML = renderMatchBets(matchModalData);
  }
}

function renderMatchPredictions(data) {
  const preds = data.predictions || [];
  const s = data.betSummary;

  // Outcome breakdown
  const total = preds.length || 1;
  const homeCount = preds.filter(p => p.outcome === 'HOME_WIN').length;
  const drawCount = preds.filter(p => p.outcome === 'DRAW').length;
  const awayCount = preds.filter(p => p.outcome === 'AWAY_WIN').length;
  const correctCount = preds.filter(p => p.settled && p.correct).length;
  const settledCount = preds.filter(p => p.settled).length;

  const summaryHtml = `
    <div class="activity-summary">
      <div class="as-bar">
        <div class="as-seg home" style="width:${Math.round(homeCount/total*100)}%" title="Ev qazanır">
          ${homeCount > 0 ? homeCount : ''}
        </div>
        <div class="as-seg draw" style="width:${Math.round(drawCount/total*100)}%" title="Heç-heçə">
          ${drawCount > 0 ? drawCount : ''}
        </div>
        <div class="as-seg away" style="width:${Math.round(awayCount/total*100)}%" title="Qonaq qazanır">
          ${awayCount > 0 ? awayCount : ''}
        </div>
      </div>
      <div class="as-labels">
        <span style="color:var(--blue)">🏠 ${homeCount} (${Math.round(homeCount/total*100)}%)</span>
        <span style="color:var(--text2)">🤝 ${drawCount} (${Math.round(drawCount/total*100)}%)</span>
        <span style="color:var(--red)">✈️ ${awayCount} (${Math.round(awayCount/total*100)}%)</span>
      </div>
      <div class="as-meta">${preds.length} proqnoz · ${settledCount > 0 ? correctCount + '/' + settledCount + ' düzgün' : 'hələ hesablanmayıb'}</div>
    </div>`;

  if (!preds.length) return summaryHtml + '<div class="empty" style="padding:24px 0"><div class="empty-icon">🎯</div>Hələ proqnoz yoxdur</div>';

  const rows = preds.map(p => {
    const ava = avatarHtml(p.profilePictureUrl, p.nickname, 34);
    const statusCls = p.settled ? (p.correct ? 'correct' : 'incorrect') : 'pending-badge';
    const statusLabel = p.settled ? (p.correct ? '✓' : '✗') : '⏳';
    return `<div class="activity-row" onclick="showUserProfile('${p.nickname}')">
      ${ava}
      <span class="ar-nick">${p.nickname}</span>
      <span class="prediction-outcome ${outcomeClass(p.outcome)}" style="padding:3px 10px;font-size:12px">${outcomeLabel(p.outcome)}</span>
      ${p.settled ? `<span class="prediction-outcome ${statusCls}" style="padding:3px 8px;font-size:12px">${statusLabel}</span>` : `<span class="prediction-outcome pending-badge" style="padding:3px 8px;font-size:12px">${statusLabel}</span>`}
    </div>`;
  }).join('');

  return summaryHtml + `<div class="activity-list">${rows}</div>`;
}

function renderMatchBets(data) {
  const bets = data.bets || [];
  const s = data.betSummary;

  const summaryHtml = `
    <div class="activity-summary">
      <div class="bet-summary-bar" style="margin-bottom:8px">
        <div class="bet-summary-item"><div class="bet-summary-label">🏠 Ev</div><div class="bet-summary-value" style="color:var(--blue)">${s?.totalHomeWinCoins ?? 0} RTM</div><div style="font-size:11px;color:var(--text3)">${s?.homeWinBettors ?? 0} nəfər</div></div>
        <div class="bet-summary-item"><div class="bet-summary-label">🤝 Heç</div><div class="bet-summary-value" style="color:var(--text2)">${s?.totalDrawCoins ?? 0} RTM</div><div style="font-size:11px;color:var(--text3)">${s?.drawBettors ?? 0} nəfər</div></div>
        <div class="bet-summary-item"><div class="bet-summary-label">✈️ Qonaq</div><div class="bet-summary-value" style="color:var(--red)">${s?.totalAwayWinCoins ?? 0} RTM</div><div style="font-size:11px;color:var(--text3)">${s?.awayWinBettors ?? 0} nəfər</div></div>
      </div>
      <div class="as-meta" style="text-align:center;margin-bottom:12px">${bets.length} mərc · Cəmi: ${s?.totalCoins ?? 0} RTMCoin</div>
    </div>`;

  if (!bets.length) return summaryHtml + '<div class="empty" style="padding:24px 0"><div class="empty-icon">💰</div>Hələ mərc yoxdur</div>';

  const sorted = [...bets].sort((a, b) => b.amount - a.amount);
  const rows = sorted.map(b => {
    const ava = avatarHtml(b.profilePictureUrl, b.nickname, 34);
    const netHtml = b.netChange !== null && b.netChange !== undefined
      ? `<span class="${b.netChange >= 0 ? 'net-pos' : 'net-neg'}" style="font-size:12px;margin-left:auto">${b.netChange >= 0 ? '+' : ''}${b.netChange}</span>`
      : `<span style="font-size:11px;color:var(--text3);margin-left:auto">⏳</span>`;
    return `<div class="activity-row" onclick="showUserProfile('${b.nickname}')">
      ${ava}
      <span class="ar-nick">${b.nickname}</span>
      <span class="prediction-outcome ${outcomeClass(b.outcome)}" style="padding:3px 10px;font-size:12px">${outcomeLabel(b.outcome)}</span>
      <span class="bet-amount" style="font-size:13px">${b.amount} RTM</span>
      ${netHtml}
    </div>`;
  }).join('');

  return summaryHtml + `<div class="activity-list">${rows}</div>`;
}

// ── USER PROFILE MODAL ──
async function showUserProfile(nickname) {
  openModal('profile-modal');
  const body = document.getElementById('profile-modal-body');
  body.innerHTML = '<div class="loading"><div class="spinner"></div> Yüklənir...</div>';
  document.getElementById('profile-upload-section').style.display = 'none';

  try {
    const [profile, predictions, bets] = await Promise.all([
      apiFetch(`/users/${nickname}`),
      apiFetch(`/users/${nickname}/predictions`).catch(() => []),
      apiFetch(`/users/${nickname}/bets`).catch(() => [])
    ]);

    const isOwn = auth?.nickname === nickname;
    const ava = avatarHtml(profile.profilePictureUrl, profile.nickname, 72);
    const correctPreds = predictions.filter(p => p.correct).length;
    const settledPreds = predictions.filter(p => p.settled).length;
    const settledBets = bets.filter(b => b.status === 'SETTLED');
    const totalNet = settledBets.reduce((s, b) => s + (b.netChange ?? 0), 0);

    body.innerHTML = `
      <div class="profile-header">
        ${ava}
        <div class="profile-info">
          <div class="profile-nickname">${profile.nickname}</div>
          <div class="profile-since">Qoşuldu: ${fmtDate(profile.createdAt)}</div>
        </div>
      </div>
      <div class="profile-stats">
        <div class="pstat"><div class="pstat-v" style="color:var(--green)">⚽ ${profile.points}</div><div class="pstat-l">Xal</div></div>
        <div class="pstat"><div class="pstat-v" style="color:var(--gold)">💰 ${profile.rtmCoins}</div><div class="pstat-l">RTMCoin</div></div>
        <div class="pstat"><div class="pstat-v">${predictions.length}</div><div class="pstat-l">Proqnoz</div></div>
        <div class="pstat"><div class="pstat-v" style="color:var(--green)">${settledPreds ? Math.round(correctPreds/settledPreds*100) : 0}%</div><div class="pstat-l">Dəqiqlik</div></div>
        <div class="pstat"><div class="pstat-v">${bets.length}</div><div class="pstat-l">Mərc</div></div>
        <div class="pstat"><div class="pstat-v ${totalNet >= 0 ? 'net-pos' : 'net-neg'}">${totalNet >= 0 ? '+' : ''}${totalNet}</div><div class="pstat-l">Net RTM</div></div>
      </div>
      ${renderProfileActivity(predictions, bets)}`;

    if (isOwn) {
      document.getElementById('profile-upload-section').style.display = 'block';
    }
  } catch (e) {
    body.innerHTML = `<div class="empty"><div class="empty-icon">⚠️</div>${e.message}</div>`;
  }
}

function renderProfileActivity(predictions, bets) {
  const recentPreds = predictions.slice(-5).reverse();
  const recentBets = bets.slice(-5).reverse();

  const predHtml = recentPreds.length ? recentPreds.map(p => {
    const sc = p.settled ? (p.correct ? 'correct' : 'incorrect') : 'pending-badge';
    const sl = p.settled ? (p.correct ? '✓' : '✗') : '⏳';
    return `<div class="pa-row">
      <span class="prediction-outcome ${outcomeClass(p.predictedOutcome)}" style="padding:3px 8px;font-size:11px">${outcomeLabel(p.predictedOutcome)}</span>
      <span class="pa-game">Oyun #${p.gameId}</span>
      <span class="prediction-outcome ${sc}" style="padding:3px 8px;font-size:11px">${sl}</span>
    </div>`;
  }).join('') : '<div class="pa-empty">Proqnoz yoxdur</div>';

  const betHtml = recentBets.length ? recentBets.map(b => {
    const net = b.netChange !== null && b.netChange !== undefined
      ? `<span class="${b.netChange >= 0 ? 'net-pos' : 'net-neg'}" style="font-size:12px">${b.netChange >= 0 ? '+' : ''}${b.netChange} RTM</span>`
      : '';
    return `<div class="pa-row">
      <span class="prediction-outcome ${outcomeClass(b.betOutcome)}" style="padding:3px 8px;font-size:11px">${outcomeLabel(b.betOutcome)}</span>
      <span class="pa-game">Oyun #${b.gameId} · ${b.amount} RTM</span>
      ${net}
    </div>`;
  }).join('') : '<div class="pa-empty">Mərc yoxdur</div>';

  return `
    <div class="profile-activity">
      <div class="pa-section">
        <div class="pa-title">Son Proqnozlar</div>
        ${predHtml}
      </div>
      <div class="pa-section">
        <div class="pa-title">Son Mərclər</div>
        ${betHtml}
      </div>
    </div>`;
}

function showOwnProfile() {
  if (auth) showUserProfile(auth.nickname);
}

async function uploadProfilePicture() {
  const input = document.getElementById('profile-pic-input');
  if (!input.files[0]) { toast('Fayl seçin', 'error'); return; }
  const formData = new FormData();
  formData.append('file', input.files[0]);

  const btn = document.getElementById('profile-upload-btn');
  btn.disabled = true; btn.textContent = 'Yüklənir...';
  try {
    const headers = {};
    if (auth?.token) headers['Authorization'] = `Bearer ${auth.token}`;
    const res = await fetch(API + '/users/profile-picture', { method: 'POST', headers, body: formData });
    if (!res.ok) throw new Error('Yükləmə xətası');
    const data = await res.json();
    auth.profilePictureUrl = data.url;
    saveAuth(auth);
    toast('Profil şəkli yeniləndi!', 'success');
    showUserProfile(auth.nickname);
  } catch (e) {
    toast(e.message, 'error');
  } finally {
    btn.disabled = false; btn.textContent = 'Yüklə';
  }
}

// ── INIT ──
document.addEventListener('DOMContentLoaded', () => {
  updateNavAuth();
  navigate('home');

  // Date input default
  document.getElementById('match-date-input').value = todayStr();
  document.getElementById('match-date-input').addEventListener('change', e => {
    matchesDate = e.target.value;
    loadMatches();
  });

  // Bet amount — potensial qazancı real vaxtda yenilə
  document.getElementById('bet-amount-input').addEventListener('input', updateBetPotentialWin);
});
