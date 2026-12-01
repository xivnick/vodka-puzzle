const SEASON_ID = document.documentElement.dataset.season;
// ── Supabase config ──────────────────────────────────────────────────────────
const SUPABASE_URL = 'https://hlhrzbylbwebtoytmmpd.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_YHte_s6VgQOQlU91hdsOoA_sDJ4_03y';

// 퍼즐 페이지에서 방향키 입력이 보드 이동과 페이지 스크롤을 동시에 일으키지 않게 한다.
function preventPuzzleArrowScroll(event) {
  if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.key)) return;
  if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
  const isPuzzlePage = document.body?.classList.contains('puzzle-page') || !!document.querySelector('.board');
  if (!isPuzzlePage) return;

  const target = event.target instanceof Element ? event.target : null;
  if (target && target.closest('input, textarea, select, [contenteditable="true"]')) return;

  event.preventDefault();
}

window.addEventListener('keydown', preventPuzzleArrowScroll, { capture: true });

// iOS Safari 등에서 남는 더블탭 확대를 막는다. 서로 다른 버튼을 빠르게 누르는
// 동작은 유지하기 위해 짧은 시간 + 거의 같은 좌표인 경우만 차단한다.
let _lastTapZoomGuard = { time: 0, x: 0, y: 0 };

function isPuzzleInteractionPage() {
  return document.body?.classList.contains('puzzle-page') || !!document.querySelector('.board, .keypad, .expression-box');
}

function guardDoubleTapZoom(event) {
  if (!isPuzzleInteractionPage() || event.changedTouches.length !== 1) return;
  const touch = event.changedTouches[0];
  const now = Date.now();
  const dx = touch.clientX - _lastTapZoomGuard.x;
  const dy = touch.clientY - _lastTapZoomGuard.y;
  const isNearPreviousTap = dx * dx + dy * dy < 24 * 24;
  if (now - _lastTapZoomGuard.time < 360 && isNearPreviousTap) {
    event.preventDefault();
  }
  _lastTapZoomGuard = { time: now, x: touch.clientX, y: touch.clientY };
}

document.addEventListener('touchstart', guardDoubleTapZoom, { capture: true, passive: false });

document.addEventListener('dblclick', event => {
  if (isPuzzleInteractionPage()) event.preventDefault();
}, { capture: true });

document.addEventListener('gesturestart', event => {
  if (isPuzzleInteractionPage()) event.preventDefault();
}, { capture: true, passive: false });

// ── Supabase REST helpers ────────────────────────────────────────────────────
function sbFetch(...args) {
  return (window.puzzleFetch || window.fetch.bind(window))(...args);
}

