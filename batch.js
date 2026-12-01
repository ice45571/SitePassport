// 批量外链评论自动化 - 扩展端核心逻辑（本地批次管理）

// ==================== 配置 ====================
const TIMEOUT_CHECK_INTERVAL = 5000;
const DEFAULT_BATCH_TIMEOUT_SECONDS = 180;
const TIMEOUT_STORAGE_KEY = 'batch_timeout_seconds';
const WEBSITE_URL_STORAGE_KEY = 'promotion_website_url';
const SEO_RECORDS_STORAGE_KEY = 'seo_metric_records';
const PROFILES_STORAGE_KEY = 'auto_comment_profiles';
const AI_CONFIG_STORAGE_KEY = 'auto_comment_ai_config';
const AI_CONFIGS_STORAGE_KEY = 'auto_comment_ai_configs';
const DEFAULT_PROFILE_ID = 'default';
const AUTO_COMMENT_ENABLED_STORAGE_KEY = 'auto_comment_enabled';
const BATCH_HISTORY_STORAGE_KEY = 'batch_history_runs';
const MAX_BATCH_HISTORY_RUNS = 50;
const MAX_BATCH_HISTORY_RESULTS_PER_RUN = 2000;

// ==================== 状态 ====================
let batchId = null;
let aiConfig = null;
let aiConfigsState = null;
let parsedUrls = [];                // [{originalIndex, url}]
let status = 'idle';                // idle | running | completed
let activeTabCount = 0;
let currentIndex = 0;               // 当前处理到的索引（本地管理）
let promotionWebsiteUrl = '';
let seoMetricRecords = [];
let profilesState = { version: 1, activeProfileId: DEFAULT_PROFILE_ID, profiles: [] };
let selectedProfileIds = new Set();
let uploadedBlogLists = [];
let runQueue = [];
let runQueueIndex = 0;
let currentRunProfile = null;
let currentRunListName = '';
let multiRunSummaries = [];
let matrixResults = [];
let batchHistoryRuns = [];
let batchHistorySavePromise = Promise.resolve();

// 实时计数
let totalCount = 0;
let successCount = 0;
let failCount = 0;
let skippedCount = 0;
let noCommentBoxCount = 0;
let manualRequiredCount = 0;
let blockedIllegalCount = 0;
let pendingCount = 0;

// 本地结果存储
let localResults = [];              // [{originalIndex, url, result, aiContent, errorMessage, timestamp}]

// 轮询定时器
let pollTimer = null;

// 活跃标签页记录 { tabId -> { urlIndex, startTime } }
let activeTabs = new Map();
let activeTabsByIndex = new Map();  // urlIndex -> { urlIndex, startTime }

// 定时器
let timeoutCheckTimer = null;
let timeoutSeconds = DEFAULT_BATCH_TIMEOUT_SECONDS;

// 标签打开锁（防止并发）
let isOpeningTab = false;

// 等待确认的标签页: tabId -> { urlIndex }
let tabsPendingConfirm = new Map();
// 需要收到 BATCH_CONFIRMED 才关闭的标签页
let tabsWaitingClose = new Set();
// 已跳过（已存在评论）的 urlIndex 记录
let skippedIndices = new Set();

const BATCH_STAGE_LABELS = {
  opening: '打开标签页',
  waiting_content_script: '等待 content.js 注入',
  dispatching: '发送批处理任务',
  fast_comment_probe: '快速检查标准评论框',
  page_ready: '等待页面加载',
  illegal_check: '检测页面规则',
  existing_check: '检查是否已处理',
  comment_probe: '查找评论框',
  ai_generation: 'AI 生成文案',
  fill_form: '填充评论表单',
  submit: '提交评论',
  report: '上报处理结果',
  done: '完成',
  error: '异常'
};

// ==================== DOM 引用 ====================
const uploadZone = document.getElementById('uploadZone');
const fileInput = document.getElementById('fileInput');
const fileInfo = document.getElementById('fileInfo');
const fileName = document.getElementById('fileName');
const fileCount = document.getElementById('fileCount');
const fileRemove = document.getElementById('fileRemove');
const urlPreview = document.getElementById('urlPreview');
const urlPreviewBody = document.getElementById('urlPreviewBody');
const startBtn = document.getElementById('startBtn');
const stopBtn = document.getElementById('stopBtn');
const progressSection = document.getElementById('progressSection');
const progressBar = document.getElementById('progressBar');
const successCountEl = document.getElementById('successCount');
const failCountEl = document.getElementById('failCount');
const skippedCountEl = document.getElementById('skippedCount');
const noCommentBoxCountEl = document.getElementById('statsNoCommentBox');
const manualRequiredCountEl = document.getElementById('manualRequiredCount');
const pendingCountEl = document.getElementById('pendingCount');
const progressText = document.getElementById('progressText');
const footerActions = document.getElementById('footerActions');
const exportBtn = document.getElementById('exportBtn');
const clearBtn = document.getElementById('clearBtn');
const estimatedAiCallsEl = document.getElementById('estimatedAiCalls');
const successfulAiGenerationsEl = document.getElementById('successfulAiGenerations');
const aiTokenUsageEl = document.getElementById('aiTokenUsage');
const batchAiConfigSelect = document.getElementById('batchAiConfigSelect');
const costHint = document.getElementById('costHint');
const statusBadge = document.getElementById('statusBadge');
const timeoutInput = document.getElementById('timeoutInput');
const statsPanel = document.getElementById('statsPanel');
const statsTotal = document.getElementById('statsTotal');
const statsSuccess = document.getElementById('statsSuccess');
const statsSkipped = document.getElementById('statsSkipped');
const statsManualRequired = document.getElementById('statsManualRequired');
const statsNoCommentBox = document.getElementById('statsNoCommentBox');
const statsFail = document.getElementById('statsFail');
const statsRate = document.getElementById('statsRate');
const filterResult = document.getElementById('filterResult');
const filterDomain = document.getElementById('filterDomain');
const filterTimeRange = document.getElementById('filterTimeRange');
const filterKeyword = document.getElementById('filterKeyword');
const statsTableBody = document.getElementById('statsTableBody');
const statsTableWrap = document.getElementById('statsTableWrap');
const statsCountLabel = document.getElementById('statsCountLabel');
const historyPanel = document.getElementById('historyPanel');
const historyTableBody = document.getElementById('historyTableBody');
const historyEmpty = document.getElementById('historyEmpty');
const clearHistoryBtn = document.getElementById('clearHistoryBtn');
const ahrefsBtn = document.getElementById('ahrefsBtn');
const seoRecordCard = document.getElementById('seoRecordCard');
const seoRecordToggle = document.getElementById('seoRecordToggle');
const seoRecordBody = document.getElementById('seoRecordBody');
const seoRecordToggleIcon = document.getElementById('seoRecordToggleIcon');
const seoRecordWebsite = document.getElementById('seoRecordWebsite');
const drInput = document.getElementById('drInput');
const linkingWebsiteInput = document.getElementById('linkingWebsiteInput');
const saveSeoRecordBtn = document.getElementById('saveSeoRecordBtn');
const seoRecordStatus = document.getElementById('seoRecordStatus');
const seoRecordTableBody = document.getElementById('seoRecordTableBody');
const seoRecordEmpty = document.getElementById('seoRecordEmpty');
const profileSelectionList = document.getElementById('profileSelectionList');
const profileSelectionSummary = document.getElementById('profileSelectionSummary');

// 批量任务设置勾选框
const batchAutoGenerate = document.getElementById('batchAutoGenerate');
const batchAutoSubmit = document.getElementById('batchAutoSubmit');

// ==================== 批量任务设置存储键 ====================
const BATCH_SETTINGS_KEY = 'batch_task_settings';
const BATCH_URLS_KEY = 'batch_task_urls';

// 全局勾选框设置的 storage.sync 键
const BATCH_CHECKBOX_SETTINGS_KEY = 'batch_checkbox_settings';

// 加载全局勾选框设置
async function loadBatchCheckboxSettings() {
  return new Promise((resolve) => {
    const settings = {
      autoGenerate: true,
      autoSubmit: true
    };
    batchAutoGenerate.checked = true;
    batchAutoSubmit.checked = true;
    chrome.storage.sync.set({
      [BATCH_CHECKBOX_SETTINGS_KEY]: settings
    }, () => {
      console.log('[batch] 已强制启用全局自动操作设置:', settings);
      resolve();
    });
  });
}

// 保存全局勾选框设置
async function saveBatchCheckboxSettings() {
  return new Promise((resolve) => {
    const settings = {
      autoGenerate: batchAutoGenerate.checked,
      autoSubmit: batchAutoSubmit.checked
    };
    chrome.storage.sync.set({
      [BATCH_CHECKBOX_SETTINGS_KEY]: settings
    }, () => {
      console.log('[batch] 全局勾选框设置已保存:', settings);
      resolve();
    });
  });
}

// ==================== 初始化 ====================
document.addEventListener('DOMContentLoaded', init);

async function init() {
  await loadAiConfig();
  await loadProfiles();
  await loadPromotionWebsiteUrl();
  await loadSeoMetricRecords();
  await loadTimeoutSetting();
  await loadBatchCheckboxSettings(); // 全局记忆的勾选框设置
  await loadBatchHistory();
  bindEvents();

  updateUI();
}

async function loadAiConfig() {
  return new Promise((resolve) => {
    chrome.storage.local.get([AI_CONFIG_STORAGE_KEY, AI_CONFIGS_STORAGE_KEY], (data) => {
      const rawConfigs = data && data[AI_CONFIGS_STORAGE_KEY];
      const legacyConfig = data && data[AI_CONFIG_STORAGE_KEY];

      if (rawConfigs && Array.isArray(rawConfigs.items) && rawConfigs.items.length > 0) {
        aiConfigsState = rawConfigs;
        const active = aiConfigsState.items.find((item) => item.id === aiConfigsState.activeId) || aiConfigsState.items[0];
        aiConfig = active;
      } else if (legacyConfig && typeof legacyConfig === 'object') {
        aiConfig = legacyConfig;
        aiConfigsState = {
          version: 1,
          activeId: 'default',
          items: [{ ...legacyConfig, id: 'default', name: '默认配置' }]
        };
      } else {
        aiConfig = null;
        aiConfigsState = null;
      }

      renderBatchAiConfigSelector();
      resolve();
    });
  });
}

function renderBatchAiConfigSelector() {
  if (!batchAiConfigSelect) return;
  batchAiConfigSelect.innerHTML = '';
  if (!aiConfigsState || !Array.isArray(aiConfigsState.items) || aiConfigsState.items.length === 0) {
    const opt = document.createElement('option');
    opt.value = '';
    opt.textContent = aiConfig ? (aiConfig.model || '未命名配置') : '未配置 Key';
    batchAiConfigSelect.appendChild(opt);
    batchAiConfigSelect.disabled = true;
    return;
  }

  batchAiConfigSelect.disabled = false;
  aiConfigsState.items.forEach((item) => {
    const opt = document.createElement('option');
    opt.value = item.id;
    const modelTag = item.model ? ` [${item.model}]` : '';
    opt.textContent = `${item.name || item.id}${modelTag}`;
    batchAiConfigSelect.appendChild(opt);
  });
  batchAiConfigSelect.value = aiConfigsState.activeId || aiConfigsState.items[0].id;
}

function hasAiApiKey() {
  return !!(aiConfig && typeof aiConfig.apiKey === 'string' && aiConfig.apiKey.trim());
}

function normalizeProfile(profile) {
  const source = profile && typeof profile === 'object' ? profile : {};
  return {
    id: String(source.id || DEFAULT_PROFILE_ID),
    name: String(source.name || source.websiteUrl || 'Site').trim() || 'Site',
    websiteUrl: String(source.websiteUrl || '').trim(),
    websiteContent: String(source.websiteContent || '').trim(),
    userName: String(source.userName || '').trim(),
    userEmail: String(source.userEmail || '').trim(),
    userPassword: String(source.userPassword || '').trim()
  };
}

function normalizeProfilesState(data) {
  const raw = data && data[PROFILES_STORAGE_KEY];
  let profiles = raw && Array.isArray(raw.profiles)
    ? raw.profiles.map(normalizeProfile)
    : [];

  if (profiles.length === 0) {
    profiles = [normalizeProfile({
      id: DEFAULT_PROFILE_ID,
      name: 'Default site',
      websiteUrl: data && data[WEBSITE_URL_STORAGE_KEY]
    })];
  }

  const activeProfileId = raw && profiles.some((profile) => profile.id === raw.activeProfileId)
    ? raw.activeProfileId
    : profiles[0].id;

  return { version: 1, activeProfileId, profiles };
}

