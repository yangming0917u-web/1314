const STORAGE_KEY = 'github-chinese-workbench-v1';
const DEFAULT_STATE = { repos: [], lastUpdated: null, autoRefresh: true, data: {} };
let state = loadState();
let isRefreshing = false;

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];

function loadState() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    return { ...DEFAULT_STATE, ...(saved || {}), data: saved?.data || {}, repos: saved?.repos || [] };
  } catch { return structuredClone(DEFAULT_STATE); }
}
function saveState() { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); }
function todayKey(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}
function formatDate(dateString, withTime = false) {
  if (!dateString) return '暂无';
  const d = new Date(dateString);
  if (Number.isNaN(d.getTime())) return '暂无';
  return new Intl.DateTimeFormat('zh-CN', withTime ? { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' } : { month: 'short', day: 'numeric' }).format(d);
}
function formatNumber(value) { return new Intl.NumberFormat('zh-CN').format(value || 0); }
function escapeHtml(value = '') { return String(value).replace(/[&<>'"]/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[char])); }
function parseRepoInput(value) {
  let input = value.trim().replace(/^https?:\/\/(www\.)?github\.com\//i, '').replace(/\.git\/?$/i, '').replace(/\/$/, '');
  const parts = input.split('/').filter(Boolean);
  if (parts.length !== 2 || parts.some((p) => !/^[\w.-]+$/.test(p))) throw new Error('请输入正确的仓库格式，例如 openai/openai-cookbook');
  return parts.map((part) => part.toLowerCase()).join('/');
}
function repoUrl(fullName) { return `https://github.com/${fullName}`; }
function apiUrl(fullName, path) { return `https://api.github.com/repos/${fullName}${path}`; }
function setSync(status, text) {
  const dot = $('.status-dot');
  dot.classList.toggle('busy', status === 'busy'); dot.classList.toggle('error', status === 'error');
  $('#syncText').textContent = text;
}
function showNotice(text) { const el = $('#notice'); el.textContent = text; el.hidden = false; }
function hideNotice() { $('#notice').hidden = true; }
function downloadJson(filename, value) {
  const blob = new Blob([JSON.stringify(value, null, 2)], { type: 'application/json;charset=utf-8' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob); link.download = filename; link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
function importSnapshot(snapshot) {
  if (!snapshot || typeof snapshot !== 'object' || !snapshot.repos || typeof snapshot.repos !== 'object' || Array.isArray(snapshot.repos)) throw new Error('这个文件不是 GitHub 工作台快照');
  const names = Object.keys(snapshot.repos);
  state.repos = [...new Set([...state.repos, ...names])];
  state.data = { ...state.data, ...snapshot.repos };
  if (snapshot.generatedAt) state.lastUpdated = snapshot.generatedAt;
  saveState(); renderAll(); setSync('ready', '已载入快照'); showNotice(`已载入 ${names.length} 个项目的本地快照`);
}
function updateStats() {
  const allData = state.repos.map((repo) => state.data[repo]).filter(Boolean);
  const commits = allData.reduce((sum, item) => sum + (item.commits?.length || 0), 0);
  const releases = allData.reduce((sum, item) => sum + (item.releases?.length || 0), 0);
  const issues = allData.reduce((sum, item) => sum + (item.issues?.length || 0), 0);
  $('#repoCount').textContent = formatNumber(state.repos.length); $('#sideRepoCount').textContent = formatNumber(state.repos.length);
  $('#commitCount').textContent = formatNumber(commits); $('#sideCommitCount').textContent = formatNumber(commits);
  $('#releaseCount').textContent = formatNumber(releases); $('#sideReleaseCount').textContent = formatNumber(releases);
  $('#issueCount').textContent = formatNumber(issues);
}
function renderRepos() {
  const root = $('#repoList');
  if (!state.repos.length) { root.innerHTML = $('#emptyTemplate').innerHTML; $('[data-empty-add]')?.addEventListener('click', openAddDialog); return; }
  root.innerHTML = state.repos.map((fullName) => {
    const data = state.data[fullName];
    if (!data || data.loading) return `<article class="repo-row"><div class="repo-main"><div class="repo-name">${escapeHtml(fullName)}</div><div class="repo-desc">正在读取 GitHub 数据…</div></div><div class="repo-meta"><span>同步中</span></div><div class="repo-actions"><button class="icon-button" data-remove="${escapeHtml(fullName)}" title="移除">×</button></div></article>`;
    if (data.error) return `<article class="repo-row"><div class="repo-main"><div class="repo-name"><a href="${repoUrl(fullName)}" target="_blank" rel="noreferrer">${escapeHtml(fullName)}</a></div><div class="repo-desc error-box">${escapeHtml(data.error)}</div></div><div class="repo-update"><strong>读取失败</strong>请检查地址或稍后重试</div><div class="repo-actions"><button class="icon-button" data-retry="${escapeHtml(fullName)}" title="重试">↻</button><button class="icon-button" data-remove="${escapeHtml(fullName)}" title="移除">×</button></div></article>`;
    return `<article class="repo-row">
      <div class="repo-main"><div class="repo-name"><a href="${escapeHtml(data.html_url || repoUrl(fullName))}" target="_blank" rel="noreferrer">${escapeHtml(data.full_name || fullName)}</a>${data.private ? '<span class="repo-private">私有</span>' : ''}</div><div class="repo-desc">${escapeHtml(data.description || '这个仓库还没有填写项目简介')}</div></div>
      <div class="repo-meta"><span>★ <b>${formatNumber(data.stargazers_count)}</b></span><span>⑂ <b>${formatNumber(data.forks_count)}</b></span><span>语言 <b>${escapeHtml(data.language || '未标注')}</b></span></div>
      <div class="repo-update"><strong>${data.commits?.length || 0} 条提交</strong>${data.pushed_at ? `推送于 ${formatDate(data.pushed_at)}` : '暂无推送记录'}</div>
      <div class="repo-actions"><button class="icon-button" data-open="${escapeHtml(fullName)}" title="打开仓库">↗</button><button class="icon-button" data-remove="${escapeHtml(fullName)}" title="移除">×</button></div>
    </article>`;
  }).join('');
  $$('[data-remove]').forEach((btn) => btn.addEventListener('click', () => removeRepo(btn.dataset.remove)));
  $$('[data-retry]').forEach((btn) => btn.addEventListener('click', () => refreshRepo(btn.dataset.retry)));
  $$('[data-open]').forEach((btn) => btn.addEventListener('click', () => window.open(repoUrl(btn.dataset.open), '_blank', 'noopener')));
}
function renderActivity() {
  const items = [];
  state.repos.forEach((fullName) => {
    const data = state.data[fullName]; if (!data || data.error) return;
    (data.commits || []).forEach((item) => items.push({ type: 'commit', date: item.commit?.author?.date || item.commit?.committer?.date, title: item.commit?.message?.split('\n')[0] || '未命名提交', meta: `${fullName} · ${item.author?.login || item.commit?.author?.name || '未知作者'}`, url: item.html_url }));
    (data.releases || []).forEach((item) => items.push({ type: 'release', date: item.published_at || item.created_at, title: `发布 ${item.name || item.tag_name || '新版本'}`, meta: `${fullName} · ${item.tag_name || 'Release'}`, url: item.html_url }));
    (data.issues || []).slice(0, 3).forEach((item) => items.push({ type: 'issue', date: item.updated_at, title: item.title, meta: `${fullName} · Issue #${item.number}`, url: item.html_url }));
  });
  items.sort((a, b) => new Date(b.date) - new Date(a.date));
  $('#activityCount').textContent = `${items.length} 条`;
  $('#sideCommitCount').textContent = formatNumber(state.repos.reduce((sum, name) => sum + (state.data[name]?.commits?.length || 0), 0));
  $('#activityList').innerHTML = items.length ? items.slice(0, 12).map((item) => `<div class="activity-item"><div class="activity-icon ${item.type}">${item.type === 'commit' ? '✓' : item.type === 'release' ? '★' : '!'}</div><div><div class="activity-title"><a href="${escapeHtml(item.url || '#')}" target="_blank" rel="noreferrer">${escapeHtml(item.title)}</a></div><div class="activity-meta">${escapeHtml(item.meta)} · ${formatDate(item.date, true)}</div></div></div>`).join('') : `<div class="empty-state"><div class="empty-icon">◷</div><h3>暂无动态</h3><p>添加仓库并刷新后，最近的提交、发布和 Issue 会出现在这里。</p></div>`;
}
function renderAll() { updateStats(); renderRepos(); renderActivity(); $('#lastUpdated').textContent = state.lastUpdated ? formatDate(state.lastUpdated, true) : '尚未更新'; $('#autoRefreshToggle').checked = state.autoRefresh; }
async function fetchJson(url) {
  const response = await fetch(url, { headers: { Accept: 'application/vnd.github+json' } });
  if (!response.ok) { const detail = await response.json().catch(() => ({})); throw new Error(detail.message || `GitHub API 返回 ${response.status}`); }
  return response.json();
}
async function fetchRepo(fullName) {
  const [repo, commits, releases, issues] = await Promise.all([
    fetchJson(apiUrl(fullName, '')),
    fetchJson(apiUrl(fullName, '/commits?per_page=5')),
    fetchJson(apiUrl(fullName, '/releases?per_page=3')),
    fetchJson(apiUrl(fullName, '/issues?state=open&sort=updated&direction=desc&per_page=5')),
  ]);
  return { ...repo, commits, releases: releases.filter((item) => !item.draft), issues: issues.filter((item) => !item.pull_request), fetchedAt: new Date().toISOString() };
}
async function refreshRepo(fullName, silent = false) {
  state.data[fullName] = { ...(state.data[fullName] || {}), loading: true, error: null }; saveState(); renderAll();
  try { state.data[fullName] = await fetchRepo(fullName); if (!silent) showNotice(`已更新 ${fullName}`); }
  catch (error) { state.data[fullName] = { ...(state.data[fullName] || {}), loading: false, error: error.message }; if (!silent) showNotice(`${fullName} 更新失败。${error.message}`); }
  saveState(); renderAll();
}
async function refreshAll() {
  if (isRefreshing || !state.repos.length) { if (!state.repos.length) showNotice('请先添加至少一个 GitHub 仓库。'); return; }
  isRefreshing = true; hideNotice(); setSync('busy', '正在同步…');
  state.repos.forEach((name) => { state.data[name] = { ...(state.data[name] || {}), loading: true, error: null }; }); renderAll();
  const results = await Promise.allSettled(state.repos.map((name) => fetchRepo(name)));
  let failed = 0;
  results.forEach((result, index) => { const name = state.repos[index]; if (result.status === 'fulfilled') state.data[name] = result.value; else { failed += 1; state.data[name] = { ...(state.data[name] || {}), loading: false, error: result.reason?.message || '读取失败' }; } });
  state.lastUpdated = new Date().toISOString(); saveState(); renderAll(); isRefreshing = false;
  setSync(failed ? 'error' : 'ready', failed ? `${failed} 个项目读取失败` : '已同步');
  if (failed) showNotice(`有 ${failed} 个项目读取失败。可以检查仓库地址，或稍后再次刷新。`);
}
function addRepo(fullName) {
  if (state.repos.includes(fullName)) throw new Error('这个仓库已经在关注列表中');
  state.repos.unshift(fullName); state.data[fullName] = { loading: true }; saveState(); renderAll(); closeAddDialog(); refreshRepo(fullName, true).then(() => setSync('ready', '已同步'));
}
function removeRepo(fullName) { state.repos = state.repos.filter((name) => name !== fullName); delete state.data[fullName]; saveState(); renderAll(); }
function openAddDialog() { $('#repoInput').value = ''; $('#addDialog').showModal(); setTimeout(() => $('#repoInput').focus(), 50); }
function closeAddDialog() { $('#addDialog').close(); }
function bindEvents() {
  $('#refreshButton').addEventListener('click', refreshAll); $('#openAddButton').addEventListener('click', openAddDialog); $('#closeDialog').addEventListener('click', closeAddDialog); $('#cancelAdd').addEventListener('click', closeAddDialog);
  $('#addForm').addEventListener('submit', (event) => { event.preventDefault(); try { addRepo(parseRepoInput($('#repoInput').value)); } catch (error) { showNotice(error.message); } });
  $('#autoRefreshToggle').addEventListener('change', (event) => { state.autoRefresh = event.target.checked; saveState(); });
  $('#addDialog').addEventListener('click', (event) => { if (event.target === $('#addDialog')) closeAddDialog(); });
  $('#exportWatchlistButton').addEventListener('click', () => { downloadJson('watchlist.json', { repos: state.repos, 说明: '把这个文件放回工作台目录，可供 daily_update.py 每天读取' }); showNotice('关注清单已下载。可以把它放回工作台目录供定时脚本读取。'); });
  $('#importSnapshotButton').addEventListener('click', () => $('#snapshotFileInput').click());
  $('#snapshotFileInput').addEventListener('change', async (event) => {
    const file = event.target.files?.[0]; if (!file) return;
    try { importSnapshot(JSON.parse(await file.text())); } catch (error) { showNotice(error.message || '快照读取失败'); }
    event.target.value = '';
  });
}
function init() {
  $('#todayText').textContent = new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'short' }).format(new Date());
  bindEvents(); renderAll();
  if (state.autoRefresh && state.repos.length && (!state.lastUpdated || todayKey(new Date(state.lastUpdated)) !== todayKey())) refreshAll();
  else if (state.lastUpdated) setSync('ready', '已同步');
  setInterval(() => {
    if (state.autoRefresh && state.repos.length && (!state.lastUpdated || todayKey(new Date(state.lastUpdated)) !== todayKey())) refreshAll();
  }, 60 * 1000);
}
init();