function publicHeaders() {
  return { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${SUPABASE_ANON_KEY}` };
}

const _publicRpcPending = new Map();
async function sbPublicRpc(name, body, options = {}) {
  const key = JSON.stringify([name, body]);
  if (_publicRpcPending.has(key)) return _publicRpcPending.get(key);
  const pending = performPublicRpc(name, body, options);
  _publicRpcPending.set(key, pending);
  try { return await pending; } finally { if (_publicRpcPending.get(key) === pending) _publicRpcPending.delete(key); }
}
async function performPublicRpc(name, body, { trigger = 'interaction' } = {}) {
  const res = await sbFetch(`${SUPABASE_URL}/rest/v1/rpc/${name}`, {
    method: 'POST', headers: { ...publicHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify(body), puzzleTrigger: trigger,
  });
  if (!res.ok) throw new Error(`${name}: ${res.status}`);
  return res.json();
}

let _publicPuzzleListPromise;
function getPublishedPuzzles() {
  if (!_publicPuzzleListPromise) {
    _publicPuzzleListPromise = sbPublicRpc('list_puzzles', { requested_season: SEASON_ID })
      .catch(error => { _publicPuzzleListPromise = null; throw error; });
  }
  return _publicPuzzleListPromise;
}

const _puzzleDetails = new Map();
function getPuzzleDetails(puzzleId) {
  if (!_puzzleDetails.has(puzzleId)) {
    const request = sbPublicRpc('puzzle_details', { requested_season: SEASON_ID, requested_puzzle: puzzleId });
    _puzzleDetails.set(puzzleId, request);
    request.catch(() => _puzzleDetails.delete(puzzleId));
  }
  return _puzzleDetails.get(puzzleId);
}

async function puzzleRecordsEnabled(puzzleId) {
  if (!/^\d{6}_\d{2}$/.test(puzzleId)) return false;
  try { return (await getPuzzleDetails(puzzleId))?.published === true; }
  catch { return false; }
}

async function applyPuzzleDetails(puzzleId) {
  const status = document.getElementById('puzzleReleaseStatus');
  const leaderboard = document.getElementById('leaderboard')?.closest('.lb-section');
  try {
    const puzzle = await getPuzzleDetails(puzzleId);
    if (!puzzle) throw new Error('Puzzle not registered');
    const heading = document.querySelector('.page-heading h1');
    const summary = document.querySelector('.page-subtitle');
    if (heading) heading.textContent = puzzle.title;
    if (summary) summary.textContent = puzzle.summary;
    document.title = `${puzzle.title} · vodka puzzle`;
    window.puzzlePage.published = puzzle.published;
    const isTest = !puzzle.published && (puzzle.status === 'test' || puzzle.status === 'draft');
    updatePuzzleTestBanner(isTest);
    if (status) {
      status.hidden = puzzle.published || isTest;
      status.textContent = status.hidden ? '' : '공개 예정인 문제입니다. 완료 기록과 클라우드 저장은 연결되지 않습니다.';
    }
    if (leaderboard) leaderboard.hidden = !puzzle.published;
    initCloudBtns();
    if (puzzle.published && typeof window.checkComplete === 'function') window.checkComplete();
    return puzzle;
  } catch {
    window.puzzlePage.published = false;
    if (status) { status.hidden = false; status.textContent = '문제 정보를 불러오지 못했습니다. 새로고침해 주세요.'; }
    if (leaderboard) leaderboard.hidden = true;
    initCloudBtns();
    return null;
  }
}

async function sbSelect(table, qs = '', { publicRead = false } = {}) {
  const params = new URLSearchParams(qs);
  params.set('season_id', `eq.${SEASON_ID}`);
  if (table === 'completions') params.set('excluded', 'eq.false');
  const requestedLimit = Number(params.get('limit')) || Infinity;
  const rows = [];
  for (let offset = 0; ; offset += 500) {
    params.set('offset', String(offset));
    params.set('limit', String(Math.min(500, requestedLimit - rows.length)));
    const res = await sbFetch(`${SUPABASE_URL}/rest/v1/semester_${table}?${params}`, {
      headers: publicRead ? publicHeaders() : await accountHeaders()
    });
    if (!res.ok) throw new Error(`sbSelect ${table}: ${res.status}`);
    const page = await res.json(); rows.push(...page);
    if (page.length < Number(params.get('limit')) || rows.length >= requestedLimit) return rows;
  }
}

async function sbInsert(table, data) {
  const url = `${SUPABASE_URL}/rest/v1/semester_${table}`;
  const res = await sbFetch(url, {
    method: 'POST',
    headers: {
      ...await accountHeaders(true),
      'Content-Type': 'application/json',
      'Prefer': 'return=minimal',
    },
    body: JSON.stringify({ ...data, season_id: SEASON_ID, user_id: getUserId() }),
  });
  if (!res.ok) throw new Error(`sbInsert ${table}: ${res.status}`);
  return true;
}

// ── Account identity (provided by the shared OAuth client) ──────────────────
function getUserId() { return window.puzzleAccount?.user?.id || ''; }
function getNickname() { return window.puzzleAccount?.profile?.nickname || ''; }
async function accountHeaders(requireLogin = false) {
  await window.puzzleAuthReady;
  const client = window.puzzleAccount?.client;
  const session = client ? await client.auth.getSession() : { data: { session: null } };
  if (session.error) throw session.error;
  const token = session.data.session?.access_token;
  if (requireLogin && (!token || !getUserId() || !getNickname())) throw new Error('구글 로그인 후 닉네임을 설정해 주세요.');
  return { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${token || SUPABASE_ANON_KEY}` };
}

// ── Header init ──────────────────────────────────────────────────────────────
const GUEST_NAME = '게스트';

function initHeader() {
  const link = document.getElementById('nicknameLink');
  if (!link) return;
  const saved = getNickname();
  link.textContent = saved || (getUserId() ? '닉네임 설정' : '로그인');
  if (!location.pathname.startsWith('/nickname') && !location.pathname.startsWith('/auth/')) {
    link.href = '/nickname/?next=' + encodeURIComponent(location.pathname + location.search + location.hash);
  }
  initRecentBanner();
}