async function loadProfiles() {
  return new Promise((resolve) => {
    chrome.storage.sync.get([PROFILES_STORAGE_KEY, WEBSITE_URL_STORAGE_KEY], (data) => {
      profilesState = normalizeProfilesState(data || {});
      selectedProfileIds = new Set([profilesState.activeProfileId]);
      renderProfileSelection();
      resolve();
    });
  });
}

function renderProfileSelection() {
  if (!profileSelectionList) return;
  profileSelectionList.innerHTML = '';

  profilesState.profiles.forEach((profile) => {
    const label = document.createElement('label');
    label.className = 'profile-choice';

    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.value = profile.id;
    checkbox.checked = selectedProfileIds.has(profile.id);
    checkbox.addEventListener('change', () => {
      if (checkbox.checked) {
        selectedProfileIds.add(profile.id);
      } else {
        selectedProfileIds.delete(profile.id);
      }
      updateProfileSelectionSummary();
      updateCostHint(parsedUrls.length);
    });

    const text = document.createElement('span');
    text.textContent = `${profile.name || profile.id}${profile.websiteUrl ? ` - ${profile.websiteUrl}` : ''}`;

    label.appendChild(checkbox);
    label.appendChild(text);
    profileSelectionList.appendChild(label);
  });

  updateProfileSelectionSummary();
}

function getSelectedProfiles() {
  return profilesState.profiles.filter((profile) => selectedProfileIds.has(profile.id));
}

function updateProfileSelectionSummary() {
  if (!profileSelectionSummary) return;
  const count = getSelectedProfiles().length;
  profileSelectionSummary.textContent = `${count} site${count === 1 ? '' : 's'} selected`;
}

async function loadPromotionWebsiteUrl() {
  return new Promise((resolve) => {
    chrome.storage.sync.get([WEBSITE_URL_STORAGE_KEY], (data) => {
      promotionWebsiteUrl = String(data[WEBSITE_URL_STORAGE_KEY] || '').trim();
      renderPromotionWebsite();
      resolve();
    });
  });
}

async function loadSeoMetricRecords() {
  return new Promise((resolve) => {
    chrome.storage.local.get([SEO_RECORDS_STORAGE_KEY], (data) => {
      seoMetricRecords = Array.isArray(data[SEO_RECORDS_STORAGE_KEY])
        ? data[SEO_RECORDS_STORAGE_KEY]
        : [];
      renderSeoMetricRecords();
      resolve();
    });
  });
}

function renderPromotionWebsite() {
  if (seoRecordWebsite) {
    seoRecordWebsite.textContent = getCurrentSeoWebsiteUrl() || '未配置';
  }
  if (ahrefsBtn) {
    const host = getWebsiteHost(getCurrentSeoWebsiteUrl());
    ahrefsBtn.disabled = false;
    ahrefsBtn.title = host ? `查询 ${host}` : '打开 Ahrefs Backlink Checker';
  }
}

function getCurrentSeoWebsiteUrl() {
  const activeProfile = profilesState.profiles.find((profile) => profile.id === profilesState.activeProfileId) ||
    profilesState.profiles[0];
  const selectedProfile = getSelectedProfiles()[0];
  return promotionWebsiteUrl ||
    (activeProfile && activeProfile.websiteUrl) ||
    (selectedProfile && selectedProfile.websiteUrl) ||
    '';
}

function setSeoRecordExpanded(expanded) {
  if (!seoRecordBody || !seoRecordToggle) return;
  seoRecordBody.hidden = !expanded;
  seoRecordToggle.setAttribute('aria-expanded', expanded ? 'true' : 'false');
  if (seoRecordCard) {
    seoRecordCard.classList.toggle('expanded', expanded);
  }
  if (seoRecordToggleIcon) {
    seoRecordToggleIcon.textContent = expanded ? '收起' : '展开';
  }
}

function toggleSeoRecordSection() {
  setSeoRecordExpanded(Boolean(seoRecordBody && seoRecordBody.hidden));
}

