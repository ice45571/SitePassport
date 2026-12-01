/**
 * SitePassport 用户脚本核心模型。
 *
 * 本文件只包含纯函数，不直接访问 Chrome API，因此后台服务与自动化测试可以复用同一套
 * 元数据解析、数据清洗和 AI 返回解析规则，避免 UI 与实际执行逻辑不一致。
 */

export const USER_SCRIPTS_STORAGE_KEY = 'sitepassport_user_scripts';
export const USER_SCRIPT_SETTINGS_STORAGE_KEY = 'sitepassport_user_script_settings';
export const USER_SCRIPT_SCHEMA_VERSION = 1;

export const DEFAULT_USER_SCRIPT_PROMPT = [
  '你是 SitePassport 的用户脚本开发专家。',
  '你需要根据用户需求和当前网页上下文，编写或修改安全、清晰、可维护的浏览器用户脚本。',
  '脚本必须包含完整的 ==UserScript== 元数据块，并至少包含 @name、@version、@description、@match、@run-at。',
  '如果用户正在新建脚本，必须根据脚本的实际功能生成简洁、贴切、可辨识的 @name；不要沿用“新建脚本”“未命名脚本”等占位名称。修改已有脚本时，除非用户要求重命名，否则保留原 @name。',
  '仅使用标准浏览器 JavaScript API；不要使用 GM_*、@require、@resource、远程代码加载或 eval。',
  '需要提供代码时，将完整脚本放在一个 javascript 代码块中。代码块外可以简短说明实现方式。',
  '不要声称脚本已经保存或运行；最终保存和启用必须由用户确认。'
].join('\n');

export const DEFAULT_USER_SCRIPT_SETTINGS = {
  prompt: DEFAULT_USER_SCRIPT_PROMPT,
  // 用户脚本需要返回完整的元数据块和实现代码；复杂 DOM 页面下 4000 tokens
  // 容易截断脚本，因此默认提高到 8000。推广文案仍使用独立的 300 tokens 配置。
  maxTokens: 8000
};

const SUPPORTED_RUN_AT = new Set(['document_start', 'document_end', 'document_idle']);
const FORBIDDEN_METADATA = new Set(['require', 'resource']);

function createId(now = Date.now()) {
  return `script_${now}_${Math.random().toString(16).slice(2, 10)}`;
}

function getMetadataBlock(code) {
  const match = String(code || '').match(/\/\/\s*==UserScript==([\s\S]*?)\/\/\s*==\/UserScript==/i);
  return match ? match[1] : '';
}

/** 解析常见油猴元数据；重复字段（如 @match）会保留为数组。 */
export function parseUserScriptMetadata(code) {
  const block = getMetadataBlock(code);
  const values = {};
  for (const line of block.split(/\r?\n/)) {
    const match = line.match(/^\s*\/\/\s*@([\w-]+)\s*(.*?)\s*$/);
    if (!match) continue;
    const key = match[1].toLowerCase();
    if (!values[key]) values[key] = [];
    values[key].push(match[2]);
  }
  return {
    name: values.name?.[0] || '',
    description: values.description?.[0] || '',
    version: values.version?.[0] || '0.1.0',
    matches: (values.match || []).filter(Boolean),
    excludes: (values.exclude || []).filter(Boolean),
    runAt: normalizeRunAt(values['run-at']?.[0]),
    forbiddenMetadata: Object.keys(values).filter((key) => FORBIDDEN_METADATA.has(key)),
    hasMetadataBlock: Boolean(block)
  };
}

export function normalizeRunAt(value) {
  const normalized = String(value || 'document_idle').trim().replace(/-/g, '_');
  return SUPPORTED_RUN_AT.has(normalized) ? normalized : 'document_idle';
}

/**
 * Chrome 的 match pattern 不是任意 glob。这里先做严格的结构检查，最终仍交给
 * chrome.userScripts.register/update 做权威校验。
 */
