import {
  AI_CONFIG_STORAGE_KEY,
  AI_CONFIGS_STORAGE_KEY,
  AI_PROVIDER_PRESETS,
  DEFAULT_AI_CONFIG,
  DEFAULT_PROMPT_TEMPLATE,
  normalizeAiConfig,
  normalizeAiConfigItem,
  normalizeAiConfigsState,
  getActiveAiConfig
} from './ai-client.js';
import {
  DEFAULT_USER_SCRIPT_SETTINGS,
  USER_SCRIPT_SETTINGS_STORAGE_KEY,
  normalizeUserScriptSettings
} from './userscript-core.js';
import { DEFAULT_QUICK_SCRIPTS } from './default-quick-scripts.js';

const LEGACY_SKILL_TEMPLATE_STORAGE_KEY = 'qwen_skill_template';
const WEBSITE_URL_STORAGE_KEY = 'promotion_website_url';
const WEBSITE_CONTENT_STORAGE_KEY = 'promotion_website_content';
const USER_NAME_STORAGE_KEY = 'auto_fill_user_name';
const USER_EMAIL_STORAGE_KEY = 'auto_fill_user_email';
const USER_PASSWORD_STORAGE_KEY = 'auto_fill_user_password';
const LEGACY_PROMPT_FIELD_VALUES_STORAGE_KEY = 'auto_fill_prompt_field_values';
const SEO_RECORDS_STORAGE_KEY = 'seo_metric_records';
const PROFILES_STORAGE_KEY = 'auto_comment_profiles';
const DEFAULT_PROFILE_ID = 'default';
const QUICK_SCRIPTS_STORAGE_KEY = 'floating_quick_scripts';
export const AUTO_COMMENT_ENABLED_STORAGE_KEY = 'auto_comment_enabled';

const CONFIG_VERSION = 5;

const ACTIVE_STORAGE_KEYS = [
  PROFILES_STORAGE_KEY,
  WEBSITE_URL_STORAGE_KEY,
  WEBSITE_CONTENT_STORAGE_KEY,
  USER_NAME_STORAGE_KEY,
  USER_EMAIL_STORAGE_KEY,
  USER_PASSWORD_STORAGE_KEY,
];

const IMPORT_COMPAT_STORAGE_KEYS = [
  ...ACTIVE_STORAGE_KEYS,
  LEGACY_SKILL_TEMPLATE_STORAGE_KEY,
  LEGACY_PROMPT_FIELD_VALUES_STORAGE_KEY
];

const LOCAL_STORAGE_KEYS = [
  SEO_RECORDS_STORAGE_KEY,
  AI_CONFIG_STORAGE_KEY,
  AI_CONFIGS_STORAGE_KEY,
  USER_SCRIPT_SETTINGS_STORAGE_KEY,
  QUICK_SCRIPTS_STORAGE_KEY,
  AUTO_COMMENT_ENABLED_STORAGE_KEY
];