function getWebsiteHost(rawValue) {
  const value = String(rawValue || '').trim();
  if (!value) return '';

  try {
    const url = new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`);
    return url.hostname.replace(/^www\./i, '');
  } catch (_) {
    return value
      .replace(/^https?:\/\//i, '')
      .replace(/^www\./i, '')
      .replace(/\/.*$/, '')
      .trim();
  }
}

function buildAhrefsBacklinkCheckerUrl() {
  const host = getWebsiteHost(getCurrentSeoWebsiteUrl());
  const url = new URL('https://ahrefs.com/zh/backlink-checker/');
  if (host) {
    url.searchParams.set('input', getNormalizedPromotionWebsiteUrl(host));
    url.searchParams.set('mode', 'subdomains');
  }
  return url.toString();
}

function getNormalizedPromotionWebsiteUrl(host) {
  return `https://${host}/`;
}

function openAhrefsBacklinkChecker() {
  const url = buildAhrefsBacklinkCheckerUrl();
  if (typeof chrome !== 'undefined' && chrome.tabs) {
    chrome.tabs.create({ url });
  } else {
    window.open(url, '_blank', 'noopener,noreferrer');
  }
}

function showSeoRecordStatus(text, isError) {
  if (!seoRecordStatus) return;
  seoRecordStatus.textContent = text;
  seoRecordStatus.style.color = isError ? '#dc2626' : '#059669';
  if (text) {
    setTimeout(() => {
      if (seoRecordStatus.textContent === text) {
        seoRecordStatus.textContent = '';
      }
    }, 2200);
  }
}

function saveSeoMetricRecord() {
  const host = getWebsiteHost(getCurrentSeoWebsiteUrl());
  const drValue = drInput ? drInput.value.trim() : '';
  const linkingWebsiteValue = linkingWebsiteInput ? linkingWebsiteInput.value.trim() : '';
  const dr = Number(drValue);
  const linkingWebsiteCount = Number(linkingWebsiteValue);

  if (!host) {
    showSeoRecordStatus('请先在设置页配置网站地址。', true);
    return;
  }
  if (drValue === '' || !Number.isFinite(dr) || dr < 0 || dr > 100) {
    showSeoRecordStatus('请填写 0 到 100 之间的域名评分（DR）。', true);
    if (drInput) drInput.focus();
    return;
  }
  if (linkingWebsiteValue === '' || !Number.isFinite(linkingWebsiteCount) || !Number.isInteger(linkingWebsiteCount) || linkingWebsiteCount < 0) {
    showSeoRecordStatus('请填写有效的链接网站数量。', true);
    if (linkingWebsiteInput) linkingWebsiteInput.focus();
    return;
  }

  const now = new Date();
  const record = {
    id: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
    websiteUrl: getNormalizedPromotionWebsiteUrl(host),
    date: formatDateForSeoRecord(now),
    domainRating: drValue,
    linkingWebsiteCount,
    createdAt: now.toISOString()
  };

  seoMetricRecords = [record, ...seoMetricRecords];
  chrome.storage.local.set({ [SEO_RECORDS_STORAGE_KEY]: seoMetricRecords }, () => {
    if (chrome.runtime.lastError) {
      showSeoRecordStatus('保存失败：' + chrome.runtime.lastError.message, true);
      return;
    }
    if (drInput) drInput.value = '';
    if (linkingWebsiteInput) linkingWebsiteInput.value = '';
    renderSeoMetricRecords();
    showSeoRecordStatus('记录已保存。', false);
  });
}

function renderSeoMetricRecords() {
  if (!seoRecordTableBody || !seoRecordEmpty) return;
  seoRecordTableBody.innerHTML = '';
  seoRecordEmpty.style.display = seoMetricRecords.length === 0 ? 'block' : 'none';

  seoMetricRecords.forEach((record, index) => {
    const tr = document.createElement('tr');
    [
      { field: 'websiteUrl', value: record.websiteUrl || '', type: 'text' },
      { field: 'date', value: record.date || '', type: 'text' },
      { field: 'domainRating', value: record.domainRating || '', type: 'number', min: 0, max: 100, step: 0.1 },
      { field: 'linkingWebsiteCount', value: record.linkingWebsiteCount ?? '', type: 'number', min: 0, step: 1 }
    ].forEach((cell) => {
      const td = document.createElement('td');
      const input = document.createElement('input');
      input.className = 'seo-record-cell-input';
      input.type = cell.type;
      input.value = String(cell.value);
      input.dataset.index = String(index);
      input.dataset.field = cell.field;
      if (cell.min !== undefined) input.min = String(cell.min);
      if (cell.max !== undefined) input.max = String(cell.max);
      if (cell.step !== undefined) input.step = String(cell.step);
      td.appendChild(input);
      tr.appendChild(td);
    });
    seoRecordTableBody.appendChild(tr);
  });
}

function handleSeoRecordTableEdit(event) {
  const input = event.target.closest('.seo-record-cell-input');
  if (!input) return;
  const index = Number.parseInt(input.dataset.index, 10);
  const field = input.dataset.field;
  const record = seoMetricRecords[index];
  if (!record || !field) return;

  const rawValue = input.value.trim();
  const previousValue = record[field];
  let nextValue = rawValue;

  if (field === 'domainRating') {
    const dr = Number(rawValue);
    if (rawValue === '' || !Number.isFinite(dr) || dr < 0 || dr > 100) {
      input.value = String(previousValue ?? '');
      showSeoRecordStatus('域名评分（DR）必须在 0 到 100 之间。', true);
      return;
    }
  }

  if (field === 'linkingWebsiteCount') {
    const count = Number(rawValue);
    if (rawValue === '' || !Number.isFinite(count) || !Number.isInteger(count) || count < 0) {
      input.value = String(previousValue ?? '');
      showSeoRecordStatus('链接网站数量必须是大于等于 0 的整数。', true);
      return;
    }
    nextValue = count;
  }

  record[field] = nextValue;
  record.updatedAt = new Date().toISOString();
  chrome.storage.local.set({ [SEO_RECORDS_STORAGE_KEY]: seoMetricRecords }, () => {
    if (chrome.runtime.lastError) {
      record[field] = previousValue;
      input.value = String(previousValue ?? '');
      showSeoRecordStatus('保存失败：' + chrome.runtime.lastError.message, true);
      return;
    }
    showSeoRecordStatus('修改已保存。', false);
  });
}

function formatDateForSeoRecord(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  const h = String(date.getHours()).padStart(2, '0');
  const min = String(date.getMinutes()).padStart(2, '0');
  const s = String(date.getSeconds()).padStart(2, '0');
  return `${y}-${m}-${d} ${h}:${min}:${s}`;
}

function getEstimatedAiCallCount() {
  const profileCount = Math.max(1, getSelectedProfiles().length);
  const listUrlCount = uploadedBlogLists.reduce((sum, list) => {
    return sum + list.urls.filter((item) => !(item.illegalCheck && item.illegalCheck.blocked)).length;
  }, 0);
  const fallbackCount = parsedUrls.filter((item) => !(item.illegalCheck && item.illegalCheck.blocked)).length;
  return (listUrlCount || fallbackCount) * profileCount;
}

function getSuccessfulAiGenerationCount() {
  return getStatsResults().filter((item) => item.aiContent).length;
}

function getAiTokenUsageTotals() {
  return getStatsResults().reduce((totals, item) => {
    const usage = item.aiUsage || {};
    totals.prompt += Number(usage.prompt_tokens || 0);
    totals.completion += Number(usage.completion_tokens || 0);
    totals.total += Number(usage.total_tokens || 0);
    return totals;
  }, { prompt: 0, completion: 0, total: 0 });
}

function updateAiUsageSummary() {
  const estimated = getEstimatedAiCallCount();
  const generated = getSuccessfulAiGenerationCount();
  const tokenTotals = getAiTokenUsageTotals();
  if (estimatedAiCallsEl) estimatedAiCallsEl.textContent = String(estimated);
  if (successfulAiGenerationsEl) successfulAiGenerationsEl.textContent = String(generated);
  if (aiTokenUsageEl) {
    aiTokenUsageEl.textContent = tokenTotals.total > 0
      ? `${tokenTotals.total}（输入 ${tokenTotals.prompt} / 输出 ${tokenTotals.completion}）`
      : '0';
  }
}

async function loadTimeoutSetting() {
  return new Promise((resolve) => {
    chrome.storage.sync.get([TIMEOUT_STORAGE_KEY], (data) => {
      const saved = parseInt(data[TIMEOUT_STORAGE_KEY], 10);
      timeoutSeconds = (saved && saved >= 10 && saved <= 600) ? saved : DEFAULT_BATCH_TIMEOUT_SECONDS;
      timeoutInput.value = String(timeoutSeconds);
      resolve();
    });
  });
}

// ==================== 事件绑定 ====================
function saveTimeoutSetting() {
  const val = parseInt(timeoutInput.value, 10);
  if (val >= 10 && val <= 600) {
    timeoutSeconds = val;
    chrome.storage.sync.set({ [TIMEOUT_STORAGE_KEY]: val });
  } else {
    timeoutInput.value = String(timeoutSeconds);
  }
}

// ==================== 事件绑定 ====================
function bindEvents() {
  // 上传区域
  uploadZone.addEventListener('click', () => fileInput.click());
  uploadZone.addEventListener('dragover', (e) => { e.preventDefault(); uploadZone.classList.add('drag-over'); });
  uploadZone.addEventListener('dragleave', () => uploadZone.classList.remove('drag-over'));
  uploadZone.addEventListener('drop', handleFileDrop);
  fileInput.addEventListener('change', handleFileSelect);

  // 文件信息
  fileRemove.addEventListener('click', resetFile);

  // 操作按钮
  startBtn.addEventListener('click', () => {
    if (status === 'terminated') {
      resumeBatch();
    } else {
      startBatch();
    }
  });
  stopBtn.addEventListener('click', stopBatch);
  exportBtn.addEventListener('click', exportResults);
  clearBtn.addEventListener('click', clearBatch);
  if (historyTableBody) historyTableBody.addEventListener('click', handleHistoryAction);
  if (clearHistoryBtn) clearHistoryBtn.addEventListener('click', clearBatchHistory);
  if (seoRecordToggle) seoRecordToggle.addEventListener('click', toggleSeoRecordSection);
  if (ahrefsBtn) ahrefsBtn.addEventListener('click', openAhrefsBacklinkChecker);
  if (saveSeoRecordBtn) saveSeoRecordBtn.addEventListener('click', saveSeoMetricRecord);
  if (seoRecordTableBody) seoRecordTableBody.addEventListener('change', handleSeoRecordTableEdit);

  // 设置
  timeoutInput.addEventListener('change', saveTimeoutSetting);
  if (batchAiConfigSelect) {
    batchAiConfigSelect.addEventListener('change', async () => {
      if (!aiConfigsState || !Array.isArray(aiConfigsState.items)) return;
      const selectedId = batchAiConfigSelect.value;
      const selected = aiConfigsState.items.find((item) => item.id === selectedId);
      if (!selected) return;

      aiConfigsState.activeId = selected.id;
      aiConfig = selected;

      await new Promise((resolve) => {
        chrome.storage.local.set({
          [AI_CONFIGS_STORAGE_KEY]: aiConfigsState,
          [AI_CONFIG_STORAGE_KEY]: selected
        }, resolve);
      });

      console.log('[batch] 已切换当前使用的 AI Key/配置至:', selected.name, selected.model);
      renderEstimatedAiCalls();
    });
  }

  // 勾选框设置（全局记忆）
  batchAutoGenerate.addEventListener('change', saveBatchCheckboxSettings);
  batchAutoSubmit.addEventListener('change', saveBatchCheckboxSettings);

  // 监听 background 消息（结果回调）
  chrome.runtime.onMessage.addListener((message) => {
    // background 通知：结果已落盘，标签页可以安全关闭了
    if (message.type === 'BATCH_CONFIRMED') {
      if (message.batchId && batchId && message.batchId !== batchId) {
        return;
      }
      if (message.profileId && currentRunProfile && message.profileId !== currentRunProfile.id) {
        return;
      }
      console.log('[batch] 收到 BATCH_CONFIRMED >>>', { urlIndex: message.urlIndex, result: message.result, aiContentLen: message.aiContent ? message.aiContent.length : 0, tabsPendingConfirm: [...tabsPendingConfirm.entries()], tabsWaitingClose: [...tabsWaitingClose], time: new Date().toISOString() });
      handleTabConfirmed(message.urlIndex, message.result, message.aiContent, message.errorMessage, message.aiUsage || null);
    }
    if (message.type === 'BATCH_STAGE_UPDATE') {
      if (message.batchId && batchId && message.batchId !== batchId) {
        return;
      }
      if (message.profileId && currentRunProfile && message.profileId !== currentRunProfile.id) {
        return;
      }
      updateTabStage(message.urlIndex, message.stage, message.detail);
    }
  });

  // 统计筛选器
  filterResult.addEventListener('change', renderStats);
  filterDomain.addEventListener('change', renderStats);
  filterTimeRange.addEventListener('change', renderStats);
  filterKeyword.addEventListener('input', debounce(renderStats, 300));
}

// ==================== CSV 解析 ====================
function handleFileDrop(e) {
  e.preventDefault();
  uploadZone.classList.remove('drag-over');
  processFiles(Array.from(e.dataTransfer.files || []));
}

function handleFileSelect(e) {
  processFiles(Array.from(e.target.files || []));
}

async function processFiles(files) {
  const csvFiles = files.filter((file) => file && file.name.endsWith('.csv'));
  if (csvFiles.length === 0) {
    alert('Please upload CSV files');
    return;
  }

  resetFile();
  for (const file of csvFiles) {
    await processFile(file, true);
  }
}

function processFile(file, appendMode = false) {
  if (!file.name.endsWith('.csv')) {
    alert('请上传 CSV 文件');
    return;
  }

  return new Promise((resolve) => {
    const reader = new FileReader();
  reader.onload = (e) => {
    parseCSV(e.target.result, file.name, appendMode);
    resolve();
  };
  reader.onerror = () => {
    alert('文件读取失败');
    resolve();
  };
    reader.readAsArrayBuffer(file);
  });
}

function evaluateIllegalSiteForBatchItem(url, sourceDomain) {
  const filter = window.AutoCommentIllegalSiteFilter;
  if (!filter || typeof filter.evaluateUrl !== 'function') {
    console.warn('[batch] 非法网站过滤器未加载，跳过 URL 预检测');
    return { blocked: false };
  }
  return filter.evaluateUrl(url, { sourceDomain });
}

function getIllegalSiteBlockMessage(check) {
  if (!check || !check.blocked) return '';
  return check.reason || '非法网站拦截：命中赌博/色情规则';
}

function normalizeEncoding(arrayBuffer) {
  const bytes = new Uint8Array(arrayBuffer);
  const len = bytes.length;

  // UTF-16 LE BOM: FF FE
  if (len >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    return new TextDecoder('utf-16le').decode(bytes.slice(2));
  }
  // UTF-16 BE BOM: FE FF
  if (len >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    return new TextDecoder('utf-16be').decode(bytes.slice(2));
  }
  // UTF-8 BOM: EF BB BF（已在 TextDecoder 自动跳过，但保险起见再剥一层）
  if (len >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return new TextDecoder('utf-8').decode(bytes.slice(3));
  }
  // 尝试检测 UTF-16 LE（无 BOM，但数据特征为每个 ASCII 后跟 00）
  if (len >= 4 && bytes[1] === 0x00 && bytes[3] === 0x00) {
    return new TextDecoder('utf-16le').decode(bytes);
  }

  // 检测 GBK/GB2312 编码：中文 GBK 双字节范围 0x81-0xFE
  let hasGBKSignature = false;
  for (let i = 0; i < len - 1; i++) {
    const b = bytes[i];
    if (b >= 0x81 && b <= 0xfe) {
      hasGBKSignature = true;
      break;
    }
  }

  // 优先尝试 UTF-8 解码（现代标准）
  const utf8Text = new TextDecoder('utf-8').decode(bytes);

  // 如果 UTF-8 解码后仍包含乱码特征（连续问号或方框），尝试 GBK
  if (hasGBKSignature && (utf8Text.includes('�') || utf8Text.includes('???') || /[\x00-\x08\x0B\x0C\x0E-\x1F]/.test(utf8Text.slice(0, 100)))) {
    try {
      // 使用 GBK/GB2312/GB18030 解码
      const gbkText = new TextDecoder('gbk').decode(bytes);
      // 验证 GBK 解码结果是否包含有效中文（GBK 中常用汉字在 0xB0-0xF7 范围）
      const validChineseCount = (gbkText.match(/[\u4e00-\u9fa5]/g) || []).length;
      if (validChineseCount > 0) {
        return gbkText;
      }
    } catch (e) {
      // GBK 解码失败，回退到 UTF-8
    }
  }

  return utf8Text;
}

function isLikelyUrlCandidate(str) {
  if (!str || typeof str !== 'string') return false;
  const s = str.trim();
  if (/^\d+$/.test(s)) return false; // 纯数字（如评分、序号、AS值）绝非 URL
  if (/^https?:\/\/[a-z0-9]/i.test(s)) return true;
  if (/^www\.[a-z0-9-]+\.[a-z]{2,}/i.test(s)) return true;
  if (/^[a-z0-9-]+\.[a-z]{2,}\/[^\s]*$/i.test(s)) return true;
  return false;
}

function detectCsvColumns(lines) {
  if (!lines || lines.length === 0) return { colUrl: -1, colDomain: -1, startRowIndex: 0 };

  const firstRow = parseCSVLine(lines[0]);
  const sampleRows = lines.slice(1, 20).map(parseCSVLine);

  // 1. 判断第一行是否是纯数据（无表头模式）
  const isFirstRowData = firstRow.some((val) => isLikelyUrlCandidate(val));

  // 常见 URL 表头精确别名（避免把"页面AS"等复合列名误判为URL列）
  const exactUrlKeywords = [
    '原url', 'url', 'target url', 'target_url', 'target', 'referring page url',
    'referring page', 'source url', 'source_url', 'page url', 'page_url',
    'link', 'links', 'website', 'webpage', 'href', 'backlink', 'backlinks',
    '网址', '链接', '外链', '目标页面', '目标地址', '原网址', '目标url', '页面地址',
    'url地址', '页面url', '外链url', '文章链接', '文章url'
  ];

  // 常见域名表头精确别名
  const exactDomainKeywords = [
    'url对应域名', '来源域名', 'sourcedomain', 'source domain', 'domain', 'domains',
    'host', 'hostname', 'target domain', '域名', '主域', '网站域名', '来源主域'
  ];

  let colUrl = -1;
  let colDomain = -1;
  let startRowIndex = 1;

  if (!isFirstRowData) {
    // 优先：精确匹配表头别名
    colUrl = firstRow.findIndex((h) => {
      const clean = String(h || '').trim().toLowerCase().replace(/[\s_\-]+/g, '');
      return exactUrlKeywords.some((k) => clean === k.replace(/[\s_\-]+/g, ''));
    });

    colDomain = firstRow.findIndex((h) => {
      const clean = String(h || '').trim().toLowerCase().replace(/[\s_\-]+/g, '');
      return exactDomainKeywords.some((k) => clean === k.replace(/[\s_\-]+/g, ''));
    });
  } else {
    // 第一行就是数据行
    startRowIndex = 0;
  }

  // 如果表头没找到，或者第一行就是数据：通过内容采样（Content Sniffing）寻找 URL 列
  if (colUrl === -1) {
    const rowsToInspect = isFirstRowData ? [firstRow, ...sampleRows] : (sampleRows.length > 0 ? sampleRows : [firstRow]);
    const maxCols = Math.max(...rowsToInspect.map((r) => r.length), 0);
    const colScore = new Array(maxCols).fill(0);

    rowsToInspect.forEach((row) => {
      row.forEach((cell, idx) => {
        if (isLikelyUrlCandidate(cell)) {
          colScore[idx]++;
        }
      });
    });

    let bestCol = -1;
    let maxHits = 0;
    colScore.forEach((hits, idx) => {
      if (hits > maxHits) {
        maxHits = hits;
        bestCol = idx;
      }
    });

    if (bestCol >= 0 && maxHits >= 1) {
      colUrl = bestCol;
    }
  }

  return { colUrl, colDomain, startRowIndex };
}

function parseCSV(raw, fileNameParam, appendMode = false) {
  const text = normalizeEncoding(raw);
  const lines = text.split(/\r?\n/).filter((line) => line.trim());
  if (lines.length < 1) {
    alert('CSV 文件内容为空或格式错误');
    return;
  }

  const { colUrl, colDomain, startRowIndex } = detectCsvColumns(lines);

  if (colUrl === -1) {
    alert('无法在上传的文件中找到有效的 URL 列。\n\n系统支持任意常见列名（如 URL、Link、Target URL、原URL、网址 等），也支持无表头的纯网址列表，请确保文件内包含有效网页链接。');
    resetFile();
    return;
  }

  let validCount = 0;
  let invalidCount = 0;
  let illegalCount = 0;
  if (!appendMode) {
    parsedUrls = [];
    uploadedBlogLists = [];
    urlPreviewBody.innerHTML = '';
  }
  const listUrls = [];

  for (let i = startRowIndex; i < lines.length; i++) {
    const row = parseCSVLine(lines[i]);
    let url = (row[colUrl] || '').trim();
    let sourceDomain = colDomain >= 0 ? (row[colDomain] || '').trim() : '';

    if (!url) {
      invalidCount++;
      continue;
    }

    if (!/^https?:\/\//i.test(url)) {
      url = 'https://' + url;
    }

    if (!isValidUrl(url)) {
      invalidCount++;
      continue;
    }

    if (!sourceDomain) {
      try {
        sourceDomain = new URL(url).hostname;
      } catch (_) {
        sourceDomain = '';
      }
    }

    const illegalCheck = evaluateIllegalSiteForBatchItem(url, sourceDomain);
    if (illegalCheck.blocked) {
      illegalCount++;
    }

    parsedUrls.push({
      originalIndex: parsedUrls.length,
      url,
      sourceDomain,
      illegalCheck: illegalCheck.blocked ? illegalCheck : null,
      originalRow: row  // 保存原始行数据，用于导出时保持格式
    });
    listUrls.push({ ...parsedUrls[parsedUrls.length - 1], originalIndex: listUrls.length });
    validCount++;

    const tr = document.createElement('tr');
    tr.dataset.url = url;
    if (illegalCheck.blocked) {
      tr.classList.add('illegal');
      tr.title = getIllegalSiteBlockMessage(illegalCheck);
    }
    tr.innerHTML = `<td>${parsedUrls.length}</td><td>${escapeHtml(sourceDomain || url)}</td><td>${escapeHtml(url)}</td>`;
    urlPreviewBody.appendChild(tr);
  }

  // 检测重复
  const seenUrls = new Set();
  let duplicateCount = 0;
  urlPreviewBody.querySelectorAll('tr').forEach((tr) => {
    const url = tr.dataset.url;
    if (seenUrls.has(url)) {
      tr.classList.add('duplicate');
      duplicateCount++;
    }
    seenUrls.add(url);
  });

  if (listUrls.length > 0) {
    uploadedBlogLists.push({
      id: `${Date.now()}_${Math.random().toString(16).slice(2, 8)}`,
      fileName: fileNameParam || 'uploaded.csv',
      urls: listUrls
    });
  }

  urlPreview.classList.add('visible');
  fileName.textContent = fileNameParam || '已上传文件';
  fileInfo.classList.add('visible');
  uploadZone.classList.add('has-file');
  fileCount.textContent = `共 ${validCount} 条 URL`;
  if (invalidCount > 0) fileCount.textContent += `（跳过 ${invalidCount} 条无效）`;
  if (illegalCount > 0) fileCount.textContent += `（非法拦截 ${illegalCount} 条）`;
  if (duplicateCount > 0) {
    fileCount.textContent += `（发现 ${duplicateCount} 条重复）`;
    document.getElementById('duplicateCount').textContent = `⚠️ ${duplicateCount} 条重复`;
  }
  updateCostHint(parsedUrls.filter((item) => !(item.illegalCheck && item.illegalCheck.blocked)).length);
  startBtn.disabled = parsedUrls.length === 0;
}

function parseCSVLine(line) {
  const result = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (char === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += char;
    }
  }
  result.push(current.trim());
  return result;
}