let _recentCompletionCache = null;
let _puzzleTitleMapPromise = null;
let _recentBannerTimer = null;
let _recentBannerInFlight = null;
let _recentBannerInitPromise = null;
let _recentBannerRotateTimer = null;
let _recentBannerTransitionTimer = null;
let _recentBannerTransitionToken = 0;
let _recentBannerIndex = 0;
let _recentBannerSignature = null;
let _recentBannerMessages = [];
const PUZZLE_TITLE_OVERRIDES = {
  tmp_01: '펜토미노 블리츠 1',
};

async function getLatestCompletions() {
  return refreshLatestCompletions();
}

async function fetchRecentCompletions(trigger) {
  return sbPublicRpc('recent_completions', {}, { trigger });
}

async function refreshLatestCompletions(force = false, trigger = 'initial') {
  if (_recentBannerInFlight) return _recentBannerInFlight;
  _recentBannerInFlight = (async () => {
    if (!force && _recentCompletionCache) return _recentCompletionCache;
    try {
      const rows = await fetchRecentCompletions(trigger);
      _recentCompletionCache = rows || [];
    } catch (e) {
      if (!_recentCompletionCache) _recentCompletionCache = [];
    } finally {
      _recentBannerInFlight = null;
    }
    return _recentCompletionCache;
  })();
  return _recentBannerInFlight;
}

async function getPuzzleTitleMap() {
  if (_puzzleTitleMapPromise) return _puzzleTitleMapPromise;
  _puzzleTitleMapPromise = (async () => {
    const puzzles = await getPublishedPuzzles().catch(() => []);
    const map = new Map([...Object.entries(PUZZLE_TITLE_OVERRIDES), ...puzzles.map(p => [p.id, p.title])]);
    const pageTitle = document.querySelector('h1')?.textContent?.trim();
    if (typeof PUZZLE_ID !== 'undefined' && pageTitle && !map.has(PUZZLE_ID)) {
      map.set(PUZZLE_ID, pageTitle);
    }
    return map;
  })();
  return _puzzleTitleMapPromise;
}

function buildRecentBannerText(row, puzzleTitle) {
  const nick = escHtml(row.nickname);
  const title = escHtml(puzzleTitle || row.puzzle_id);
  return `<span class="recent-banner-strong">${nick}</span>님이 ` +
    `<span class="recent-banner-strong">${title}</span>를 풀었습니다!`;
}

function createRecentBannerSlot(messageHtml, state) {
  const slot = document.createElement('div');
  slot.className = `recent-banner-slot ${state}`;
  const track = document.createElement('div');
  track.className = 'recent-banner-track';
  const first = document.createElement('span');
  first.className = 'recent-banner-text';
  first.innerHTML = messageHtml;
  track.appendChild(first);
  slot.appendChild(track);
  return slot;
}

function finishRecentBannerTransition(banner) {
  clearTimeout(_recentBannerTransitionTimer);
  _recentBannerTransitionTimer = null;
  const viewport = banner.querySelector('.recent-banner-viewport');
  const visible = viewport?.querySelector('.incoming') || viewport?.querySelector('.current');
  banner.classList.remove('is-rolling');
  if (!viewport || !visible) return;
  const settled = visible.cloneNode(true);
  settled.classList.remove('incoming');
  settled.classList.add('current');
  settled.removeAttribute('aria-hidden');
  viewport.replaceChildren(settled);
}

function applyRecentBannerMessage(banner, messageHtml) {
  finishRecentBannerTransition(banner);
  let viewport = banner.querySelector('.recent-banner-viewport');
  if (!viewport) {
    banner.innerHTML = '';
    viewport = document.createElement('div');
    viewport.className = 'recent-banner-viewport';
    banner.appendChild(viewport);
  }
  const current = viewport.querySelector('.current');
  const incoming = createRecentBannerSlot(messageHtml, current ? 'incoming' : 'current');
  viewport.appendChild(incoming);
  if (!current) return;

  current.setAttribute('aria-hidden', 'true');
  const token = ++_recentBannerTransitionToken;
  requestAnimationFrame(() => {
    if (token !== _recentBannerTransitionToken || !incoming.isConnected) return;
    banner.classList.add('is-rolling');
    _recentBannerTransitionTimer = setTimeout(() => {
      if (token === _recentBannerTransitionToken) finishRecentBannerTransition(banner);
    }, 550);
  });
}