document.addEventListener('DOMContentLoaded', () => {
  const websiteUrlInput = document.getElementById('websiteUrl');
  const websiteContentInput = document.getElementById('websiteContent');
  const profileSelect = document.getElementById('profileSelect');
  const profileNameInput = document.getElementById('profileName');
  const addProfileBtn = document.getElementById('addProfileBtn');
  const saveProfileBtn = document.getElementById('saveProfileBtn');
  const deleteProfileBtn = document.getElementById('deleteProfileBtn');
  const userNameInput = document.getElementById('userName');
  const userEmailInput = document.getElementById('userEmail');
  const userPasswordInput = document.getElementById('userPassword');
  const aiConfigProfileSelect = document.getElementById('aiConfigProfileSelect');
  const addAiConfigBtn = document.getElementById('addAiConfigBtn');
  const cloneAiConfigBtn = document.getElementById('cloneAiConfigBtn');
  const deleteAiConfigBtn = document.getElementById('deleteAiConfigBtn');
  const aiConfigNameInput = document.getElementById('aiConfigName');
  const aiPresetSelect = document.getElementById('aiPresetSelect');
  const aiBaseUrlInput = document.getElementById('aiBaseUrl');
  const aiApiKeyInput = document.getElementById('aiApiKey');
  const aiModelInput = document.getElementById('aiModel');
  const aiTemperatureInput = document.getElementById('aiTemperature');
  const aiMaxTokensInput = document.getElementById('aiMaxTokens');
  const aiPromptTemplateInput = document.getElementById('aiPromptTemplate');
  const saveAiConfigBtn = document.getElementById('saveAiConfigBtn');
  const testAiConfigBtn = document.getElementById('testAiConfigBtn');
  const aiConfigStatusEl = document.getElementById('aiConfigStatus');
  const userScriptPromptInput = document.getElementById('userScriptPrompt');
  const userScriptMaxTokensInput = document.getElementById('userScriptMaxTokens');
  const saveUserScriptAiBtn = document.getElementById('saveUserScriptAiBtn');
  const resetUserScriptAiBtn = document.getElementById('resetUserScriptAiBtn');
  const userScriptAiStatusEl = document.getElementById('userScriptAiStatus');
  const saveSettingsBtn = document.getElementById('saveSettingsBtn');
  const settingsStatusEl = document.getElementById('settingsStatus');
  const autoCommentEnabledInput = document.getElementById('autoCommentEnabled');
  const autoCommentStatusBadge = document.getElementById('autoCommentStatusBadge');

  function updateAutoCommentSwitchUI(enabled) {
    if (autoCommentEnabledInput) {
      autoCommentEnabledInput.checked = enabled;
    }
    if (autoCommentStatusBadge) {
      autoCommentStatusBadge.textContent = enabled ? '已启用' : '已停用';
      autoCommentStatusBadge.className = `switch-status-badge ${enabled ? 'enabled' : 'disabled'}`;
    }
  }
  const exportConfigBtn = document.getElementById('exportConfigBtn');
  const importConfigBtn = document.getElementById('importConfigBtn');
  const importConfigFileInput = document.getElementById('importConfigFileInput');
  const importExportStatus = document.getElementById('importExportStatus');
  const openBatchBtn = document.getElementById('openBatchBtn');
  const aboutSection = document.getElementById('aboutSection');
  const aboutToggle = document.getElementById('aboutToggle');
  const aboutBody = document.getElementById('aboutBody');
  const aboutToggleIcon = document.getElementById('aboutToggleIcon');
  const apiConfigToggle = document.getElementById('apiConfigToggle');
  const apiConfigBody = document.getElementById('apiConfigBody');
  const apiConfigToggleIcon = document.getElementById('apiConfigToggleIcon');
  const quickScriptSelect = document.getElementById('quickScriptSelect');
  const quickScriptNameInput = document.getElementById('quickScriptName');
  const quickScriptDescriptionInput = document.getElementById('quickScriptDescription');
  const quickScriptCodeInput = document.getElementById('quickScriptCode');
  const quickScriptKindEl = document.getElementById('quickScriptKind');
  const newQuickScriptBtn = document.getElementById('newQuickScriptBtn');
  const saveQuickScriptBtn = document.getElementById('saveQuickScriptBtn');
  const deleteQuickScriptBtn = document.getElementById('deleteQuickScriptBtn');
  const quickScriptDeleteConfirm = document.getElementById('quickScriptDeleteConfirm');
  const quickScriptDeleteMessage = document.getElementById('quickScriptDeleteMessage');
  const cancelDeleteQuickScriptBtn = document.getElementById('cancelDeleteQuickScriptBtn');
  const confirmDeleteQuickScriptBtn = document.getElementById('confirmDeleteQuickScriptBtn');
  const quickScriptStatusEl = document.getElementById('quickScriptStatus');
  const quickScriptAiPromptInput = document.getElementById('quickScriptAiPrompt');
  const generateQuickScriptAiBtn = document.getElementById('generateQuickScriptAiBtn');
  const quickScriptAiStatusEl = document.getElementById('quickScriptAiStatus');
  const quickScriptAiExplanationEl = document.getElementById('quickScriptAiExplanation');

  if (
    !websiteUrlInput ||
    !websiteContentInput ||
    !userNameInput ||
    !userEmailInput ||
    !userPasswordInput ||
    !aiBaseUrlInput ||
    !aiApiKeyInput ||
    !aiModelInput ||
    !aiTemperatureInput ||
    !aiMaxTokensInput ||
    !aiPromptTemplateInput ||
    !saveAiConfigBtn ||
    !testAiConfigBtn ||
    !aiConfigStatusEl ||
    !saveSettingsBtn ||
    !settingsStatusEl
  ) {
    console.error('Options page 初始化失败：元素未找到');
    return;
  }

  function showStatus(el, text, timeout = 1600) {
    if (!el) return;
    el.textContent = text;
    el.style.opacity = '1';
    setTimeout(() => {
      el.style.opacity = '0';
    }, timeout);
  }

  let profilesState = {
    version: 1,
    activeProfileId: DEFAULT_PROFILE_ID,
    profiles: []
  };
  let pendingNewProfile = null;
  let aiConfigsState = normalizeAiConfigsState(null);
  let pendingNewAiConfig = null;
  let quickScripts = [];
  let activeQuickScriptId = '';

  function createQuickScriptId() {
    return `shortcut_${Date.now()}_${Math.random().toString(16).slice(2, 8)}`;
  }

  function normalizeQuickScripts(raw) {
    if (!Array.isArray(raw)) return [];
    const presetsById = new Map(DEFAULT_QUICK_SCRIPTS.map((item) => [item.id, item]));
    const seen = new Set();
    return raw.map((item) => {
      const id = String(item?.id || createQuickScriptId());
      const preset = presetsById.get(id);
      return {
        id,
        name: String(item?.name || '未命名快捷脚本').trim().slice(0, 40) || '未命名快捷脚本',
        description: String(item?.description || preset?.description || '').trim().slice(0, 300),
        isPreset: Boolean(item?.isPreset || preset),
        code: String(item?.code || '')
      };
    }).filter((item) => item.code && !seen.has(item.id) && seen.add(item.id)).slice(0, 30);
  }

  /** 将书签栏导出的 javascript: URL 还原成 userScripts.execute 可直接运行的源码。 */
  function normalizeBookmarkletCode(rawCode) {
    let code = String(rawCode || '').trim().replace(/^javascript:\s*/i, '');
    if (/%[0-9a-f]{2}/i.test(code)) {
      try {
        // 书签脚本可能同时含有 CSS 的 100% 和 URL 编码的 %27。先保护不构成
        // “% + 两位十六进制”的普通百分号，避免 decodeURIComponent 因此整体失败。
        code = decodeURIComponent(code.replace(/%(?![0-9a-f]{2})/gi, '%25'));
      } catch (_) {
        // 不完整的 URL 转义保留原文，让 Chrome 在执行时返回准确的语法错误。
      }
    }
    return code.trim();
  }

  function renderQuickScriptEditor(preferredId) {
    if (!quickScriptSelect || !quickScriptNameInput || !quickScriptCodeInput) return;
    if (quickScriptDeleteConfirm) quickScriptDeleteConfirm.hidden = true;
    quickScriptSelect.textContent = '';
    quickScripts.forEach((script) => {
      const option = document.createElement('option');
      option.value = script.id;
      option.textContent = script.isPreset ? `${script.name} · 预设` : script.name;
      quickScriptSelect.appendChild(option);
    });
    activeQuickScriptId = quickScripts.some((item) => item.id === preferredId)
      ? preferredId
      : (quickScripts[0]?.id || '');
    quickScriptSelect.value = activeQuickScriptId;
    const active = quickScripts.find((item) => item.id === activeQuickScriptId);
    quickScriptNameInput.value = active?.name || '';
    if (quickScriptDescriptionInput) quickScriptDescriptionInput.value = active?.description || '';
    quickScriptCodeInput.value = active?.code || '';
    if (quickScriptKindEl) {
      quickScriptKindEl.textContent = active?.isPreset ? 'SITEPASSPORT 预设脚本' : '自定义脚本';
      quickScriptKindEl.classList.toggle('preset', Boolean(active?.isPreset));
    }
    if (deleteQuickScriptBtn) deleteQuickScriptBtn.disabled = !active;
  }

  function createProfileId() {
    return `site_${Date.now()}_${Math.random().toString(16).slice(2, 8)}`;
  }

  function normalizeProfile(profile) {
    const source = profile && typeof profile === 'object' ? profile : {};
    return {
      id: String(source.id || createProfileId()),
      name: String(source.name || source.websiteUrl || 'Site').trim() || 'Site',
      websiteUrl: String(source.websiteUrl || '').trim(),
      websiteContent: String(source.websiteContent || '').trim(),
      userName: String(source.userName || '').trim(),
      userEmail: String(source.userEmail || '').trim(),
      userPassword: String(source.userPassword || '').trim()
    };
  }

  function buildLegacyProfile(data) {
    return normalizeProfile({
      id: DEFAULT_PROFILE_ID,
      name: 'Default site',
      websiteUrl: typeof data[WEBSITE_URL_STORAGE_KEY] === 'string'
        ? data[WEBSITE_URL_STORAGE_KEY]
        : getLegacyWebsiteUrl(data),
      websiteContent: typeof data[WEBSITE_CONTENT_STORAGE_KEY] === 'string'
        ? data[WEBSITE_CONTENT_STORAGE_KEY]
        : getLegacyWebsiteContent(data),
      userName: data[USER_NAME_STORAGE_KEY],
      userEmail: data[USER_EMAIL_STORAGE_KEY],
      userPassword: data[USER_PASSWORD_STORAGE_KEY]
    });
  }

  function normalizeProfilesState(data) {
    const raw = data && data[PROFILES_STORAGE_KEY];
    const rawProfiles = raw && Array.isArray(raw.profiles) ? raw.profiles : [];
    const profiles = rawProfiles.map(normalizeProfile).filter((profile) => profile.id);

    if (profiles.length === 0) {
      profiles.push(buildLegacyProfile(data || {}));
    }

    const activeProfileId = raw && profiles.some((profile) => profile.id === raw.activeProfileId)
      ? raw.activeProfileId
      : profiles[0].id;

    return {
      version: 1,
      activeProfileId,
      profiles
    };
  }

  function getActiveProfile() {
    if (pendingNewProfile && pendingNewProfile.id === profilesState.activeProfileId) {
      return pendingNewProfile;
    }
    return profilesState.profiles.find((profile) => profile.id === profilesState.activeProfileId) ||
      profilesState.profiles[0] ||
      buildLegacyProfile({});
  }

  function collectProfileFromForm(id) {
    const currentId = id || profilesState.activeProfileId || DEFAULT_PROFILE_ID;
    const fallbackName = getInputValue(websiteUrlInput) || `Site ${profilesState.profiles.length + 1}`;
    return normalizeProfile({
      id: currentId,
      name: getInputValue(profileNameInput) || fallbackName,
      websiteUrl: getInputValue(websiteUrlInput),
      websiteContent: getInputValue(websiteContentInput),
      userName: getInputValue(userNameInput),
      userEmail: getInputValue(userEmailInput),
      userPassword: getInputValue(userPasswordInput)
    });
  }

  function updateActiveProfileFromForm() {
    if (!profilesState.profiles.length) return;
    const nextProfile = collectProfileFromForm(profilesState.activeProfileId);
    const index = profilesState.profiles.findIndex((profile) => profile.id === nextProfile.id);
    if (index >= 0) {
      profilesState.profiles[index] = nextProfile;
    }
  }

  function applyProfileToForm(profile) {
    const selected = normalizeProfile(profile);
    if (profileNameInput) profileNameInput.value = selected.name;
    websiteUrlInput.value = selected.websiteUrl;
    websiteContentInput.value = selected.websiteContent;
    userNameInput.value = selected.userName;
    userEmailInput.value = selected.userEmail;
    userPasswordInput.value = selected.userPassword;
  }

  function renderProfileSelector() {
    if (!profileSelect) return;
    profileSelect.innerHTML = '';
    const profilesToRender = [...profilesState.profiles];
    if (
      pendingNewProfile &&
      !profilesToRender.some((profile) => profile.id === pendingNewProfile.id)
    ) {
      profilesToRender.push(pendingNewProfile);
    }
    profilesToRender.forEach((profile) => {
      const option = document.createElement('option');
      option.value = profile.id;
      const label = profile.name || profile.websiteUrl || profile.id;
      option.textContent = pendingNewProfile && profile.id === pendingNewProfile.id
        ? `${label}（未保存）`
        : label;
      profileSelect.appendChild(option);
    });
    profileSelect.value = profilesState.activeProfileId;
    if (deleteProfileBtn) {
      deleteProfileBtn.disabled = profilesState.profiles.length <= 1 &&
        !(pendingNewProfile && pendingNewProfile.id === profilesState.activeProfileId);
    }
  }

  function getLegacyWriteForActiveProfile() {
    const activeProfile = getActiveProfile();
    return {
      [WEBSITE_URL_STORAGE_KEY]: activeProfile.websiteUrl,
      [WEBSITE_CONTENT_STORAGE_KEY]: activeProfile.websiteContent,
      [USER_NAME_STORAGE_KEY]: activeProfile.userName,
      [USER_EMAIL_STORAGE_KEY]: activeProfile.userEmail,
      [USER_PASSWORD_STORAGE_KEY]: activeProfile.userPassword
    };
  }

  function saveProfilesState(callback) {
    chrome.storage.sync.set(
      {
        [PROFILES_STORAGE_KEY]: profilesState,
        ...getLegacyWriteForActiveProfile()
      },
      callback
    );
  }

  function setAboutExpanded(expanded) {
    if (!aboutBody || !aboutToggle) return;
    aboutBody.hidden = !expanded;
    aboutToggle.setAttribute('aria-expanded', expanded ? 'true' : 'false');
    if (aboutSection) {
      aboutSection.classList.toggle('expanded', expanded);
    }
    if (aboutToggleIcon) {
      aboutToggleIcon.textContent = expanded ? '收起 −' : '展开 +';
    }
  }

  /** 辅助设置默认折叠，避免它与三个核心功能争夺首屏注意力。 */
  function setApiConfigExpanded(expanded) {
    if (!apiConfigBody || !apiConfigToggle) return;
    apiConfigBody.hidden = !expanded;
    apiConfigToggle.setAttribute('aria-expanded', expanded ? 'true' : 'false');
    if (apiConfigToggleIcon) {
      apiConfigToggleIcon.textContent = expanded ? '收起 −' : '展开 +';
    }
  }

  function pickLegacyPromptValue(values, keywords) {
    if (!values || typeof values !== 'object') return '';
    const normalizedKeywords = keywords.map((keyword) => String(keyword).toLowerCase());
    const entry = Object.entries(values).find(([key, value]) => {
      if (!value) return false;
      const normalizedKey = String(key || '').toLowerCase();
      return normalizedKeywords.some((keyword) => normalizedKey.includes(keyword));
    });
    return entry ? String(entry[1] || '').trim() : '';
  }

  function getLegacyWebsiteUrl(data) {
    return pickLegacyPromptValue(data[LEGACY_PROMPT_FIELD_VALUES_STORAGE_KEY], [
      '网站链接',
      '网址',
      'website link',
      'website url',
      'url'
    ]);
  }

  function getLegacyWebsiteContent(data) {
    return pickLegacyPromptValue(data[LEGACY_PROMPT_FIELD_VALUES_STORAGE_KEY], [
      '网站内容',
      '网站介绍',
      'website content',
      'site content',
      'description'
    ]);
  }

  function getInputValue(input) {
    return input && typeof input.value === 'string' ? input.value.trim() : '';
  }

  function getTextareaValue(textarea) {
    return textarea && typeof textarea.value === 'string' ? textarea.value.trim() : '';
  }

  function getActiveCurrentAiConfig() {
    if (pendingNewAiConfig && pendingNewAiConfig.id === aiConfigsState.activeId) {
      return pendingNewAiConfig;
    }
    return getActiveAiConfig(aiConfigsState);
  }

  function collectAiConfigFromForm(id) {
    const active = getActiveCurrentAiConfig();
    const targetId = id || (pendingNewAiConfig ? pendingNewAiConfig.id : active.id);
    const model = getInputValue(aiModelInput);
    const fallbackName = model ? `${model} 配置` : '未命名配置';
    return normalizeAiConfigItem({
      id: targetId,
      name: getInputValue(aiConfigNameInput) || fallbackName,
      baseUrl: getInputValue(aiBaseUrlInput),
      apiKey: getInputValue(aiApiKeyInput),
      model,
      temperature: getInputValue(aiTemperatureInput),
      maxTokens: getInputValue(aiMaxTokensInput),
      promptTemplate: getTextareaValue(aiPromptTemplateInput)
    }, targetId);
  }

  function applyAiConfigToForm(config) {
    const item = normalizeAiConfigItem(config);
    if (aiConfigNameInput) aiConfigNameInput.value = item.name || '';
    aiBaseUrlInput.value = item.baseUrl;
    aiApiKeyInput.value = item.apiKey;
    aiModelInput.value = item.model;
    aiTemperatureInput.value = String(item.temperature);
    aiMaxTokensInput.value = String(item.maxTokens);
    aiPromptTemplateInput.value = item.promptTemplate || DEFAULT_PROMPT_TEMPLATE;
    if (aiPresetSelect) aiPresetSelect.value = '';
  }

  function renderAiConfigSelector() {
    if (!aiConfigProfileSelect) return;
    aiConfigProfileSelect.innerHTML = '';
    const itemsToRender = [...aiConfigsState.items];
    if (
      pendingNewAiConfig &&
      !itemsToRender.some((item) => item.id === pendingNewAiConfig.id)
    ) {
      itemsToRender.push(pendingNewAiConfig);
    }
    itemsToRender.forEach((item) => {
      const option = document.createElement('option');
      option.value = item.id;
      const modelTag = item.model ? ` [${item.model}]` : '';
      const label = `${item.name || item.id}${modelTag}`;
      option.textContent = pendingNewAiConfig && item.id === pendingNewAiConfig.id
        ? `${label}（未保存）`
        : label;
      aiConfigProfileSelect.appendChild(option);
    });
    aiConfigProfileSelect.value = aiConfigsState.activeId;
    if (deleteAiConfigBtn) {
      deleteAiConfigBtn.disabled = aiConfigsState.items.length <= 1 &&
        !(pendingNewAiConfig && pendingNewAiConfig.id === aiConfigsState.activeId);
    }
  }

  function initAiPresets() {
    if (!aiPresetSelect) return;
    aiPresetSelect.innerHTML = '<option value="">-- 选择预设服务商自动填入 --</option>';
    AI_PROVIDER_PRESETS.forEach((preset) => {
      const option = document.createElement('option');
      option.value = preset.id;
      option.textContent = `${preset.name} (${preset.model || '自定义'})`;
      aiPresetSelect.appendChild(option);
    });
  }

  function saveAiConfig(statusText = 'AI 配置已保存', callback) {
    const active = getActiveCurrentAiConfig();
    const targetId = pendingNewAiConfig ? pendingNewAiConfig.id : active.id;
    const currentConfig = collectAiConfigFromForm(targetId);

    if (pendingNewAiConfig && pendingNewAiConfig.id === targetId) {
      aiConfigsState.items.push(currentConfig);
      pendingNewAiConfig = null;
    } else {
      const index = aiConfigsState.items.findIndex((item) => item.id === targetId);
      if (index >= 0) {
        aiConfigsState.items[index] = currentConfig;
      } else {
        aiConfigsState.items.push(currentConfig);
      }
    }
    aiConfigsState.activeId = currentConfig.id;

    chrome.storage.local.set({
      [AI_CONFIGS_STORAGE_KEY]: aiConfigsState,
      [AI_CONFIG_STORAGE_KEY]: currentConfig
    }, () => {
      if (chrome.runtime.lastError) {
        console.error('保存 AI 配置失败：', chrome.runtime.lastError);
        showStatus(aiConfigStatusEl, '保存失败', 2400);
        return;
      }
      renderAiConfigSelector();
      showStatus(aiConfigStatusEl, statusText);
      if (typeof callback === 'function') callback(currentConfig);
    });
  }

  function applyUserScriptSettingsToForm(rawSettings) {
    if (!userScriptPromptInput || !userScriptMaxTokensInput) return;
    const settings = normalizeUserScriptSettings(rawSettings);
    userScriptPromptInput.value = settings.prompt;
    userScriptMaxTokensInput.value = String(settings.maxTokens);
  }

  function saveUserScriptSettings(settings, statusText = '用户脚本 AI 设置已保存') {
    chrome.storage.local.set(
      { [USER_SCRIPT_SETTINGS_STORAGE_KEY]: normalizeUserScriptSettings(settings) },
      () => {
        if (chrome.runtime.lastError) {
          showStatus(userScriptAiStatusEl, '保存失败', 2400);
          return;
        }
        showStatus(userScriptAiStatusEl, statusText);
      }
    );
  }

  function mergeCurrentFormValues(data) {
    const merged = { ...(data || {}) };
    const currentValues = {
      [WEBSITE_URL_STORAGE_KEY]: getInputValue(websiteUrlInput),
      [WEBSITE_CONTENT_STORAGE_KEY]: getInputValue(websiteContentInput),
      [USER_NAME_STORAGE_KEY]: getInputValue(userNameInput),
      [USER_EMAIL_STORAGE_KEY]: getInputValue(userEmailInput),
      [USER_PASSWORD_STORAGE_KEY]: getInputValue(userPasswordInput),
      [AI_CONFIG_STORAGE_KEY]: collectAiConfigFromForm(),
      [AI_CONFIGS_STORAGE_KEY]: aiConfigsState
    };

    ACTIVE_STORAGE_KEYS.forEach((key) => {
      if (currentValues[key] !== undefined && currentValues[key] !== '') {
        merged[key] = currentValues[key];
      }
    });

    return merged;
  }

  function getImportedData(config) {
    if (!config || typeof config !== 'object') return null;
    if (config.data && typeof config.data === 'object') {
      return config.data;
    }
    return config;
  }

  function loadSettings() {
    chrome.storage.sync.get(IMPORT_COMPAT_STORAGE_KEYS, (syncResult) => {
      if (chrome.runtime.lastError) {
        console.error('读取设置失败：', chrome.runtime.lastError);
        return;
      }

      chrome.storage.local.get([AI_CONFIG_STORAGE_KEY, AI_CONFIGS_STORAGE_KEY, USER_SCRIPT_SETTINGS_STORAGE_KEY, QUICK_SCRIPTS_STORAGE_KEY, AUTO_COMMENT_ENABLED_STORAGE_KEY], (localResult) => {
        if (chrome.runtime.lastError) {
          console.error('读取 AI 配置失败：', chrome.runtime.lastError);
        }
        const data = {
          ...(syncResult || {}),
          ...(localResult || {})
        };
        updateAutoCommentSwitchUI(Boolean(data[AUTO_COMMENT_ENABLED_STORAGE_KEY]));
        profilesState = normalizeProfilesState(data);
        renderProfileSelector();
        applyProfileToForm(getActiveProfile());
        aiConfigsState = normalizeAiConfigsState(data[AI_CONFIGS_STORAGE_KEY], data[AI_CONFIG_STORAGE_KEY]);
        initAiPresets();
        renderAiConfigSelector();
        applyAiConfigToForm(getActiveCurrentAiConfig());
        applyUserScriptSettingsToForm(data[USER_SCRIPT_SETTINGS_STORAGE_KEY] || DEFAULT_USER_SCRIPT_SETTINGS);
        // 首次使用时直接展示内置预设；后台安装/升级钩子也会持久化它，
        // 此处的回退可以覆盖开发环境中尚未触发 onInstalled 的情况。
        quickScripts = normalizeQuickScripts(
          data[QUICK_SCRIPTS_STORAGE_KEY] === undefined
            ? DEFAULT_QUICK_SCRIPTS
            : data[QUICK_SCRIPTS_STORAGE_KEY]
        );
        renderQuickScriptEditor(quickScripts[0]?.id);
      });
    });
  }

  if (quickScriptSelect) {
    quickScriptSelect.addEventListener('change', () => renderQuickScriptEditor(quickScriptSelect.value));
  }

  if (newQuickScriptBtn) {
    newQuickScriptBtn.addEventListener('click', () => {
      const script = { id: createQuickScriptId(), name: '新建快捷脚本', description: '', isPreset: false, code: '' };
      quickScripts.push(script);
      renderQuickScriptEditor(script.id);
      quickScriptNameInput?.focus();
    });
  }

  if (saveQuickScriptBtn && quickScriptNameInput && quickScriptCodeInput) {
    saveQuickScriptBtn.addEventListener('click', () => {
      const name = quickScriptNameInput.value.trim();
      const description = quickScriptDescriptionInput?.value.trim() || '';
      const code = normalizeBookmarkletCode(quickScriptCodeInput.value);
      if (!name || !description || !code) {
        showStatus(quickScriptStatusEl, '请填写脚本名称、功能描述和代码', 3000);
        if (!description) quickScriptDescriptionInput?.focus();
        return;
      }
      const id = activeQuickScriptId || createQuickScriptId();
      const index = quickScripts.findIndex((item) => item.id === id);
      const record = {
        id,
        name: name.slice(0, 40),
        description: description.slice(0, 300),
        isPreset: index >= 0 ? Boolean(quickScripts[index].isPreset) : false,
        code
      };
      if (index >= 0) quickScripts[index] = record;
      else quickScripts.push(record);
      chrome.storage.local.set({ [QUICK_SCRIPTS_STORAGE_KEY]: quickScripts }, () => {
        if (chrome.runtime.lastError) {
          showStatus(quickScriptStatusEl, '保存失败', 2600);
          return;
        }
        renderQuickScriptEditor(id);
        showStatus(quickScriptStatusEl, '脚本已保存');
      });
    });
  }

  if (deleteQuickScriptBtn) {
    deleteQuickScriptBtn.addEventListener('click', () => {
      if (!activeQuickScriptId) return;
      const active = quickScripts.find((item) => item.id === activeQuickScriptId);
      if (quickScriptDeleteMessage) {
        quickScriptDeleteMessage.textContent = `确定删除“${active?.name || '这个快捷脚本'}”吗？删除后无法恢复。`;
      }
      if (quickScriptDeleteConfirm) quickScriptDeleteConfirm.hidden = false;
      confirmDeleteQuickScriptBtn?.focus();
    });
  }

  if (cancelDeleteQuickScriptBtn) {
    cancelDeleteQuickScriptBtn.addEventListener('click', () => {
      if (quickScriptDeleteConfirm) quickScriptDeleteConfirm.hidden = true;
      deleteQuickScriptBtn?.focus();
    });
  }

  if (confirmDeleteQuickScriptBtn) {
    confirmDeleteQuickScriptBtn.addEventListener('click', () => {
      if (!activeQuickScriptId) return;
      quickScripts = quickScripts.filter((item) => item.id !== activeQuickScriptId);
      chrome.storage.local.set({ [QUICK_SCRIPTS_STORAGE_KEY]: quickScripts }, () => {
        if (chrome.runtime.lastError) {
          showStatus(quickScriptStatusEl, '删除失败', 2600);
          return;
        }
        renderQuickScriptEditor(quickScripts[0]?.id);
        showStatus(quickScriptStatusEl, '脚本已删除');
      });
    });
  }

  if (generateQuickScriptAiBtn && quickScriptAiPromptInput && quickScriptNameInput && quickScriptCodeInput) {
    generateQuickScriptAiBtn.addEventListener('click', async () => {
      const request = quickScriptAiPromptInput.value.trim();
      if (!request) {
        showStatus(quickScriptAiStatusEl, '请先描述需要实现的功能', 2600);
        quickScriptAiPromptInput.focus();
        return;
      }

      generateQuickScriptAiBtn.disabled = true;
      quickScriptAiStatusEl.textContent = 'AI 正在编写脚本…';
      quickScriptAiStatusEl.classList.add('visible');
      if (quickScriptAiExplanationEl) quickScriptAiExplanationEl.hidden = true;
      try {
        const response = await chrome.runtime.sendMessage({
          type: 'QUICK_SCRIPT_AI_GENERATE',
          request,
          current: {
            name: quickScriptNameInput.value.trim(),
            description: quickScriptDescriptionInput?.value.trim() || '',
            code: quickScriptCodeInput.value.trim()
          }
        });
        if (!response?.ok || !response.data?.code) {
          throw new Error(response?.error || 'AI 没有返回完整脚本');
        }
        // AI 只覆盖表单草稿，不写入 storage，也不执行代码，最终保存权仍在用户手中。
        quickScriptNameInput.value = response.data.name || quickScriptNameInput.value || 'AI 快捷脚本';
        if (quickScriptDescriptionInput) {
          quickScriptDescriptionInput.value = response.data.description || response.data.explanation || '';
        }
        quickScriptCodeInput.value = response.data.code;
        showStatus(quickScriptAiStatusEl, '草稿已生成，请检查后保存', 4000);
        if (quickScriptAiExplanationEl && response.data.explanation) {
          quickScriptAiExplanationEl.textContent = response.data.explanation;
          quickScriptAiExplanationEl.hidden = false;
        }
      } catch (error) {
        showStatus(quickScriptAiStatusEl, `生成失败：${error?.message || String(error)}`, 5000);
      } finally {
        generateQuickScriptAiBtn.disabled = false;
      }
    });
  }

  const requiredSettingsFields = [
    { el: websiteUrlInput, label: '网站链接' },
    { el: websiteContentInput, label: '网站内容' },
    { el: userNameInput, label: '姓名/昵称' },
    { el: userEmailInput, label: '邮箱' }
  ];

  function validateRequiredSettings() {
    let firstInvalid = null;
    const missingLabels = [];

    requiredSettingsFields.forEach(({ el, label }) => {
      const isValid = el.checkValidity() && !!el.value.trim();
      el.classList.toggle('is-invalid', !isValid);
      if (!isValid) {
        missingLabels.push(label);
        if (!firstInvalid) firstInvalid = el;
      }
    });

    if (firstInvalid) {
      firstInvalid.scrollIntoView({ behavior: 'smooth', block: 'center' });
      firstInvalid.focus();
      showStatus(settingsStatusEl, `请先填写必填项：${missingLabels.join('、')}`, 2600);
      return false;
    }

    return true;
  }

  function saveCurrentProfile(statusText = '已保存') {
    if (!validateRequiredSettings()) {
      return;
    }

    const nextProfile = collectProfileFromForm(profilesState.activeProfileId);
    const index = profilesState.profiles.findIndex((profile) => profile.id === nextProfile.id);
    if (index >= 0) {
      profilesState.profiles[index] = nextProfile;
    } else {
      profilesState.profiles.push(nextProfile);
    }
    profilesState.activeProfileId = nextProfile.id;
    pendingNewProfile = null;
    renderProfileSelector();

    saveProfilesState(() => {
      if (chrome.runtime.lastError) {
        console.error('save profile failed:', chrome.runtime.lastError);
        showStatus(settingsStatusEl, '保存失败', 2000);
        return;
      }
      showStatus(settingsStatusEl, statusText);
    });
  }

  requiredSettingsFields.forEach(({ el }) => {
    el.addEventListener('input', () => {
      el.classList.toggle('is-invalid', !(el.checkValidity() && !!el.value.trim()));
    });
  });

  if (autoCommentEnabledInput) {
    autoCommentEnabledInput.addEventListener('change', () => {
      const isEnabled = autoCommentEnabledInput.checked;
      chrome.storage.local.set({ [AUTO_COMMENT_ENABLED_STORAGE_KEY]: isEnabled }, () => {
        updateAutoCommentSwitchUI(isEnabled);
        showStatus(settingsStatusEl, isEnabled ? '发外链与填表功能已开启' : '发外链与填表功能已停用');
      });
    });
  }

  saveSettingsBtn.addEventListener('click', (event) => {
    event.preventDefault();
    event.stopImmediatePropagation();
    if (!validateRequiredSettings()) {
      return;
    }

    saveCurrentProfile('已保存');
  }, true);

  if (profileSelect) {
    profileSelect.addEventListener('change', () => {
      profilesState.activeProfileId = profileSelect.value;
      if (!pendingNewProfile || pendingNewProfile.id !== profilesState.activeProfileId) {
        pendingNewProfile = null;
      }
      applyProfileToForm(getActiveProfile());
      renderProfileSelector();
    });
  }

  if (addProfileBtn) {
    addProfileBtn.addEventListener('click', () => {
      pendingNewProfile = normalizeProfile({
        id: createProfileId(),
        name: `Site ${profilesState.profiles.length + 1}`
      });
      profilesState.activeProfileId = pendingNewProfile.id;
      renderProfileSelector();
      applyProfileToForm(pendingNewProfile);
      showStatus(settingsStatusEl, '请填写站点信息后保存');
    });
  }

  if (saveProfileBtn) {
    saveProfileBtn.addEventListener('click', () => {
      saveCurrentProfile('站点已保存');
    });
  }

  if (deleteProfileBtn) {
    deleteProfileBtn.addEventListener('click', () => {
      if (pendingNewProfile && pendingNewProfile.id === profilesState.activeProfileId) {
        pendingNewProfile = null;
        profilesState.activeProfileId = profilesState.profiles[0].id;
        renderProfileSelector();
        applyProfileToForm(getActiveProfile());
        showStatus(settingsStatusEl, '已取消新站点');
        return;
      }
      if (profilesState.profiles.length <= 1) return;
      profilesState.profiles = profilesState.profiles.filter((profile) => profile.id !== profilesState.activeProfileId);
      profilesState.activeProfileId = profilesState.profiles[0].id;
      renderProfileSelector();
      applyProfileToForm(getActiveProfile());
      saveProfilesState(() => {
        showStatus(settingsStatusEl, '站点已删除');
      });
    });
  }

  if (aiConfigProfileSelect) {
    aiConfigProfileSelect.addEventListener('change', () => {
      aiConfigsState.activeId = aiConfigProfileSelect.value;
      if (!pendingNewAiConfig || pendingNewAiConfig.id !== aiConfigsState.activeId) {
        pendingNewAiConfig = null;
      }
      const active = getActiveCurrentAiConfig();
      applyAiConfigToForm(active);
      renderAiConfigSelector();
      chrome.storage.local.set({
        [AI_CONFIGS_STORAGE_KEY]: aiConfigsState,
        [AI_CONFIG_STORAGE_KEY]: active
      }, () => {
        showStatus(aiConfigStatusEl, `已切换至：${active.name || active.id}`, 2000);
      });
    });
  }

  if (addAiConfigBtn) {
    addAiConfigBtn.addEventListener('click', () => {
      pendingNewAiConfig = normalizeAiConfigItem({
        id: `cfg_${Date.now()}_${Math.random().toString(16).slice(2, 6)}`,
        name: `配置 ${aiConfigsState.items.length + 1}`,
        baseUrl: 'https://api.deepseek.com/v1',
        model: 'deepseek-chat',
        apiKey: '',
        promptTemplate: DEFAULT_PROMPT_TEMPLATE
      });
      aiConfigsState.activeId = pendingNewAiConfig.id;
      renderAiConfigSelector();
      applyAiConfigToForm(pendingNewAiConfig);
      aiConfigNameInput?.focus();
      showStatus(aiConfigStatusEl, '请填写配置信息与 Key 后保存');
    });
  }

  if (cloneAiConfigBtn) {
    cloneAiConfigBtn.addEventListener('click', () => {
      const current = getActiveCurrentAiConfig();
      const currentForm = collectAiConfigFromForm(current.id);
      const cloned = normalizeAiConfigItem({
        ...currentForm,
        id: `cfg_${Date.now()}_${Math.random().toString(16).slice(2, 6)}`,
        name: `${currentForm.name || '配置'} (副本)`
      });
      aiConfigsState.items.push(cloned);
      aiConfigsState.activeId = cloned.id;
      pendingNewAiConfig = null;
      saveAiConfig(`已复制为新配置：${cloned.name}`);
      renderAiConfigSelector();
      applyAiConfigToForm(cloned);
    });
  }

  if (deleteAiConfigBtn) {
    deleteAiConfigBtn.addEventListener('click', () => {
      if (pendingNewAiConfig && pendingNewAiConfig.id === aiConfigsState.activeId) {
        pendingNewAiConfig = null;
        aiConfigsState.activeId = aiConfigsState.items[0].id;
        renderAiConfigSelector();
        applyAiConfigToForm(getActiveCurrentAiConfig());
        showStatus(aiConfigStatusEl, '已取消新建配置');
        return;
      }
      if (aiConfigsState.items.length <= 1) {
        showStatus(aiConfigStatusEl, '至少保留一套 AI 配置', 2400);
        return;
      }
      const toDelete = getActiveCurrentAiConfig();
      if (!confirm(`确定删除配置“${toDelete.name || '当前配置'}”吗？`)) {
        return;
      }
      aiConfigsState.items = aiConfigsState.items.filter((item) => item.id !== aiConfigsState.activeId);
      aiConfigsState.activeId = aiConfigsState.items[0].id;
      const nextActive = getActiveCurrentAiConfig();
      chrome.storage.local.set({
        [AI_CONFIGS_STORAGE_KEY]: aiConfigsState,
        [AI_CONFIG_STORAGE_KEY]: nextActive
      }, () => {
        renderAiConfigSelector();
        applyAiConfigToForm(nextActive);
        showStatus(aiConfigStatusEl, `已删除配置：${toDelete.name}`);
      });
    });
  }

  if (aiPresetSelect) {
    aiPresetSelect.addEventListener('change', () => {
      const presetId = aiPresetSelect.value;
      if (!presetId) return;
      const preset = AI_PROVIDER_PRESETS.find((p) => p.id === presetId);
      if (!preset) return;
      if (preset.baseUrl) aiBaseUrlInput.value = preset.baseUrl;
      if (preset.model) aiModelInput.value = preset.model;
      const currentName = (aiConfigNameInput?.value || '').trim();
      if (!currentName || currentName === '默认配置' || /^配置\s*\d+$/.test(currentName)) {
        if (aiConfigNameInput) aiConfigNameInput.value = preset.name;
      }
      showStatus(aiConfigStatusEl, `已套用 ${preset.name}（${preset.hint || ''}）`, 3500);
    });
  }

  saveAiConfigBtn.addEventListener('click', () => {
    saveAiConfig();
  });

  testAiConfigBtn.addEventListener('click', async () => {
    const config = collectAiConfigFromForm();
    if (!config.apiKey) {
      showStatus(aiConfigStatusEl, '请先填写 API Key', 2600);
      aiApiKeyInput.focus();
      return;
    }

    testAiConfigBtn.disabled = true;
    showStatus(aiConfigStatusEl, '正在测试连接...', 120000);
    try {
      const response = await chrome.runtime.sendMessage({
        type: 'AI_TEST_CONFIG',
        config
      });
      if (!response || !response.ok) {
        throw new Error((response && response.error) || '测试失败');
      }
      saveAiConfig('连接成功，配置已保存');
    } catch (error) {
      console.error('AI config test failed:', error);
      showStatus(aiConfigStatusEl, '测试失败：' + (error.message || String(error)), 5000);
    } finally {
      testAiConfigBtn.disabled = false;
    }
  });

  if (saveUserScriptAiBtn && userScriptPromptInput && userScriptMaxTokensInput) {
    saveUserScriptAiBtn.addEventListener('click', () => {
      saveUserScriptSettings({
        prompt: userScriptPromptInput.value,
        maxTokens: userScriptMaxTokensInput.value
      });
    });
  }

  if (resetUserScriptAiBtn && userScriptPromptInput && userScriptMaxTokensInput) {
    resetUserScriptAiBtn.addEventListener('click', () => {
      applyUserScriptSettingsToForm(DEFAULT_USER_SCRIPT_SETTINGS);
      saveUserScriptSettings(DEFAULT_USER_SCRIPT_SETTINGS, '已恢复默认用户脚本提示词');
    });
  }

  if (aboutToggle) {
    aboutToggle.addEventListener('click', () => {
      setAboutExpanded(Boolean(aboutBody && aboutBody.hidden));
    });
  }

  if (apiConfigToggle) {
    apiConfigToggle.addEventListener('click', () => {
      setApiConfigExpanded(Boolean(apiConfigBody && apiConfigBody.hidden));
    });
  }

  // 工作区的一键配置入口会携带锚点；进入选项页后直接展示目标表单。
  if (window.location.hash === '#apiConfig') {
    setApiConfigExpanded(true);
    window.setTimeout(() => document.getElementById('apiConfig')?.scrollIntoView({ block: 'start' }), 0);
  }

  // 点击侧栏中的辅助入口时，主动展开目标模块，减少一次额外操作。
  document.querySelectorAll('.utility-link').forEach((link) => {
    link.addEventListener('click', () => {
      if (link.getAttribute('href') === '#apiConfig') setApiConfigExpanded(true);
      if (link.getAttribute('href') === '#aboutSection') setAboutExpanded(true);
    });
  });

  // 滚动时同步一级导航，让较长的设置页始终能说明用户所处的功能区域。
  const featureSections = [...document.querySelectorAll('.feature-section')];
  const primaryNavLinks = [...document.querySelectorAll('.nav-link')];
  if ('IntersectionObserver' in window && featureSections.length) {
    const sectionObserver = new IntersectionObserver((entries) => {
      const visible = entries
        .filter((entry) => entry.isIntersecting)
        .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
      if (!visible) return;
      primaryNavLinks.forEach((link) => {
        link.classList.toggle('active', link.getAttribute('href') === `#${visible.target.id}`);
      });
    }, { rootMargin: '-20% 0px -60%', threshold: [0, 0.15, 0.4] });
    featureSections.forEach((section) => sectionObserver.observe(section));
  }

  function showImportExportStatus(text, isError) {
    if (!importExportStatus) return;
    importExportStatus.textContent = text;
    importExportStatus.style.color = isError ? '#dc2626' : '#b45309';
    importExportStatus.style.opacity = '1';
    setTimeout(() => {
      importExportStatus.style.opacity = '0';
    }, 3000);
  }

  if (exportConfigBtn) {
    exportConfigBtn.addEventListener('click', () => {
      chrome.storage.sync.get(ACTIVE_STORAGE_KEYS, (syncResult) => {
        if (chrome.runtime.lastError) {
          showImportExportStatus('导出失败：' + chrome.runtime.lastError.message, true);
          return;
        }

        chrome.storage.local.get(LOCAL_STORAGE_KEYS, (localResult) => {
          if (chrome.runtime.lastError) {
            showImportExportStatus('导出失败：' + chrome.runtime.lastError.message, true);
            return;
          }

          const mergedData = mergeCurrentFormValues(syncResult);
          const config = {
            _version: CONFIG_VERSION,
            _exportTime: new Date().toISOString(),
            data: {}
          };

          ACTIVE_STORAGE_KEYS.forEach((key) => {
            if (mergedData[key] !== undefined) {
              config.data[key] = mergedData[key];
            }
          });

          LOCAL_STORAGE_KEYS.forEach((key) => {
            if (localResult && localResult[key] !== undefined) {
              config.data[key] = localResult[key];
            }
          });
          const activeAi = collectAiConfigFromForm();
          config.data[AI_CONFIG_STORAGE_KEY] = activeAi;
          const activeAiIdx = aiConfigsState.items.findIndex((item) => item.id === activeAi.id);
          if (activeAiIdx >= 0) {
            aiConfigsState.items[activeAiIdx] = activeAi;
          }
          config.data[AI_CONFIGS_STORAGE_KEY] = aiConfigsState;

          if (!config.data[WEBSITE_CONTENT_STORAGE_KEY]) {
            showImportExportStatus('导出失败：请先填写你的网站内容。', true);
            return;
          }

          const blob = new Blob([JSON.stringify(config, null, 2)], { type: 'application/json' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = 'autocomment-config-' + new Date().toISOString().slice(0, 10) + '.json';
          document.body.appendChild(a);
          a.click();
          a.remove();
          URL.revokeObjectURL(url);
          showImportExportStatus('配置已导出！', false);
        });
      });
    });
  }

  if (importConfigBtn && importConfigFileInput) {
    importConfigBtn.addEventListener('click', () => {
      importConfigFileInput.click();
    });

    importConfigFileInput.addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;

      const reader = new FileReader();
      reader.onload = (ev) => {
        try {
          const config = JSON.parse(ev.target.result);
          const importedData = getImportedData(config);
          if (!importedData) {
            showImportExportStatus('文件格式无效，不是有效的配置文件。', true);
            return;
          }

          const toSave = {};
          IMPORT_COMPAT_STORAGE_KEYS.forEach((key) => {
            if (importedData[key] !== undefined) {
              toSave[key] = importedData[key];
            }
          });

          const toSaveLocal = {};
          LOCAL_STORAGE_KEYS.forEach((key) => {
            if (importedData[key] !== undefined) {
              toSaveLocal[key] = importedData[key];
            }
          });

          if (toSave[WEBSITE_URL_STORAGE_KEY] === undefined) {
            const legacyWebsiteUrl = getLegacyWebsiteUrl(importedData);
            if (legacyWebsiteUrl) {
              toSave[WEBSITE_URL_STORAGE_KEY] = legacyWebsiteUrl;
            }
          }

          if (toSave[WEBSITE_CONTENT_STORAGE_KEY] === undefined) {
            const legacyWebsiteContent = getLegacyWebsiteContent(importedData);
            if (legacyWebsiteContent) {
              toSave[WEBSITE_CONTENT_STORAGE_KEY] = legacyWebsiteContent;
            }
          }

          const finishImport = () => {
            showImportExportStatus('配置已导入！页面将自动刷新...', false);
            setTimeout(() => {
              location.reload();
            }, 1500);
          };

          const saveLocalData = () => {
            if (Object.keys(toSaveLocal).length === 0) {
              finishImport();
              return;
            }

            chrome.storage.local.set(toSaveLocal, () => {
              if (chrome.runtime.lastError) {
                showImportExportStatus('导入本地记录失败：' + chrome.runtime.lastError.message, true);
                return;
              }
              finishImport();
            });
          };

          chrome.storage.sync.set(toSave, () => {
            if (chrome.runtime.lastError) {
              showImportExportStatus('导入失败：' + chrome.runtime.lastError.message, true);
              return;
            }
            saveLocalData();
          });
        } catch (err) {
          showImportExportStatus('解析文件失败：' + err.message, true);
        }
      };
      reader.readAsText(file);
      importConfigFileInput.value = '';
    });
  }

  if (openBatchBtn) {
    openBatchBtn.addEventListener('click', () => {
      chrome.tabs.create({ url: 'batch.html' });
    });
  }

  loadSettings();
});