function resetFile() {
  fileInput.value = '';
  fileInfo.classList.remove('visible');
  uploadZone.classList.remove('has-file');
  urlPreview.classList.remove('visible');
  urlPreviewBody.innerHTML = '';
  parsedUrls = [];
  uploadedBlogLists = [];
  startBtn.disabled = true;
  fileCount.textContent = '';
  document.getElementById('duplicateCount').textContent = '';
  updateCostHint(0);
  updateActionBadge('');
  document.title = '批量自动化 · SitePassport';
}

// ==================== 批量处理核心 ====================
function updateCostHint(count) {
  updateAiUsageSummary();
  if (count === 0) {
    costHint.textContent = '';
    return;
  }
  const profileCount = Math.max(1, getSelectedProfiles().length);
  const listCount = Math.max(1, uploadedBlogLists.length);
  costHint.textContent = `预计调用：${profileCount} 个站点 x ${listCount} 个 CSV 列表，共 ${getEstimatedAiCallCount()} 次 AI 生成`;
}

async function startBatchMatrix() {
  await loadAiConfig();
  if (!hasAiApiKey()) {
    alert('请先在设置页面配置 AI API Key');
    return;
  }
  if (parsedUrls.length === 0 || uploadedBlogLists.length === 0) {
    alert('Please upload valid CSV files first');
    return;
  }

  const profiles = getSelectedProfiles();
  if (profiles.length === 0) {
    alert('Please select at least one site profile');
    return;
  }

  runQueue = [];
  profiles.forEach((profile) => {
    uploadedBlogLists.forEach((list) => {
      runQueue.push({
        profile: { ...profile },
        list: {
          id: list.id,
          fileName: list.fileName,
          urls: list.urls.map((item, index) => ({ ...item, originalIndex: index }))
        }
      });
    });
  });
  runQueueIndex = 0;
  multiRunSummaries = [];
  matrixResults = [];
  await startNextQueuedRun();
}

async function startNextQueuedRun() {
  if (runQueueIndex >= runQueue.length) {
    setStatus('completed');
    updateUI();
    return;
  }

  const run = runQueue[runQueueIndex++];
  await startBatchRun(run);
}

function renderCurrentRunPreview() {
  urlPreviewBody.innerHTML = '';
  parsedUrls.forEach((item, index) => {
    const tr = document.createElement('tr');
    tr.dataset.url = item.url;
    if (item.illegalCheck && item.illegalCheck.blocked) {
      tr.classList.add('illegal');
      tr.title = getIllegalSiteBlockMessage(item.illegalCheck);
    }
    tr.innerHTML = `<td>${index + 1}</td><td>${escapeHtml(item.sourceDomain || item.url)}</td><td>${escapeHtml(item.url)}</td>`;
    urlPreviewBody.appendChild(tr);
  });
  urlPreview.classList.add('visible');
  if (fileName) {
    fileName.textContent = `${currentRunProfile ? currentRunProfile.name : 'Site'} / ${currentRunListName || 'CSV'}`;
  }
}

async function startBatchRun(run) {
  currentRunProfile = run.profile;
  currentRunListName = run.list.fileName;
  parsedUrls = run.list.urls.map((item, index) => ({ ...item, originalIndex: index }));
  renderCurrentRunPreview();

  await new Promise((resolve) => {
    chrome.storage.local.remove(['batchCtx', 'batchSubmitCtx'], resolve);
  });

  await chrome.storage.local.set({ [AUTO_COMMENT_ENABLED_STORAGE_KEY]: true });
  await saveBatchTaskSettings();

  batchId = generateUUID();
  totalCount = parsedUrls.length;
  successCount = 0;
  failCount = 0;
  skippedCount = 0;
  noCommentBoxCount = 0;
  manualRequiredCount = 0;
  blockedIllegalCount = 0;
  pendingCount = totalCount;
  currentIndex = 0;
  localResults = [];
  status = 'running';
  isTerminated = false;

  setStatus('running');
  updateUI();
  updateStatsUI();

  openNextTabSync();
}

async function startBatch() {
  await startBatchMatrix();
}

// 保存批量任务设置到 storage.local
async function saveBatchTaskSettings() {
  return new Promise((resolve) => {
    const settings = {
      autoGenerate: batchAutoGenerate.checked,
      autoSubmit: batchAutoSubmit.checked,
      profileId: currentRunProfile ? currentRunProfile.id : DEFAULT_PROFILE_ID,
      savedAt: Date.now()
    };
    const urls = parsedUrls.map(item => item.url);

    chrome.storage.local.set({
      [BATCH_SETTINGS_KEY]: settings,
      [BATCH_URLS_KEY]: urls
    }, () => {
      console.log('[batch] 批量任务设置已保存:', settings, 'URL 数量:', urls.length);
      resolve();
    });
  });
}

// 清除批量任务设置
async function clearBatchTaskSettings() {
  return new Promise((resolve) => {
    chrome.storage.local.remove([BATCH_SETTINGS_KEY, BATCH_URLS_KEY], () => {
      console.log('[batch] 批量任务设置已清除');
      resolve();
    });
  });
}

// 终止标志：stopBatch 后保持 results 但不再处理
let isTerminated = false;

async function stopBatch() {
  // 停止继续打开新标签页
  isTerminated = true;
  setStatus('terminated');

  // 标记所有待处理的为未处理（可用于恢复）
  const terminatedCount = pendingCount;

  // 清空轮询和超时检查
  if (pollTimer) clearTimeout(pollTimer);
  stopTimeoutChecker();

  // 先把正在处理的标签页记为已终止，避免关闭回调把它当作待恢复项卡住。
  const activeEntries = Array.from(activeTabs.entries());
  for (const [tabId, info] of activeEntries) {
    if (!localResults.some((r) => r.originalIndex === info.urlIndex)) {
      const elapsed = Math.round((Date.now() - info.startTime) / 1000);
      handleTabResult(info.urlIndex, 'fail', null, '手动终止', elapsed, { suppressCompletion: true });
    }
  }

  // 关闭所有打开的标签页
  const tabIds = activeEntries.map(([tabId]) => tabId);
  activeTabs.clear();
  activeTabsByIndex.clear();
  tabsPendingConfirm.clear();
  tabsWaitingClose.clear();
  for (const tabId of tabIds) {
    try {
      await new Promise((resolve) => {
        chrome.tabs.remove(tabId, () => resolve());
      });
    } catch (_) {}
  }
  activeTabCount = 0;

  // 状态设为 terminated，用于显示保留的结果
  updateStatsUI();
  updateUI();

  // 显示终止提示
  console.log(`[batch] 已手动终止。共保留 ${localResults.length} 条结果（成功 ${successCount}，失败 ${failCount}），跳过 ${terminatedCount} 条未处理`);
}

// 恢复处理（从终止状态继续）
async function resumeBatch() {
  console.log('[resumeBatch] 开始恢复处理', { status, currentIndex, totalCount, successCount, failCount });

  if (status !== 'terminated') {
    console.log('[resumeBatch] 状态不是 terminated，不执行');
    return;
  }

  // 重置终止状态
  isTerminated = false;
  isOpeningTab = false;  // 重置锁，确保可以继续打开

  // 移除因"手动终止"而未实际完成的记录，允许重新开始时重试该条目
  const interrupted = localResults.filter((r) => r.errorMessage === '手动终止' && r.result === 'fail');
  if (interrupted.length > 0) {
    const interruptedIndices = new Set(interrupted.map((r) => r.originalIndex));
    localResults = localResults.filter((r) => !(r.errorMessage === '手动终止' && r.result === 'fail'));
    matrixResults = matrixResults.filter((r) => !(r.errorMessage === '手动终止' && r.result === 'fail'));
    failCount = Math.max(0, failCount - interrupted.length);
    interruptedIndices.forEach((idx) => clearPreviewRow(idx));
  }

  // 重置待处理计数（仅统计还未处理的）
  const processedCount = getProcessedCount();
  pendingCount = totalCount - processedCount;
  const processedIndices = new Set(localResults.map((r) => r.originalIndex));
  let nextIndex = currentIndex;
  while (nextIndex < totalCount && processedIndices.has(nextIndex)) {
    nextIndex++;
  }
  if (nextIndex >= totalCount) {
    const fallbackIndex = parsedUrls.findIndex((_, idx) => !processedIndices.has(idx));
    nextIndex = fallbackIndex === -1 ? totalCount : fallbackIndex;
  }
  currentIndex = nextIndex;

  console.log('[resumeBatch] 将要处理的 URL 索引范围:', currentIndex, '-', totalCount - 1);

  setStatus('running');
  updateUI();

  // 从断点继续打开标签页（固定为1）
  console.log('[resumeBatch] 将打开 1 个标签页');

  openNextTabSync();
}