function stopRecentBannerRotation() {
  if (!_recentBannerRotateTimer) return;
  clearInterval(_recentBannerRotateTimer);
  _recentBannerRotateTimer = null;
}

function startRecentBannerRotation(banner, messages) {
  stopRecentBannerRotation();
  if (messages.length <= 1) return;
  _recentBannerRotateTimer = setInterval(() => {
    if (document.visibilityState !== 'visible') return;
    _recentBannerIndex = (_recentBannerIndex + 1) % messages.length;
    applyRecentBannerMessage(banner, messages[_recentBannerIndex]);
  }, 6000);
}

function resumeRecentBannerRotation() {
  if (hasStaticBanner() || _recentBannerRotateTimer || _recentBannerMessages.length <= 1) return;
  const banner = document.getElementById('recentBanner');
  if (banner) startRecentBannerRotation(banner, _recentBannerMessages);
}

async function renderRecentBanner(rows) {
  if (hasStaticBanner()) return;
  const header = document.querySelector('.site-header');
  if (!header) return;
  let banner = document.getElementById('recentBanner');
  if (!banner) {
    banner = document.createElement('div');
    banner.id = 'recentBanner';
    banner.className = 'recent-banner';
    header.insertAdjacentElement('afterend', banner);
  }

  rows = rows || [];
  const signature = JSON.stringify(rows.map(row => [row.nickname, row.puzzle_id, row.completed_at]));
  if (signature === _recentBannerSignature) {
    if (document.visibilityState === 'visible') resumeRecentBannerRotation();
    return;
  }
  const hadPreviousData = _recentBannerSignature !== null;
  _recentBannerSignature = signature;
  if (hadPreviousData) _recentBannerIndex = 0;

  if (rows.length === 0) {
    banner.style.display = 'flex';
    _recentBannerTransitionToken++;
    finishRecentBannerTransition(banner);
    banner.innerHTML = '';
    _recentBannerMessages = [];
    stopRecentBannerRotation();
    return;
  }

  banner.style.display = 'flex';
  const titleMap = await getPuzzleTitleMap();
  if (hasStaticBanner()) return;
  _recentBannerMessages = rows.map(row => {
    const daily = /^daily-sudoku:(\d{4}-\d{2}-\d{2})$/.exec(row.puzzle_id);
    const puzzleTitle = daily ? `${daily[1].replaceAll('-', '').slice(2)} Daily Sudoku` : titleMap.get(row.puzzle_id) || row.puzzle_id;
    return buildRecentBannerText(row, puzzleTitle);
  });
  _recentBannerIndex = Math.min(_recentBannerIndex, _recentBannerMessages.length - 1);
  applyRecentBannerMessage(banner, _recentBannerMessages[_recentBannerIndex]);
  startRecentBannerRotation(banner, _recentBannerMessages);
}

function hasStaticBanner() {
  return document.getElementById('recentBanner')?.hasAttribute('data-static');
}

function updatePuzzleTestBanner(isTest) {
  const banner = document.getElementById('recentBanner');
  if (!banner || isTest === hasStaticBanner()) return;

  if (isTest) {
    stopRecentBannerPolling();
    stopRecentBannerRotation();
    _recentBannerTransitionToken++;
    finishRecentBannerTransition(banner);
    banner.setAttribute('data-static', '');
    banner.innerHTML = '<span class="recent-banner-text">테스트</span>';
    _recentBannerSignature = null;
    _recentBannerMessages = [];
  } else {
    banner.removeAttribute('data-static');
    banner.replaceChildren();
    refreshRecentBanner(true);
    startRecentBannerPolling();
  }
}

function initRecentBanner() {
  if (hasStaticBanner()) return;
  if (!_recentBannerInitPromise) {
    _recentBannerInitPromise = (async () => {
      const rows = await getLatestCompletions();
      await renderRecentBanner(rows);
    })();
  }
  return _recentBannerInitPromise;
}

async function refreshRecentBanner(force = false, trigger = 'interaction') {
  if (hasStaticBanner()) return;
  const rows = await refreshLatestCompletions(force, trigger);
  await renderRecentBanner(rows);
}

function startRecentBannerPolling() {
  if (_recentBannerTimer || hasStaticBanner() || !document.querySelector('.site-header')) return;
  _recentBannerTimer = setInterval(() => {
    if (document.visibilityState !== 'visible') return;
    refreshRecentBanner(true, 'poll');
  }, 60000);
}