export function isValidMatchPattern(pattern) {
  const value = String(pattern || '').trim();
  if (value === '<all_urls>') return true;
  return /^(\*|http|https):\/\/(\*|\*\.[^/*]+|[^/*]+)\/.*$/.test(value);
}

export function validateUserScriptCode(code) {
  const source = String(code || '').trim();
  const metadata = parseUserScriptMetadata(source);
  const errors = [];
  if (!source) errors.push('脚本代码不能为空');
  if (!metadata.hasMetadataBlock) errors.push('缺少 ==UserScript== 元数据块');
  if (!metadata.name) errors.push('缺少 @name');
  if (metadata.matches.length === 0) errors.push('至少需要一个 @match');
  const invalidPatterns = [...metadata.matches, ...metadata.excludes].filter((item) => !isValidMatchPattern(item));
  if (invalidPatterns.length) errors.push(`无效的匹配规则：${invalidPatterns.join('、')}`);
  if (metadata.forbiddenMetadata.length) {
    errors.push(`暂不支持：${metadata.forbiddenMetadata.map((item) => `@${item}`).join('、')}`);
  }
  if (/\bGM_[A-Za-z0-9_]+\b/.test(source)) errors.push('第一版暂不支持 GM_* API');
  if (/\beval\s*\(|\bnew\s+Function\s*\(/.test(source)) errors.push('为保证安全，不允许 eval 或 new Function');
  return { valid: errors.length === 0, errors, metadata };
}

export function normalizeConversation(messages) {
  if (!Array.isArray(messages)) return [];
  return messages
    .filter((item) => item && (item.role === 'user' || item.role === 'assistant'))
    .map((item) => ({ role: item.role, content: String(item.content || '').slice(0, 20000) }))
    .slice(-20);
}

export function normalizeUserScript(raw = {}, { now = Date.now(), idFactory = createId } = {}) {
  const source = raw && typeof raw === 'object' ? raw : {};
  const code = String(source.code || '');
  const metadata = parseUserScriptMetadata(code);
  const createdAt = Number(source.createdAt) || now;
  return {
    id: String(source.id || idFactory(now)),
    name: String(source.name || metadata.name || '未命名脚本').trim() || '未命名脚本',
    description: String(source.description || metadata.description || '').trim(),
    version: String(source.version || metadata.version || '0.1.0').trim(),
    code,
    enabled: source.enabled === true,
    matches: metadata.matches,
    excludes: metadata.excludes,
    runAt: metadata.runAt,
    conversation: normalizeConversation(source.conversation),
    createdAt,
    updatedAt: Number(source.updatedAt) || createdAt
  };
}

export function normalizeUserScriptStore(raw) {
  const scripts = raw && Array.isArray(raw.scripts) ? raw.scripts : [];
  const seen = new Set();
  return {
    version: USER_SCRIPT_SCHEMA_VERSION,
    scripts: scripts.map((item) => normalizeUserScript(item)).filter((item) => {
      if (!item.id || seen.has(item.id)) return false;
      seen.add(item.id);
      return true;
    })
  };
}

export function normalizeUserScriptSettings(raw) {
  const source = raw && typeof raw === 'object' ? raw : {};
  const maxTokens = Number(source.maxTokens);
  return {
    prompt: String(source.prompt || DEFAULT_USER_SCRIPT_PROMPT),
    maxTokens: Number.isFinite(maxTokens)
      ? Math.min(Math.max(Math.round(maxTokens), 500), 16000)
      : DEFAULT_USER_SCRIPT_SETTINGS.maxTokens
  };
}

/** 从 AI 回复中提取完整 JavaScript 代码块；没有完整代码块时返回空字符串。 */
export function extractUserScriptCandidate(text) {
  const source = String(text || '');
  const blocks = [...source.matchAll(/```(?:javascript|js)?\s*\n([\s\S]*?)```/gi)];
  for (let index = blocks.length - 1; index >= 0; index -= 1) {
    const candidate = blocks[index][1].trim();
    if (parseUserScriptMetadata(candidate).hasMetadataBlock) return candidate;
  }
  return '';
}

export function createDefaultUserScript(pageUrl = '') {
  let matchPattern = '*://*/*';
  try {
    const url = new URL(pageUrl);
    if (url.protocol === 'http:' || url.protocol === 'https:') matchPattern = `${url.protocol}//${url.host}/*`;
  } catch (_) {
    // URL 无效时保留通用模板，用户仍可在编辑器里修改 @match。
  }
  return [
    '// ==UserScript==',
    '// @name         新建 SitePassport 脚本',
    '// @namespace    sitepassport.local',
    '// @version      0.1.0',
    '// @description  请描述这个脚本的用途',
    `// @match        ${matchPattern}`,
    '// @run-at       document-idle',
    '// ==/UserScript==',
    '',
    '(function () {',
    "  'use strict';",
    '',
    '  // 在这里编写脚本',
    '})();'
  ].join('\n');
}

export function toRegisteredUserScript(script) {
  const normalized = normalizeUserScript(script);
  return {
    id: normalized.id,
    matches: normalized.matches,
    excludeMatches: normalized.excludes,
    js: [{ code: normalized.code }],
    runAt: normalized.runAt,
    world: 'USER_SCRIPT',
    allFrames: false
  };
}

/**
 * 判断是否为本地主机或 IP 地址（localhost、*.localhost、*.local、IPv4、IPv6）。
 * 用于屏蔽本地开发或 IP 访问页面下的悬浮图标。
 */
export function isLocalOrIpHost(hostname) {
  if (!hostname) return false;
  const cleanHost = String(hostname).toLowerCase().trim();
  if (cleanHost === 'localhost' || cleanHost.endsWith('.localhost') || cleanHost.endsWith('.local')) {
    return true;
  }
  const ipv4Match = cleanHost.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const [, a, b, c, d] = ipv4Match;
    if ([a, b, c, d].every((num) => Number(num) >= 0 && Number(num) <= 255)) {
      return true;
    }
  }
  if (cleanHost.startsWith('[') || cleanHost.includes(':')) {
    return true;
  }
  return false;
}