function getStageLabel(stage) {
  return BATCH_STAGE_LABELS[stage] || stage || '处理中';
}

function updateTabStage(urlIndex, stage, detail = '') {
  const numericIndex = Number(urlIndex);
  const info = activeTabsByIndex.get(numericIndex);
  if (!info) return;

  info.stage = stage || 'unknown';
  info.stageDetail = detail || '';
  info.stageUpdatedAt = Date.now();
  console.log('[batch] 阶段更新:', {
    urlIndex: numericIndex,
    stage: info.stage,
    label: getStageLabel(info.stage),
    detail: info.stageDetail
  });
}

function getTimeoutErrorMessage(info) {
  const label = getStageLabel(info && info.stage);
  const detail = info && info.stageDetail ? `：${info.stageDetail}` : '';
  return `处理超时（当前阶段：${label}${detail}）`;
}

function isBenignBatchMessageClosureError(err) {
  const message = String((err && err.message) || err || '');
  return (
    message.includes('message channel closed') ||
    message.includes('back/forward cache') ||
    message.includes('Extension context invalidated')
  );
}

// 立即打开下一个标签页（从本地队列获取）
async function openNextTabSync() {
  console.log('[openNextTabSync] 调用', { isOpeningTab, status, isTerminated, currentIndex, totalCount });
  if (isOpeningTab) {
    console.log('[openNextTabSync] 跳过 - 正在打开中');
    return;
  }
  isOpeningTab = true;
  await openNextTab();
  isOpeningTab = false;
}

function findPreviousSuccessfulComment(url, profileId) {
  if (!url) return null;
  const targetProfile = profileId || (currentRunProfile ? currentRunProfile.id : DEFAULT_PROFILE_ID);

  // 1. 先查当前批次中已处理的结果（例如同一个 CSV 出现重复 URL）
  const inCurrent = localResults.find(
    (r) => r.url === url && r.result === 'success' && (r.profileId || DEFAULT_PROFILE_ID) === targetProfile
  );
  if (inCurrent) return inCurrent;

  // 2. 查历史运行记录
  if (Array.isArray(batchHistoryRuns)) {
    for (const run of batchHistoryRuns) {
      if ((run.profileId || DEFAULT_PROFILE_ID) === targetProfile && Array.isArray(run.results)) {
        const found = run.results.find((r) => r.url === url && r.result === 'success');
        if (found) return found;
      }
    }
  }

  return null;
}

async function openNextTab() {
  console.log('[openNextTab] 检查条件', { status, isTerminated, activeTabCount, currentIndex, totalCount });

  if (status !== 'running') {
    console.log('[openNextTab] 跳过 - 状态不是 running');
    return;
  }
  if (isTerminated) {
    console.log('[openNextTab] 跳过 - 已终止');
    return;
  }
  if (activeTabCount >= 1) {
    console.log('[openNextTab] 跳过 - 已有标签页在处理中');
    return;
  }
  if (currentIndex >= totalCount) {
    console.log('[openNextTab] 跳过 - 索引超出范围');
    return;
  }

  const urlIndex = currentIndex;
  const item = parsedUrls[urlIndex];
  const { url, sourceDomain } = item;
  console.log('[openNextTab] 准备打开标签页', { urlIndex, url });
  currentIndex++;

  const illegalCheck = item.illegalCheck || evaluateIllegalSiteForBatchItem(url, sourceDomain);
  if (illegalCheck.blocked) {
    console.warn('[batch] 命中非法网站规则，跳过打开标签页:', { urlIndex, url, illegalCheck });
    item.illegalCheck = illegalCheck;
    handleTabResult(urlIndex, 'blocked_illegal', null, getIllegalSiteBlockMessage(illegalCheck), 0);
    if (status === 'running' && currentIndex < totalCount) {
      setTimeout(openNextTabSync, 0);
    } else if (status === 'running' && activeTabCount === 0) {
      checkAllCompleted();
    }
    return;
  }

  // 2. 前置去重检测：检查该 URL 是否在历史或当前批次中已成功发送过
  const prevSuccess = findPreviousSuccessfulComment(url, currentRunProfile ? currentRunProfile.id : DEFAULT_PROFILE_ID);
  if (prevSuccess) {
    console.log('[batch] 该 URL 历史已成功评论，跳过打开标签页:', { urlIndex, url });
    handleTabResult(urlIndex, 'skipped', prevSuccess.aiContent || null, 'already_commented', 0, {}, prevSuccess.aiUsage || null);
    if (status === 'running' && currentIndex < totalCount) {
      setTimeout(openNextTabSync, 0);
    } else if (status === 'running' && activeTabCount === 0) {
      checkAllCompleted();
    }
    return;
  }

  try {
    chrome.tabs.create({ url, active: true }, (tab) => {
      activeTabCount++;
      const tabInfo = {
        urlIndex,
        startTime: Date.now(),
        stage: 'opening',
        stageDetail: '标签页已创建',
        stageUpdatedAt: Date.now()
      };
      activeTabs.set(tab.id, tabInfo);
      activeTabsByIndex.set(urlIndex, tabInfo);

      // 高亮预览表格中对应的行
      highlightPreviewRow(urlIndex, 'processing');

      startTimeoutChecker();
      updateStatsUI();

      // 监听标签页关闭
      const listener = (tabId, removeInfo) => {
        if (tabId === tab.id) {
          // 取 startTime（必须在删除前获取）
          const startTime = activeTabs.get(tab.id)?.startTime;
          activeTabs.delete(tab.id);
          activeTabsByIndex.delete(urlIndex);
          activeTabCount = Math.max(0, activeTabCount - 1);
          chrome.tabs.onRemoved.removeListener(listener);

          console.log('[batch] 标签页关闭:', { tabId, urlIndex, activeTabCount, status });

          // 检查是否已有结果（content.js 主动上报或超时处理过了），没有则记为手动关闭失败
          if (!localResults.some((r) => r.originalIndex === urlIndex)) {
            console.log('[batch] 标签关闭但无结果，记为失败:', urlIndex);
            const elapsed = startTime ? Math.round((Date.now() - startTime) / 1000) : null;
            handleTabResult(urlIndex, 'fail', null, '用户手动关闭', elapsed);
          } else {
            console.log('[batch] 标签关闭已有结果:', urlIndex);
            clearPreviewRow(urlIndex);
          }

          updateStatsUI();

          // 标签关闭后补充新标签
          if (status === 'running' && currentIndex < totalCount) {
            openNextTabSync();
          } else if (status === 'running' && activeTabCount === 0) {
            // 所有标签页都已关闭，检查是否全部完成
            const processedCount = getProcessedCount();
            console.log('[batch] 所有标签关闭，检查完成状态:', { processedCount, totalCount, activeTabCount });
            checkAllCompleted();
          }
        }
      };
      chrome.tabs.onRemoved.addListener(listener);

      // 等待 content script 就绪后再发送任务
      function sendWhenReady(tabId, retries = 0) {
        if (status !== 'running' || isTerminated || !activeTabs.has(tabId)) {
          console.log('[batch] sendWhenReady 停止重试：任务已停止或标签页不再活跃', { tabId, status, isTerminated });
          return;
        }
        updateTabStage(urlIndex, 'waiting_content_script', `第 ${retries + 1} 次检测`);
        if (retries > 20) {
          console.warn('[batch] content.js 就绪超时，放弃发送, tabId:', tabId);
          const info = activeTabs.get(tabId) || activeTabsByIndex.get(urlIndex);
          const elapsed = info ? Math.round((Date.now() - info.startTime) / 1000) : null;
          handleTabResult(urlIndex, 'fail', null, 'content.js 就绪超时（可能页面禁止扩展注入或加载过慢）', elapsed);
          try {
            chrome.tabs.remove(tabId, () => {});
          } catch (_) {}
          return;
        }
        chrome.tabs.sendMessage(tabId, { type: 'PING' }).then(() => {
          // content.js 已就绪，发送正式任务
          updateTabStage(urlIndex, 'dispatching', '发送 BATCH_HANDLE');
          console.log('[batch] content.js 已就绪，发送 BATCH_HANDLE → tabId:', tab.id, { batchId, urlIndex, url, time: new Date().toISOString() });
          chrome.tabs.sendMessage(tab.id, {
            type: 'BATCH_HANDLE',
            batchId,
            urlIndex,
            currentIndex: urlIndex + 1,
            totalCount,
            url,
            profileId: currentRunProfile ? currentRunProfile.id : DEFAULT_PROFILE_ID,
            profileSnapshot: currentRunProfile ? { ...currentRunProfile } : null
          }).then((response) => {
            console.log('[batch] 收到 content.js 响应:', response, 'tabId:', tab.id, 'tabsPendingConfirm:', [...tabsPendingConfirm.keys()], 'time:', new Date().toISOString());
            if (response && response.ok) {
              if (localResults.some((r) => r.originalIndex === urlIndex) || !activeTabs.has(tab.id)) {
                console.log('[batch] 结果已确认或标签已关闭，不再登记 tabsPendingConfirm:', { tabId: tab.id, urlIndex });
                return;
              }
              console.log('[batch] 记录 tabId', tab.id, '到 tabsPendingConfirm, 等待 BATCH_CONFIRMED...');
              tabsPendingConfirm.set(tab.id, { urlIndex });
              tabsWaitingClose.add(tab.id);
            } else {
              console.warn('[batch] content.js 响应 ok=false 或无响应:', response);
            }
          }).catch((err) => {
            console.warn('[batch] sendMessage BATCH_HANDLE 发送失败:', err.message || err, 'tabId:', tab.id);
            if (isBenignBatchMessageClosureError(err)) {
              console.log('[batch] BATCH_HANDLE 通道被页面生命周期关闭，等待 content 最终上报或全局超时:', {
                tabId: tab.id,
                urlIndex
              });
              return;
            }
            // 发送失败时，如果尚未记录结果，则记为失败
            if (!localResults.some((r) => r.originalIndex === urlIndex)) {
              console.log('[batch] sendMessage 失败但无结果记录，记为失败');
              handleTabResult(urlIndex, 'fail', null, '消息发送失败：' + (err.message || '标签页可能已关闭'));
            }
          });
        }).catch(() => {
          // content.js 还没注入，500ms 后重试
          setTimeout(() => sendWhenReady(tabId, retries + 1), 500);
        });
      }
      sendWhenReady(tab.id);
    });
  } catch (e) {
    console.error('[batch] openNextTab 错误:', e);
    // 出错时继续下一个
    if (currentIndex < totalCount) {
      setTimeout(openNextTabSync, 1000);
    }
  }
}