function stopRecentBannerPolling() {
  if (!_recentBannerTimer) return;
  clearInterval(_recentBannerTimer);
  _recentBannerTimer = null;
}

// ── Completion recording ─────────────────────────────────────────────────────
function _completionSavedKey(puzzleId) {
  const revision = window.puzzlePage?.id === puzzleId ? window.puzzlePage.completionRevision : '';
  const puzzleKey = revision ? `${puzzleId}:${revision}` : puzzleId;
  return `completion_saved_${SEASON_ID}_${getUserId() || 'guest'}_${puzzleKey}`;
}

function isGuest() {
  const nick = getNickname();
  return !getUserId() || !nick || nick === GUEST_NAME;
}

const _completionInFlight = new Set();
const _completionRetries = new Map();

async function recordCompletion(puzzleId, state) {
  if (!await puzzleRecordsEnabled(puzzleId)) return;
  await window.puzzleAuthReady;
  const savedKey = _completionSavedKey(puzzleId);

  // 게스트로 완료했다가 닉네임을 설정한 경우 → 플래그 초기화 후 재기록
  if (localStorage.getItem(savedKey) === 'guest' && !isGuest()) {
    localStorage.removeItem(savedKey);
  }

  if (localStorage.getItem(savedKey) || _completionInFlight.has(savedKey)) return;

  if (isGuest()) {
    // 게스트는 저장 안 함 → 닉네임 설정 유도
    localStorage.setItem(savedKey, 'guest'); // 세션 내 중복 알림 방지
    setTimeout(() => {
      if (confirm('구글 로그인 후 닉네임을 설정하면 기록을 저장할 수 있습니다.\n로그인 화면으로 이동할까요?')) {
        location.href = '/nickname/?next=' + encodeURIComponent(location.pathname + location.search + location.hash);
      }
    }, 300);
    return;
  }

  if (!state || typeof state !== 'object' || Array.isArray(state)) return;
  const owner = getUserId();
  let completionResult;
  const snapshot = JSON.parse(JSON.stringify(state));
  _completionInFlight.add(savedKey);
  try {
    const headers = { ...await accountHeaders(true), 'Content-Type': 'application/json' };
    if (getUserId() !== owner) return;
    const res = await sbFetch(`${SUPABASE_URL}/rest/v1/rpc/submit_completion`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ requested_puzzle: puzzleId, submitted_state: snapshot, state_version: snapshot.version || 1 }),
      puzzleTrigger: 'submit',
    });
    if (!res.ok) {
      const error = await res.json().catch(() => ({}));
      if (error.message === 'UNAVAILABLE') {
        _puzzleDetails.delete(puzzleId);
        clearTimeout(_completionRetries.get(savedKey));
        _completionRetries.delete(savedKey);
        if (window.puzzlePage?.id === puzzleId) await applyPuzzleDetails(puzzleId);
        return;
      }
      throw new Error(`recordCompletion: ${res.status}`);
    }
    completionResult=await res.json();
    localStorage.setItem(savedKey, '1');
    clearTimeout(_completionRetries.get(savedKey));
    _completionRetries.delete(savedKey);
  } catch (e) {
    console.warn('recordCompletion failed:', e);
    if (!_completionRetries.has(savedKey)) showToast('완료 기록을 저장하지 못했습니다. 다시 시도합니다.');
    clearTimeout(_completionRetries.get(savedKey));
    const timer = setTimeout(() => {
      if (getUserId() === owner) return recordCompletion(puzzleId, snapshot);
      else _completionRetries.delete(savedKey);
    }, 30000);
    _completionRetries.set(savedKey, timer);
    return;
  } finally {
    _completionInFlight.delete(savedKey);
  }

  if (getUserId() !== owner) return;
  if (puzzleId === window.rankingUi.badges[0].puzzleId) _moonBadgeSolversPromise = null;
  if (puzzleId === window.rankingUi.badges[1].puzzleId) _flowerBadgeSolversPromise = null;
  if (puzzleId === window.rankingUi.badges[2].puzzleId) _bombBadgeSolversPromise = null;
  showToast('🎉 완료 기록을 저장했습니다!');
  window.showAchievementNotifications?.(completionResult);
  _recentBannerIndex = 0;
  refreshRecentBanner(true);
  renderLeaderboard(puzzleId, 'leaderboard');
}

function resetCompletion(puzzleId) {
  localStorage.removeItem(_completionSavedKey(puzzleId));
}

// ── Cloud progress ────────────────────────────────────────────────────────────
async function sbUpsert(table, data, onConflict) {
  const url = `${SUPABASE_URL}/rest/v1/semester_${table}?on_conflict=${onConflict}`;
  const res = await sbFetch(url, {
    method: 'POST',
    headers: {
      ...await accountHeaders(true),
      'Content-Type': 'application/json',
      'Prefer': 'resolution=merge-duplicates,return=minimal',
    },
    body: JSON.stringify({ ...data, season_id: SEASON_ID, user_id: getUserId() }),
  });
  if (!res.ok) throw new Error(`sbUpsert ${table}: ${res.status}`);
  return true;
}

async function saveProgressCloud(puzzleId, state) {
  if (!await puzzleRecordsEnabled(puzzleId)) { showToast('공개된 문제에서만 클라우드 저장을 사용할 수 있습니다.'); return; }
  await window.puzzleAuthReady;
  if (isGuest()) { showToast('구글 로그인 후 닉네임을 설정해 주세요.'); return; }
  try {
    await sbUpsert('progress', {
      nickname: getNickname(),
      puzzle_id: puzzleId,
      state: state,
      saved_at: new Date().toISOString(),
    }, 'season_id,user_id,puzzle_id');
    showToast('저장했습니다.');
  } catch(e) {
    console.warn('saveProgressCloud failed:', e);
    showToast('저장에 실패했습니다.');
  }
}

async function loadProgressCloud(puzzleId) {
  if (!await puzzleRecordsEnabled(puzzleId)) { showToast('공개된 문제에서만 클라우드 저장을 사용할 수 있습니다.'); return null; }
  await window.puzzleAuthReady;
  if (isGuest()) { showToast('구글 로그인 후 닉네임을 설정해 주세요.'); return null; }
  try {
    const rows = await sbSelect(
      'progress',
      `user_id=eq.${encodeURIComponent(getUserId())}&puzzle_id=eq.${encodeURIComponent(puzzleId)}&select=state&limit=1`
    );
    if (rows.length === 0) { showToast('불러올 데이터가 없습니다.'); return null; }
    showToast('불러왔습니다.');
    return rows[0].state;
  } catch(e) {
    console.warn('loadProgressCloud failed:', e);
    showToast('불러오기에 실패했습니다.');
    return null;
  }
}

function initCloudBtns() {
  const el = document.getElementById('cloudBtns');
  if (!el) return;
  el.style.display = isGuest() || window.puzzlePage && !window.puzzlePage.published ? 'none' : 'flex';
}

function toggleRules(id = 'rulesBox') {
  const el = document.getElementById(id);
  if (!el) return;
  el.classList.toggle('open');
}

function saveLocalState(key, state) {
  localStorage.setItem(`${SEASON_ID}:local:${key}`, JSON.stringify(state));
}

function loadLocalState(key) {
  const sharedKey = `${SEASON_ID}:local:${key}`;
  const legacyKeys = [
    getUserId() && `${SEASON_ID}:${getUserId()}:${key}`,
    `${SEASON_ID}:guest:${key}`,
    `${SEASON_ID}::${key}`,
  ].filter(Boolean);
  for (const storageKey of [sharedKey, ...legacyKeys]) {
    const raw = localStorage.getItem(storageKey);
    if (raw === null) continue;
    try {
      const state = JSON.parse(raw);
      if (state === null) continue;
      if (storageKey !== sharedKey) {
        try { localStorage.setItem(sharedKey, raw); } catch (e) { /* The old entry still restores. */ }
      }
      return state;
    } catch (e) {
      // Keep the old entry so it can be recovered without deleting any progress.
    }
  }
  return null;
}

// Restore device progress as soon as the puzzle script loads. Account lookup is
// only needed for old account-specific keys and cloud controls.
function startLocalPuzzle(key, restore, restoreLegacy) {
  restore();
  let authChecked = false;
  const onAuthReady = () => {
    if (!authChecked) {
      authChecked = true;
      let hasSharedSave = true;
      try { hasSharedSave = localStorage.getItem(`${SEASON_ID}:local:${key}`) !== null; } catch {}
      if (!hasSharedSave) restoreLegacy();
    }
    initCloudBtns();
    if (typeof window.checkComplete === 'function') window.checkComplete();
  };
  window.puzzleAuthReady.then(onAuthReady);
  window.addEventListener('puzzle-auth-ready', onAuthReady);
}
window.startLocalPuzzle = startLocalPuzzle;