// 处理标签页结果
// elapsed 可选，外部已知的耗时直接传入（如手动关闭时），否则从 activeTabsByIndex 计算
function handleTabResult(urlIndex, result, aiContent, errorMessage, forcedElapsed, options = {}, aiUsage = null) {
  console.log('[batch] handleTabResult 被调用:', { urlIndex, result, aiContentLen: aiContent ? aiContent.length : 0, aiUsage, errorMessage });
  const item = parsedUrls[urlIndex];
  if (!item) {
    console.log('[batch] handleTabResult: item 不存在, urlIndex=', urlIndex);
    return;
  }

  // 避免重复处理
  if (localResults.some((r) => r.originalIndex === urlIndex)) {
    console.log('[batch] handleTabResult: 重复调用, urlIndex=', urlIndex);
    return;
  }

  let elapsed = forcedElapsed !== undefined ? forcedElapsed : null;
  if (elapsed === null) {
    const tabInfo = activeTabsByIndex.get(urlIndex);
    elapsed = tabInfo ? Math.round((Date.now() - tabInfo.startTime) / 1000) : null;
  }

  const resultEntry = {
    batchId,
    originalIndex: urlIndex,
    url: item.url,
    sourceDomain: item.sourceDomain || '',
    profileId: currentRunProfile ? currentRunProfile.id : DEFAULT_PROFILE_ID,
    profileName: currentRunProfile ? currentRunProfile.name : '',
    listName: currentRunListName,
    result: result,
    aiContent: aiContent || null,
    aiUsage: aiUsage || null,
    errorMessage: errorMessage || null,
    timestamp: Date.now(),
    elapsed,
    originalRow: item.originalRow || null  // 保存原始行数据用于导出
  };

  localResults.push(resultEntry);
  matrixResults.push(resultEntry);

  if (result === 'success') {
    successCount++;
    highlightPreviewRow(urlIndex, 'success');
  } else if (result === 'skipped') {
    skippedCount++;
    skippedIndices.add(urlIndex);
    highlightPreviewRow(urlIndex, 'skipped');
  } else if (result === 'no_comment_box') {
    noCommentBoxCount++;
    highlightPreviewRow(urlIndex, 'no_comment_box');
  } else if (result === 'manual_required') {
    manualRequiredCount++;
    highlightPreviewRow(urlIndex, 'manual_required');
  } else if (result === 'blocked_illegal') {
    blockedIllegalCount++;
    highlightPreviewRow(urlIndex, 'blocked_illegal');
  } else {
    failCount++;
    highlightPreviewRow(urlIndex, 'fail');
  }

  pendingCount = totalCount - getProcessedCount();
  updateStatsUI();
  renderStats();

  // 保存到本地存储
  saveLocalResults();

  // 检查是否全部完成（成功 + 失败 + 已跳过 + 无评论框 >= 总数）
  const processedCount = getProcessedCount();
  console.log('[batch] handleTabResult 完成检查:', {
    urlIndex,
    result,
    successCount,
    failCount,
    skippedCount,
    manualRequiredCount,
    blockedIllegalCount,
    processedCount,
    totalCount,
    shouldComplete: processedCount >= totalCount
  });
  checkAllCompleted(options);
}

// background 通知：结果已落盘，可以安全关闭标签页了
function handleTabConfirmed(urlIndex, result, aiContent, errorMessage, aiUsage) {
  console.log('[batch] handleTabConfirmed >>>', { urlIndex, result, aiContentLen: aiContent ? aiContent.length : 0, aiUsage, errorMessage, tabsPendingConfirmBefore: [...tabsPendingConfirm.entries()] });

  // 如果已经记录过结果（标签页可能已被 onRemoved 提前关闭清理），跳过 handleTabResult
  if (localResults.some((r) => r.originalIndex === urlIndex)) {
    console.log('[batch] handleTabConfirmed: urlIndex', urlIndex, '已有结果，可能是标签页提前关闭，无需重复处理');
    checkAllCompleted();
  } else {
    // 处理结果（更新 UI、写入 storage）
    handleTabResult(urlIndex, result, aiContent, errorMessage, undefined, {}, aiUsage);
  }

  // 查找并关闭标签页（如果还在的话）
  let closedTab = false;
  for (const [tabId, info] of tabsPendingConfirm) {
    if (info.urlIndex === urlIndex) {
      console.log('[batch] 关闭 tabId:', tabId, 'urlIndex:', urlIndex);
      tabsPendingConfirm.delete(tabId);
      tabsWaitingClose.delete(tabId);
      closedTab = true;
      chrome.tabs.remove(tabId, () => {});
      break;
    }
  }

  if (!closedTab) {
    for (const [tabId, info] of activeTabs) {
      if (info.urlIndex === urlIndex) {
        console.log('[batch] tabsPendingConfirm 未登记，按 activeTabs 关闭 tabId:', tabId, 'urlIndex:', urlIndex);
        chrome.tabs.remove(tabId, () => {});
        break;
      }
    }
  }

  // 找不到对应的 tabId 说明已经关闭了（用户手动关或超时自动关），无需处理
  console.log('[batch] handleTabConfirmed <<<');
}

function getProcessedCount() {
  return successCount + failCount + skippedCount + noCommentBoxCount + manualRequiredCount + blockedIllegalCount;
}

function checkAllCompleted(options = {}) {
  const processedCount = getProcessedCount();
  const shouldComplete = !options.suppressCompletion &&
    status === 'running' &&
    totalCount > 0 &&
    processedCount >= totalCount;

  console.log('[batch] checkAllCompleted:', {
    processedCount,
    totalCount,
    activeTabCount,
    status,
    shouldComplete
  });

  if (shouldComplete) {
    onAllCompleted();
  }
}

function countResults(results, resultType) {
  return results.filter((item) => item.result === resultType).length;
}

function normalizeHistoryRun(run) {
  const source = run && typeof run === 'object' ? run : {};
  const results = Array.isArray(source.results) ? source.results : [];
  const normalizedResults = results.map((item, index) => ({
    ...item,
    batchId: item.batchId || source.batchId || '',
    originalIndex: item.originalIndex !== undefined ? item.originalIndex : index,
    profileId: item.profileId || source.profileId || DEFAULT_PROFILE_ID,
    profileName: item.profileName || source.profileName || '',
    listName: item.listName || source.listName || '',
    timestamp: item.timestamp || source.finishedAt || Date.now()
  }));
  const total = Number(source.totalCount || normalizedResults.length || 0);
  const success = Number(source.successCount ?? countResults(normalizedResults, 'success'));
  const skipped = Number(source.skippedCount ?? countResults(normalizedResults, 'skipped'));
  const fail = Number(source.failCount ?? countResults(normalizedResults, 'fail'));
  const noCommentBox = Number(source.noCommentBoxCount ?? countResults(normalizedResults, 'no_comment_box'));
  const manualRequired = Number(source.manualRequiredCount ?? countResults(normalizedResults, 'manual_required'));
  const blockedIllegal = Number(source.blockedIllegalCount ?? countResults(normalizedResults, 'blocked_illegal'));
  const finishedAt = Number(source.finishedAt || source.savedAt || Date.now());
  const batchKey = [
    source.batchId || '',
    source.profileId || DEFAULT_PROFILE_ID,
    source.listName || '',
    finishedAt
  ].join('|');

  return {
    id: String(source.id || batchKey),
    batchId: String(source.batchId || ''),
    profileId: String(source.profileId || DEFAULT_PROFILE_ID),
    profileName: String(source.profileName || source.profileId || 'Default site'),
    listName: String(source.listName || 'CSV'),
    totalCount: total,
    successCount: success,
    skippedCount: skipped,
    failCount: fail,
    noCommentBoxCount: noCommentBox,
    manualRequiredCount: manualRequired,
    blockedIllegalCount: blockedIllegal,
    finishedAt,
    results: normalizedResults.slice(-MAX_BATCH_HISTORY_RESULTS_PER_RUN)
  };
}

function buildCurrentHistoryRun() {
  const results = localResults.length > 0 ? localResults : getStatsResults();
  if (!results.length) return null;

  const profileId = currentRunProfile ? currentRunProfile.id : DEFAULT_PROFILE_ID;
  const profileName = currentRunProfile ? currentRunProfile.name : 'Default site';
  const listName = currentRunListName || 'CSV';
  const finishedAt = Date.now();
  const runId = [batchId || 'local', profileId, listName].join('|');

  return normalizeHistoryRun({
    id: runId,
    batchId: batchId || '',
    profileId,
    profileName,
    listName,
    totalCount: results.length,
    finishedAt,
    results: results.slice(-MAX_BATCH_HISTORY_RESULTS_PER_RUN)
  });
}

async function loadBatchHistory() {
  return new Promise((resolve) => {
    chrome.storage.local.get([BATCH_HISTORY_STORAGE_KEY, 'batchLocalResults'], (data) => {
      const storedRuns = Array.isArray(data[BATCH_HISTORY_STORAGE_KEY])
        ? data[BATCH_HISTORY_STORAGE_KEY].map(normalizeHistoryRun)
        : [];
      const shouldImportLegacy = !Array.isArray(data[BATCH_HISTORY_STORAGE_KEY]);
      const legacy = shouldImportLegacy && data.batchLocalResults && Array.isArray(data.batchLocalResults.results) && data.batchLocalResults.results.length > 0
        ? normalizeHistoryRun({
          id: [
            data.batchLocalResults.batchId || 'legacy',
            data.batchLocalResults.profileId || DEFAULT_PROFILE_ID,
            data.batchLocalResults.listName || 'CSV'
          ].join('|'),
          batchId: data.batchLocalResults.batchId || '',
          profileId: data.batchLocalResults.profileId || DEFAULT_PROFILE_ID,
          profileName: data.batchLocalResults.profileName || 'Default site',
          listName: data.batchLocalResults.listName || 'CSV',
          totalCount: data.batchLocalResults.totalCount || data.batchLocalResults.results.length,
          finishedAt: Date.now(),
          results: data.batchLocalResults.results
        })
        : null;

      batchHistoryRuns = storedRuns;
      if (legacy && !batchHistoryRuns.some((run) => run.id === legacy.id)) {
        batchHistoryRuns.unshift(legacy);
      }
      batchHistoryRuns = batchHistoryRuns.slice(0, MAX_BATCH_HISTORY_RUNS);
      renderHistory();
      resolve();
    });
  });
}

async function saveBatchHistoryRun() {
  const currentRun = buildCurrentHistoryRun();
  if (!currentRun) return;

  const data = await new Promise((resolve) => {
    chrome.storage.local.get([BATCH_HISTORY_STORAGE_KEY], (value) => resolve(value || {}));
  });
  const existingRuns = Array.isArray(data[BATCH_HISTORY_STORAGE_KEY])
    ? data[BATCH_HISTORY_STORAGE_KEY].map(normalizeHistoryRun)
    : [];
  const nextRuns = existingRuns.filter((run) => run.id !== currentRun.id);
  nextRuns.unshift(currentRun);
  batchHistoryRuns = nextRuns.slice(0, MAX_BATCH_HISTORY_RUNS);
  await new Promise((resolve) => {
    chrome.storage.local.set({ [BATCH_HISTORY_STORAGE_KEY]: batchHistoryRuns }, resolve);
  });
  renderHistory();
}

function queueSaveBatchHistoryRun() {
  batchHistorySavePromise = batchHistorySavePromise
    .catch(() => {})
    .then(() => saveBatchHistoryRun());
  return batchHistorySavePromise;
}

function renderHistory() {
  if (!historyTableBody || !historyEmpty) return;
  historyTableBody.innerHTML = '';
  const hasHistory = batchHistoryRuns.length > 0;
  historyEmpty.hidden = hasHistory;
  if (clearHistoryBtn) clearHistoryBtn.disabled = !hasHistory;

  for (const run of batchHistoryRuns) {
    const tr = document.createElement('tr');
    const failLikeCount = run.failCount + run.noCommentBoxCount + run.manualRequiredCount + run.blockedIllegalCount;
    tr.innerHTML = `
      <td style="white-space:nowrap;">${escapeHtml(formatTime(new Date(run.finishedAt)))}</td>
      <td title="${escapeHtml(run.profileName)}">${escapeHtml(run.profileName)}</td>
      <td title="${escapeHtml(run.listName)}">${escapeHtml(run.listName)}</td>
      <td>${run.totalCount}</td>
      <td style="color:#059669;font-weight:700;">${run.successCount}</td>
      <td style="color:#b45309;font-weight:700;">${run.skippedCount}</td>
      <td style="color:#dc2626;font-weight:700;">${failLikeCount}</td>
      <td><button class="btn btn-secondary" data-history-action="view" data-history-id="${escapeHtml(run.id)}" type="button" style="padding:5px 10px;font-size:12px;">查看</button></td>
    `;
    historyTableBody.appendChild(tr);
  }
}

function handleHistoryAction(event) {
  const button = event.target && event.target.closest('[data-history-action]');
  if (!button) return;
  const action = button.dataset.historyAction;
  const id = button.dataset.historyId;
  if (action === 'view') {
    viewHistoryRun(id);
  }
}

function viewHistoryRun(id) {
  const run = batchHistoryRuns.find((item) => item.id === id);
  if (!run) return;
  const normalizedRun = normalizeHistoryRun(run);
  batchId = normalizedRun.batchId || batchId;
  currentRunProfile = {
    id: normalizedRun.profileId,
    name: normalizedRun.profileName
  };
  currentRunListName = normalizedRun.listName;
  localResults = normalizedRun.results.slice();
  matrixResults = normalizedRun.results.slice();
  totalCount = normalizedRun.totalCount;
  successCount = normalizedRun.successCount;
  skippedCount = normalizedRun.skippedCount;
  failCount = normalizedRun.failCount;
  noCommentBoxCount = normalizedRun.noCommentBoxCount;
  manualRequiredCount = normalizedRun.manualRequiredCount;
  blockedIllegalCount = normalizedRun.blockedIllegalCount;
  pendingCount = 0;
  setStatus('idle');
  updateStatsUI();
  updateAiUsageSummary();
  renderStats();
  updateUI();
}

async function clearBatchHistory() {
  if (!batchHistoryRuns.length) return;
  const ok = confirm('确定清空所有历史发送结果吗？当前批次结果不会被删除。');
  if (!ok) return;
  batchHistoryRuns = [];
  await new Promise((resolve) => {
    chrome.storage.local.set({ [BATCH_HISTORY_STORAGE_KEY]: [] }, resolve);
  });
  renderHistory();
}

// 保存结果到本地存储
function saveLocalResults() {
  chrome.storage.local.set({
    batchLocalResults: {
      batchId,
      profileId: currentRunProfile ? currentRunProfile.id : DEFAULT_PROFILE_ID,
      profileName: currentRunProfile ? currentRunProfile.name : '',
      listName: currentRunListName,
      totalCount,
      results: getStatsResults().slice(-300) // 只保留最近300条
    }
  });
  queueSaveBatchHistoryRun().catch((err) => {
    console.warn('[batch] 历史发送结果保存失败:', err);
  });
}

// 全部完成
async function onAllCompleted() {
  console.log('[batch] onAllCompleted 被调用!');
  isTerminated = true;  // 防止继续打开新标签页
  setStatus('completed');
  stopTimeoutChecker();
  if (pollTimer) {
    clearTimeout(pollTimer);
    pollTimer = null;
  }

  // 关闭所有剩余标签页
  const tabIds = Array.from(activeTabs.keys());
  activeTabs.clear();
  activeTabsByIndex.clear();
  activeTabCount = 0;
  for (const tabId of tabIds) {
    try {
      chrome.tabs.remove(tabId, () => {});
    } catch (_) {}
  }

  updateAiUsageSummary();

  multiRunSummaries.push({
    batchId,
    profileId: currentRunProfile ? currentRunProfile.id : DEFAULT_PROFILE_ID,
    profileName: currentRunProfile ? currentRunProfile.name : '',
    listName: currentRunListName,
    totalCount,
    successCount,
    failCount,
    skippedCount,
    noCommentBoxCount,
    manualRequiredCount,
    blockedIllegalCount,
    finishedAt: Date.now()
  });

  await batchHistorySavePromise.catch(() => {});
  await saveBatchHistoryRun();

  if (runQueueIndex < runQueue.length) {
    updateStatsUI();
    updateUI();
    setTimeout(() => {
      startNextQueuedRun();
    }, 1000);
    return;
  }

  updateStatsUI();
  updateUI();
}

// 超时检测
function startTimeoutChecker() {
  if (timeoutCheckTimer) return;
  timeoutCheckTimer = setInterval(() => {
    if (status !== 'running') {
      stopTimeoutChecker();
      return;
    }
    checkTimeouts();
  }, TIMEOUT_CHECK_INTERVAL);
}

function stopTimeoutChecker() {
  if (timeoutCheckTimer) {
    clearInterval(timeoutCheckTimer);
    timeoutCheckTimer = null;
  }
}

async function checkTimeouts() {
  if (activeTabs.size === 0) {
    stopTimeoutChecker();
    return;
  }
  const now = Date.now();
  const toRemove = [];
  for (const [tabId, info] of activeTabs) {
    const elapsed = (now - info.startTime) / 1000;
    if (elapsed > timeoutSeconds) {
      toRemove.push({ tabId, urlIndex: info.urlIndex });
    }
  }
  for (const { tabId, urlIndex } of toRemove) {
    const info = activeTabs.get(tabId) || activeTabsByIndex.get(urlIndex);
    const elapsed = info ? Math.round((Date.now() - info.startTime) / 1000) : null;
    const errorMessage = getTimeoutErrorMessage(info);
    handleTabResult(urlIndex, 'fail', null, errorMessage, elapsed);
    activeTabs.delete(tabId);
    activeTabsByIndex.delete(urlIndex);
    try {
      await new Promise((resolve) => {
        chrome.tabs.remove(tabId, () => resolve());
      });
    } catch (_) {}
  }
}

// ==================== UI 更新 ====================
function setStatus(s) {
  status = s;
  statusBadge.textContent = {
    idle: '空闲',
    running: '运行中',
    completed: '已完成',
    terminated: '已终止'
  }[s] || s;
  statusBadge.className = 'status-badge ' + s;
}

function updateUI() {
  const isIdle = status === 'idle';
  const isRunning = status === 'running';
  const isCompleted = status === 'completed';
  const isTerminated = status === 'terminated';
  const hasStatsResults = getStatsResults().length > 0;

  // 开始按钮：空闲时可开始，终止时可重新开始
  startBtn.disabled = isRunning || isCompleted || parsedUrls.length === 0;
  // 终止状态下显示"重新开始"，正常空闲显示"开始批量处理"
  startBtn.textContent = isTerminated ? '▶ 重新开始' : '▶ 开始批量处理';

  stopBtn.disabled = isIdle || isTerminated || isCompleted;
  stopBtn.style.display = (isTerminated || isCompleted) ? 'none' : 'inline-flex';

  exportBtn.disabled = !hasStatsResults;
  clearBtn.disabled = isRunning;

  // 进度、实时日志、底部操作：终止状态保持显示
  progressSection.style.display = (isIdle) ? 'none' : 'block';
  footerActions.style.display = (isIdle && !hasStatsResults) ? 'none' : 'flex';

  // 统计面板：终止状态保持显示（显示已处理的结果）
  if (hasStatsResults) {
    statsPanel.classList.add('visible');
    renderStats();
  } else {
    statsPanel.classList.remove('visible');
    statsTableBody.innerHTML = '';
  }

  // 终止状态下可重新开始，将待处理计数恢复
  if (isTerminated) {
    pendingCount = totalCount - getProcessedCount();
    updateStatsUI();
  }
}

function updateActionBadge(text, color = '#e65f3c') {
  try {
    if (typeof chrome !== 'undefined' && chrome.action && typeof chrome.action.setBadgeText === 'function') {
      chrome.action.setBadgeText({ text: text ? String(text) : '' });
      if (text && typeof chrome.action.setBadgeBackgroundColor === 'function') {
        chrome.action.setBadgeBackgroundColor({ color });
      }
    }
  } catch (e) {
    console.warn('[batch] updateActionBadge error:', e);
  }
}

function updateStatsUI() {
  updateAiUsageSummary();
  const processed = getProcessedCount();
  const percent = totalCount > 0 ? Math.round((processed / totalCount) * 100) : 0;
  progressBar.style.width = percent + '%';
  progressText.textContent = `${processed}/${totalCount} (${percent}%)`;
  successCountEl.textContent = successCount;
  failCountEl.textContent = failCount;
  skippedCountEl.textContent = skippedCount;
  noCommentBoxCountEl.textContent = noCommentBoxCount;
  if (manualRequiredCountEl) manualRequiredCountEl.textContent = manualRequiredCount;
  pendingCountEl.textContent = pendingCount;

  if (status === 'running' && totalCount > 0) {
    document.title = `[${processed}/${totalCount} - ${percent}%] 批量自动化 · SitePassport`;
    updateActionBadge(`${processed}/${totalCount}`, '#e65f3c');
  } else if (status === 'stopped' || isTerminated) {
    document.title = `[已停止 ${processed}/${totalCount}] 批量自动化 · SitePassport`;
    updateActionBadge('', '#e65f3c');
  } else if (totalCount > 0 && processed >= totalCount) {
    document.title = `[完成 ${processed}/${totalCount}] 批量自动化 · SitePassport`;
    updateActionBadge('✓', '#10b981');
  } else {
    document.title = '批量自动化 · SitePassport';
    updateActionBadge('', '#e65f3c');
  }
}