async function loadCloudState(puzzleId, applyState) {
  const state = await loadProgressCloud(puzzleId);
  if (state == null) return false;
  applyState(state);
  return true;
}

function confirmPuzzleReset(puzzleId, resetFn, message = '정말 초기화하시겠습니까?') {
  if (!confirm(message)) return false;
  resetFn();
  resetCompletion(puzzleId);
  return true;
}

// ── Leaderboard ──────────────────────────────────────────────────────────────
function isChuseokHoliday(date = new Date()) {
  return window.rankingUi.active(window.rankingUi.badges[0], date);
}

function isFlowerBadgePeriod(date = new Date()) {
  return window.rankingUi.active(window.rankingUi.badges[1], date);
}

let _moonBadgeSolversPromise = null;
let _moonBadgeSolversAt = 0;
function getMoonBadgeSolvers() {
  if (!isChuseokHoliday()) return Promise.resolve(new Set());
  if (!_moonBadgeSolversPromise || Date.now() - _moonBadgeSolversAt >= 30000) {
    _moonBadgeSolversAt = Date.now();
    _moonBadgeSolversPromise = sbSelect(
      'completions',
      `puzzle_id=eq.${window.rankingUi.badges[0].puzzleId}&select=nickname`,
      { publicRead: true }
    ).then(rows => new Set(rows.map(row => row.nickname))).catch(() => new Set());
  }
  return _moonBadgeSolversPromise;
}

let _flowerBadgeSolversPromise = null;
let _flowerBadgeSolversAt = 0;
function getFlowerBadgeSolvers() {
  if (!isFlowerBadgePeriod()) return Promise.resolve(new Set());
  if (!_flowerBadgeSolversPromise || Date.now() - _flowerBadgeSolversAt >= 30000) {
    _flowerBadgeSolversAt = Date.now();
    _flowerBadgeSolversPromise = sbSelect(
      'completions',
      `puzzle_id=eq.${window.rankingUi.badges[1].puzzleId}&select=nickname`,
      { publicRead: true }
    ).then(rows => new Set(rows.map(row => row.nickname))).catch(() => new Set());
  }
  return _flowerBadgeSolversPromise;
}

let _bombBadgeSolversPromise = null;
let _bombBadgeSolversAt = 0;
function getBombBadgeSolvers() {
  const badge = window.rankingUi.badges[2];
  if (!window.rankingUi.active(badge)) return Promise.resolve(new Set());
  if (!_bombBadgeSolversPromise || Date.now() - _bombBadgeSolversAt >= 30000) {
    _bombBadgeSolversAt = Date.now();
    _bombBadgeSolversPromise = sbSelect(
      'completions',
      `puzzle_id=eq.${badge.puzzleId}&select=nickname`,
      { publicRead: true }
    ).then(rows => new Set(rows.map(row => row.nickname))).catch(() => new Set());
  }
  return _bombBadgeSolversPromise;
}

async function renderLeaderboard(puzzleId, containerId) {
  const container = document.getElementById(containerId);
  if (!container) return;
  if (!await puzzleRecordsEnabled(puzzleId)) return;

  const titleEl = container.closest('.lb-section')?.querySelector('.lb-title');
  container.innerHTML = '<div class="lb-loading">불러오는 중...</div>';

  let rows, moonSolvers, flowerSolvers, bombSolvers;
  try {
    [rows, moonSolvers, flowerSolvers, bombSolvers] = await Promise.all([
      sbSelect(
        'completions',
        `puzzle_id=eq.${encodeURIComponent(puzzleId)}&select=nickname,completed_at&order=completed_at.asc&limit=500`,
        { publicRead: true }
      ),
      getMoonBadgeSolvers(),
      getFlowerBadgeSolvers(),
      getBombBadgeSolvers(),
    ]);
  } catch (e) {
    container.innerHTML = '<div class="lb-empty">기록을 불러오지 못했습니다.</div>';
    return;
  }

  // dedup by nickname: keep earliest completed_at
  const bestMap = new Map();
  for (const row of rows) {
    if (!bestMap.has(row.nickname)) {
      bestMap.set(row.nickname, row.completed_at);
    }
  }

  const sorted = [...bestMap.entries()].sort((a, b) => new Date(a[1]) - new Date(b[1]));
  const total = sorted.length;

  if (titleEl) titleEl.textContent = `푼 사람(${total})`;

  function render() {
    const myNick = getNickname();
    const myIdx = (!myNick || isGuest()) ? -1 : sorted.findIndex(([nick]) => nick === myNick);
    window.rankingUi.render(container, sorted.map(([nickname, completedAt], index) => ({
      rank: index + 1, nickname, completedAt, isMe: index === myIdx,
    })), {
      solvers: { moon: moonSolvers, flower: flowerSolvers, bomb: bombSolvers }, showLast: true,
      value: row => fmtDatetime(row.completedAt),
    });
  }
  render();
  if (!window.puzzleAccount.ready) window.puzzleAuthReady.then(render);
}