// ==================== 导出 ====================
function exportResults() {
  const exportRows = getStatsResults();
  if (exportRows.length === 0) {
    alert('没有可导出的结果');
    return;
  }

  // 查找第一条有原始行数据的结果来确定导入格式
  const sampleResult = exportRows.find((r) => r.originalRow && r.originalRow.length > 0);
  if (!sampleResult) {
    alert('缺少导入数据，无法按原始格式导出');
    return;
  }

  const originalRowLen = getExportSourceColumnCount(sampleResult.originalRow);

  // 根据原始列数生成表头，保持与导入格式一致，后附详细执行结果与指标
  const originalHeaders = [];
  for (let i = 0; i < originalRowLen; i++) {
    if (i === 0) originalHeaders.push('页面AS');
    else if (i === 1) originalHeaders.push('原URL');
    else if (i === 2) originalHeaders.push('URL对应域名');
    else if (i === 3) originalHeaders.push('目标域名');
    else if (i === 4) originalHeaders.push('类型');
    else if (i === 5) originalHeaders.push('外部链接数量');
    else originalHeaders.push(`列${i + 1}`);
  }
  const header = [
    'Site',
    ...originalHeaders,
    '运行结果',
    '详细状态',
    '错误信息',
    '耗时(秒)',
    'AI生成内容',
    '执行时间'
  ].join(',');

  const escape = (val) => {
    if (val == null) return '';
    const str = String(val);
    if (str.includes('"') || str.includes(',') || str.includes('\n') || str.includes('\r')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const rows = exportRows.map((r) => {
    // 基础列：页面AS=原序号-1，其他列从原始数据中取
    const baseCols = [];
    for (let i = 0; i < originalRowLen; i++) {
      baseCols.push(escape(r.originalRow[i] || ''));
    }
    const runResult = getExportRunResult(r.result);
    const detailStatus = getResultText(r.result);
    const errorMsg = escape(r.errorMessage || '');
    const elapsedSecs = r.elapsed != null ? `${r.elapsed}s` : '';
    const aiText = escape(r.aiContent || '');
    const timeStr = r.timestamp ? formatTime(new Date(r.timestamp)) : '';

    return [
      escape(r.profileName || r.profileId || ''),
      ...baseCols,
      runResult,
      escape(detailStatus),
      errorMsg,
      escape(elapsedSecs),
      aiText,
      escape(timeStr)
    ].join(',');
  });

  const csv = [header, ...rows].join('\n');
  const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `batch_result_${batchId}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function getExportSourceColumnCount(originalRow) {
  let len = originalRow.length;
  if (len <= 0) return 0;

  const exportTailHeaders = new Set(['运行结果', '详细状态', '错误信息', '耗时(秒)', '耗时', 'AI生成内容', 'AI评论文案', '执行时间']);
  const knownResultValues = new Set(['√', '×', '需手动处理', '成功', '失败', '非法站点，已拦截', '已存在', '无评论框', 'already_commented']);

  while (len > 0) {
    const val = String(originalRow[len - 1] || '').trim();
    if (exportTailHeaders.has(val) || knownResultValues.has(val) || /^(\d+s|\d+:\d+:\d+)$/.test(val)) {
      len--;
    } else {
      break;
    }
  }

  return len;
}

function getExportRunResult(result) {
  if (result === 'success' || result === 'skipped') return '√';
  if (result === 'manual_required') return '需手动处理';
  if (result === 'blocked_illegal') return '非法站点，已拦截';
  return '×';
}

function clearBatch() {
  resetFile();
  batchId = null;
  totalCount = successCount = failCount = skippedCount = noCommentBoxCount = manualRequiredCount = blockedIllegalCount = pendingCount = 0;
  currentIndex = 0;
  localResults = [];
  runQueue = [];
  runQueueIndex = 0;
  currentRunProfile = null;
  currentRunListName = '';
  multiRunSummaries = [];
  matrixResults = [];
  activeTabs.clear();
  activeTabsByIndex.clear();
  tabsPendingConfirm.clear();
  tabsWaitingClose.clear();
  isTerminated = false;
  isOpeningTab = false;
  statsTableBody.innerHTML = '';
  statsTotal.textContent = '0';
  statsSuccess.textContent = '0';
  statsSkipped.textContent = '0';
  if (statsManualRequired) statsManualRequired.textContent = '0';
  statsNoCommentBox.textContent = '0';
  statsFail.textContent = '0';
  statsRate.textContent = '—';
  statsPanel.classList.remove('visible');
  filterDomain.innerHTML = '<option value="all">全部域名</option>';
  filterResult.value = 'all';
  filterTimeRange.value = 'all';
  filterKeyword.value = '';
  setStatus('idle');
  updateAiUsageSummary();
  updateUI();
  chrome.storage.local.remove(['batchLocalResults', BATCH_SETTINGS_KEY, BATCH_URLS_KEY, 'batchCtx', 'batchSubmitCtx']);
}

// ==================== 统计面板 ====================

// 从 parsedUrls 找到对应行（用 data-url 属性查找）
function findPreviewRowByIndex(urlIndex) {
  const { url } = parsedUrls[urlIndex] || {};
  if (!url) return null;
  const rows = urlPreviewBody.querySelectorAll('tr');
  for (const row of rows) {
    if (row.dataset.url === url) return row;
  }
  return null;
}

function highlightPreviewRow(urlIndex, state) {
  const row = findPreviewRowByIndex(urlIndex);
  if (!row) return;
  row.classList.remove('url-processing', 'url-done-success', 'url-done-fail', 'url-done-skipped', 'url-done-blocked');
  if (state === 'processing') row.classList.add('url-processing');
  else if (state === 'success') row.classList.add('url-done-success');
  else if (state === 'fail') row.classList.add('url-done-fail');
  else if (state === 'skipped' || state === 'manual_required') row.classList.add('url-done-skipped');
  else if (state === 'blocked_illegal') row.classList.add('url-done-blocked');
}

function clearPreviewRow(urlIndex) {
  highlightPreviewRow(urlIndex, null);
}

function buildDomainOptions() {
  const domainMap = new Map();
  const results = getStatsResults();
  for (const r of results) {
    const domain = extractDomain(r.url);
    if (domain) domainMap.set(domain, (domainMap.get(domain) || 0) + 1);
  }
  const select = filterDomain;
  // 保留第一项 "全部域名"
  select.innerHTML = '<option value="all">全部域名</option>';
  for (const [domain, count] of [...domainMap.entries()].sort((a, b) => b[1] - a[1])) {
    const opt = document.createElement('option');
    opt.value = domain;
    opt.textContent = `${domain} (${count})`;
    select.appendChild(opt);
  }
}

function getStatsResults() {
  return matrixResults.length > 0 ? matrixResults : localResults;
}

function extractDomain(url) {
  try {
    return new URL(url).hostname;
  } catch {
    return '';
  }
}

function filterTimeBucket(elapsedSecs) {
  const sel = filterTimeRange.value;
  if (sel === 'all') return true;
  if (elapsedSecs == null) return sel === '60+';
  if (sel === '0-5') return elapsedSecs <= 5;
  if (sel === '5-15') return elapsedSecs > 5 && elapsedSecs <= 15;
  if (sel === '15-30') return elapsedSecs > 15 && elapsedSecs <= 30;
  if (sel === '30-60') return elapsedSecs > 30 && elapsedSecs <= 60;
  if (sel === '60+') return elapsedSecs > 60;
  return true;
}

function renderStats() {
  const statsResults = getStatsResults();
  if (statsResults.length === 0) {
    statsPanel.classList.remove('visible');
    return;
  }
  statsPanel.classList.add('visible');

  const total = statsResults.length;
  const success = statsResults.filter((r) => r.result === 'success').length;
  const skipped = statsResults.filter((r) => r.result === 'skipped').length;
  const fail = statsResults.filter((r) => r.result === 'fail').length;
  const noCommentBox = statsResults.filter((r) => r.result === 'no_comment_box').length;
  const manualRequired = statsResults.filter((r) => r.result === 'manual_required').length;
  statsTotal.textContent = total;
  statsSuccess.textContent = success;
  statsSkipped.textContent = skipped;
  if (statsManualRequired) statsManualRequired.textContent = manualRequired;
  statsFail.textContent = fail;
  statsNoCommentBox.textContent = noCommentBox;
  // 成功率只统计本次新提交成功；“已存在”单独展示，不混入成功率。
  const successRate = total > 0 ? Math.round((success / total) * 100) : 0;
  statsRate.textContent = total > 0 ? `${successRate}%` : '—';

  buildDomainOptions();

  const resultFilter = filterResult.value;
  const domainFilter = filterDomain.value;
  const kw = filterKeyword.value.trim().toLowerCase();

  const filtered = statsResults.filter((r) => {
    if (resultFilter !== 'all' && r.result !== resultFilter) return false;
    if (domainFilter !== 'all' && extractDomain(r.url) !== domainFilter) return false;
    if (!filterTimeBucket(r.elapsed)) return false;
    if (kw) {
      const haystack = (r.url + ' ' + (r.profileName || '') + ' ' + (r.listName || '') + ' ' + (r.aiContent || '') + ' ' + (r.errorMessage || '')).toLowerCase();
      if (!haystack.includes(kw)) return false;
    }
    return true;
  });

  statsCountLabel.textContent = `显示 ${filtered.length} / ${total} 条`;

  // 渲染表格（只重建 DOM，不重新请求）
  statsTableBody.innerHTML = '';
  for (const [rowIndex, r] of filtered.entries()) {
    const tr = document.createElement('tr');
    tr.className = 'url-' + r.result;

    const elapsedStr = r.elapsed != null ? r.elapsed + 's' : '—';
    const timeStr = r.timestamp ? formatTime(new Date(r.timestamp)) : '—';
    const domain = extractDomain(r.url);
    const shortUrl = r.url.length > 40 ? r.url.substring(0, 37) + '…' : r.url;

    const aiCell = document.createElement('td');
    if (r.aiContent) {
      aiCell.className = 'ai-content-cell';
      aiCell.textContent = r.aiContent;
      aiCell.title = r.aiContent;
      aiCell.addEventListener('click', () => {
        aiCell.classList.toggle('expanded');
      });
    } else {
      aiCell.textContent = '—';
      aiCell.style.color = '#d1d5db';
    }

    tr.innerHTML = `
      <td style="color:#9ca3af;width:40px;text-align:center;">${rowIndex + 1}</td>
      <td style="max-width:140px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${escapeHtml(r.profileName || r.profileId || '')}">${escapeHtml(r.profileName || r.profileId || 'Default site')}</td>
      <td style="max-width:180px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${escapeHtml(r.url)}">${escapeHtml(shortUrl)}</td>
      <td><span class="result-badge ${r.result}">${getResultText(r.result)}</span></td>
    `;
    tr.className = `url-${r.result}`;

    const errCell = document.createElement('td');
    if (r.errorMessage) {
      errCell.className = 'error-cell';
      errCell.textContent = r.errorMessage;
      errCell.title = r.errorMessage;
    } else {
      errCell.textContent = '—';
      errCell.style.color = '#d1d5db';
    }
    tr.appendChild(errCell);
    tr.appendChild(aiCell);

    tr.innerHTML += `
      <td style="font-size:11px;color:#9ca3af;white-space:nowrap;">${elapsedStr}</td>
      <td style="font-size:11px;color:#9ca3af;white-space:nowrap;">${timeStr}</td>
    `;

    statsTableBody.appendChild(tr);
  }

  // 滚动到最新
  statsTableWrap.scrollTop = 0;
}

// ==================== 表单处理函数 ====================

/**
 * 在指定表单中查找评论相关元素
 * @param {HTMLFormElement} form - 要搜索的表单元素
 * @returns {Object} 包含表单统计和评论 textarea 的对象
 */
function findCommentForm(form) {
  if (!form) {
    console.log('[batch] findCommentForm: 表单为空');
    return { success: false, missingFields: ['form not found'] };
  }

  console.log('[batch] findCommentForm 最终使用的表单:', {
    id: form.id,
    className: form.className,
    action: form.action
  });

  // ── 步骤1：统计表单中所有输入框（用于日志）───────────────
  const formAllInputs = Array.from(form.querySelectorAll('input'));
  const formTextareas = Array.from(form.querySelectorAll('textarea'));
  console.log('[batch] 表单中的 input 数量:', formAllInputs.length, 'textarea 数量:', formTextareas.length);
  console.log('[batch] 表单中所有 input:', formAllInputs.map(i => ({
    name: i.name, id: i.id, type: i.type, className: i.className,
    placeholder: i.placeholder, valueLen: (i.value || '').length
  })));

  // ── 步骤2：找评论 textarea ───────────────────────────────
  let commentTextarea = null;
  if (formTextareas.length > 0) {
    // 优先找有 comment 关键词的
    commentTextarea = formTextareas.find(ta => {
      const n = (ta.name || '').toLowerCase();
      const i = (ta.id || '').toLowerCase();
      return n.includes('comment') || i.includes('comment');
    }) || formTextareas[0];
  }
  if (!commentTextarea) {
    // 再从全局找并验证属于当前表单
    const ta = findLikelyCommentTextarea({ allowGenericFallback: true });
    if (ta && (ta.form === form || (ta.closest && ta.closest('form') === form))) {
      commentTextarea = ta;
    }
  }

  if (!commentTextarea) {
    console.log('[batch] 未找到评论 textarea!');
    return { success: false, missingFields: ['comment textarea not found'] };
  }

  return {
    success: true,
    form: form,
    commentTextarea: commentTextarea,
    formAllInputs: formAllInputs,
    formTextareas: formTextareas
  };
}

/**
 * 全局查找可能的评论 textarea
 * @param {Object} options - 选项
 * @param {boolean} options.allowGenericFallback - 是否允许通用回退
 * @returns {Element|null} 评论 textarea 元素
 */
function findLikelyCommentTextarea(options) {
  const allowGenericFallback = options && options.allowGenericFallback;
  const allTextareas = Array.from(document.querySelectorAll('textarea'));
  if (allTextareas.length === 0) return null;

  const commentTextareas = [];

  // 方法1: 通过标准的 WordPress/comment 选择器直接查找
  const standardSelectors = [
    '#comment',
    'textarea[name="comment"]',
    'textarea#comment',
    'textarea[id="comment"]',
    'textarea[name="comment_content"]',
    'textarea[id="comment_content"]',
    'textarea[name="comments"]',
    'textarea#comments'
  ];

  for (const selector of standardSelectors) {
    try {
      const ta = document.querySelector(selector);
      if (ta && !commentTextareas.includes(ta)) {
        commentTextareas.push(ta);
      }
    } catch (e) {
      // 忽略无效选择器
    }
  }

  // 方法2: 通过关键词匹配
  if (commentTextareas.length === 0) {
    allTextareas.forEach((ta) => {
      if (commentTextareas.includes(ta)) return;

      const name = (ta.name || '').toLowerCase();
      const id = (ta.id || '').toLowerCase();
      const placeholder = (ta.placeholder || '').toLowerCase();
      const ariaLabel = (ta.getAttribute('aria-label') || '').toLowerCase();
      const text = `${name} ${id} ${placeholder} ${ariaLabel}`;

      const keywords = [
        'comment', 'reply', 'message', 'review', 'feedback', 'opinion',
        '留言', '评论', '回复', '响应',
        'leave a comment', 'write a comment', 'post a comment',
        'cancel reply', 'enter your comment', 'type here'
      ];

      if (keywords.some((k) => text.includes(k))) {
        commentTextareas.push(ta);
      }
    });
  }

  // 通用回退：返回第一个 textarea
  if (commentTextareas.length === 0 && allowGenericFallback && allTextareas.length > 0) {
    return allTextareas[0];
  }

  return commentTextareas.length > 0 ? commentTextareas[0] : null;
}

// ==================== 工具函数 ====================
function generateUUID() {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function isValidUrl(str) {
  try {
    const url = new URL(str);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

function getResultText(result) {
  switch (result) {
    case 'success': return '成功';
    case 'skipped': return '已存在';
    case 'manual_required': return '需手动处理';
    case 'no_comment_box': return '无评论框';
    case 'blocked_illegal': return '非法拦截';
    case 'fail': return '失败';
    default: return result;
  }
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

function formatTime(date) {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return '—';
  const y = date.getFullYear();
  const mo = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  const h = String(date.getHours()).padStart(2, '0');
  const m = String(date.getMinutes()).padStart(2, '0');
  const s = String(date.getSeconds()).padStart(2, '0');
  return `${y}-${mo}-${d} ${h}:${m}:${s}`;
}

function debounce(fn, delay) {
  let timer = null;
  return function (...args) {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => fn.apply(this, args), delay);
  };
}