// ── My completed puzzles ─────────────────────────────────────────────────────
async function getMyCompletedPuzzles() {
  await window.puzzleAuthReady;
  const nickname = getNickname();
  if (!nickname) return new Set();
  try {
    const rows = await sbSelect(
      'completions',
      `user_id=eq.${encodeURIComponent(getUserId())}&select=puzzle_id`
    );
    return new Set(rows.map(r => r.puzzle_id));
  } catch (e) {
    return new Set();
  }
}

// ── Solver rankings (for index page) ────────────────────────────────────────
async function getSolverRankings(puzzleIds = null) {
  try {
    const rows = await sbSelect('completions', 'select=nickname,puzzle_id,completed_at', { publicRead: true });
    const EXCLUDE = new Set(['puzzle_test']);
    const includeSet = Array.isArray(puzzleIds) ? new Set(puzzleIds) : null;
    const nickPuzzles = new Map(); // nickname -> Set of puzzle_ids
    const nickLastAt = new Map(); // nickname -> 가장 최근 completed_at
    for (const row of rows) {
      if (EXCLUDE.has(row.puzzle_id)) continue;
      if (includeSet && !includeSet.has(row.puzzle_id)) continue;
      if (!nickPuzzles.has(row.nickname)) {
        nickPuzzles.set(row.nickname, new Set());
        nickLastAt.set(row.nickname, row.completed_at);
      }
      nickPuzzles.get(row.nickname).add(row.puzzle_id);
      if (row.completed_at > nickLastAt.get(row.nickname)) {
        nickLastAt.set(row.nickname, row.completed_at);
      }
    }
    return [...nickPuzzles.entries()]
      .map(([nick, puzzles]) => ({ nick, count: puzzles.size, lastAt: nickLastAt.get(nick) }))
      .sort((a, b) => b.count - a.count || new Date(a.lastAt) - new Date(b.lastAt));
  } catch (e) {
    return [];
  }
}

// ── Solver counts (for index page) ──────────────────────────────────────────
async function getSolverCounts() {
  try {
    const rows = await sbSelect('completions', 'select=puzzle_id,nickname', { publicRead: true });
    const countMap = new Map();
    const seen = new Set();
    for (const row of rows) {
      const key = row.puzzle_id + '\0' + row.nickname;
      if (!seen.has(key)) {
        seen.add(key);
        countMap.set(row.puzzle_id, (countMap.get(row.puzzle_id) || 0) + 1);
      }
    }
    return countMap;
  } catch (e) {
    return new Map();
  }
}

// ── Utilities ────────────────────────────────────────────────────────────────
function fmtDatetime(isoStr) {
  const d = new Date(isoStr);
  const mm = d.getMonth() + 1;
  const dd = d.getDate();
  const hh = String(d.getHours()).padStart(2, '0');
  const mn = String(d.getMinutes()).padStart(2, '0');
  return `${mm}월 ${dd}일 ${hh}:${mn}`;
}

// ── 뒤로가기(bfcache) 복원 시 헤더·완료 상태 갱신 ──────────────────────────
window.addEventListener('pageshow', e => {
  if (!e.persisted) return;
  initHeader();
  initCloudBtns();
  refreshRecentBanner(true);
  // 퍼즐 페이지에 checkComplete가 있으면 호출 (게스트→닉네임 전환 후 완료 재기록)
  if (typeof checkComplete === 'function') checkComplete();
});

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    resumeRecentBannerRotation();
    refreshRecentBanner(true);
    startRecentBannerPolling();
    return;
  }
  stopRecentBannerPolling();
  stopRecentBannerRotation();
});

startRecentBannerPolling();

function escHtml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

window.addEventListener('puzzle-auth-ready', () => {
  initHeader();
  initCloudBtns();
});
