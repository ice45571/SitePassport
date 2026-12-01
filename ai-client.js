export const AI_CONFIG_STORAGE_KEY = 'auto_comment_ai_config';
export const AI_CONFIGS_STORAGE_KEY = 'auto_comment_ai_configs';

export const AI_PROVIDER_PRESETS = [
  {
    id: 'deepseek',
    name: 'DeepSeek 官方',
    baseUrl: 'https://api.deepseek.com/v1',
    model: 'deepseek-chat',
    hint: '性价比极高，推荐日常评论生成'
  },
  {
    id: 'openai',
    name: 'OpenAI 官方',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
    hint: '速度快、高可靠'
  },
  {
    id: 'siliconflow',
    name: '硅基流动 (SiliconFlow)',
    baseUrl: 'https://api.siliconflow.cn/v1',
    model: 'deepseek-ai/DeepSeek-V3',
    hint: '国内直连高速，支持 DeepSeek 等多模型'
  },
  {
    id: 'moonshot',
    name: 'Kimi / Moonshot',
    baseUrl: 'https://api.moonshot.cn/v1',
    model: 'moonshot-v1-8k',
    hint: '长文本与语义理解表现好'
  },
  {
    id: 'zhipu',
    name: '智谱 GLM-4',
    baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
    model: 'glm-4-flash',
    hint: '超低成本甚至免费额度'
  },
  {
    id: 'apimart',
    name: 'API Mart',
    baseUrl: 'https://api.apimart.ai/v1',
    model: 'deepseek-v4-flash',
    hint: '免翻墙聚合网关'
  },
  {
    id: 'custom',
    name: '自定义 OpenAI 兼容接口',
    baseUrl: '',
    model: '',
    hint: '任何提供 /v1/chat/completions 的 API 代理或本地服务'
  }
];

export const DEFAULT_PROMPT_TEMPLATE = [
  '你是一个合规的网站营销与评论文案助手，为网站撰写自然、真实的评论文案。',
  '请根据我提供的“当前网站内容”进行分析和创作。',
  '',
  '【我的网站信息】',
  '网站链接：{{promotionWebsiteUrl}}',
  '网站内容：{{promotionWebsiteContent}}',
  '',
  '【输出要求】',
  '1. 我需要在当前网站发表评论，评论需要自然关联到上面的“我的网站信息”，并吸引用户访问我的网站。',
  '2. 语气可以专业但要自然、真实。',
  '3. 使用当前网站内容的主要语言作为输出语言，尽量不要使用中文，字数建议控制在 100 词左右。',
  '4. 直接给出推广文案，不要有多余的输出；只输出最终评论内容，不要输出标题、字段名、解释说明或多余格式。',
  '5.【链接格式要求】',
  'If you output any HTML link, the href attribute value MUST contain a real line break immediately before the closing double quote.',
  'Correct example:',
  '<a href="https://example.com/',
  '">点击这里</a>',
  'Wrong examples:',
  '<a href="https://example.com/">点击这里</a>',
  '<a href="https://example.com/\\n">点击这里</a>',
  'The required line break must be an actual newline character in the output, not the two characters \\ and n.'
].join('\n');

export const DEFAULT_AI_CONFIG = {
  baseUrl: 'https://api.apimart.ai/v1',
  apiKey: '',
  model: 'deepseek-v4-flash',
  temperature: 0.8,
  maxTokens: 300,
  promptTemplate: DEFAULT_PROMPT_TEMPLATE
};

function toNumber(value, fallback, { min = -Infinity, max = Infinity } = {}) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(Math.max(parsed, min), max);
}

export function normalizeAiConfig(rawConfig = {}) {
  const source = rawConfig && typeof rawConfig === 'object' ? rawConfig : {};
  const promptTemplate = String(source.promptTemplate || DEFAULT_AI_CONFIG.promptTemplate);
  // Base URL 由用户选择。这里只移除末尾的斜杠，避免后续拼接
  // `/chat/completions` 时产生双斜杠；空值仍回退到开箱即用的默认平台。
  const baseUrl = String(source.baseUrl || DEFAULT_AI_CONFIG.baseUrl).trim().replace(/\/+$/, '');

  return {
    baseUrl: baseUrl || DEFAULT_AI_CONFIG.baseUrl,
    apiKey: String(source.apiKey || '').trim(),
    model: String(source.model || DEFAULT_AI_CONFIG.model).trim() || DEFAULT_AI_CONFIG.model,
    temperature: toNumber(source.temperature, DEFAULT_AI_CONFIG.temperature, { min: 0, max: 2 }),
    maxTokens: Math.round(toNumber(source.maxTokens, DEFAULT_AI_CONFIG.maxTokens, { min: 1, max: 100000 })),
    promptTemplate
  };
}

export function normalizeAiConfigItem(rawItem = {}, fallbackId = 'default') {
  const source = rawItem && typeof rawItem === 'object' ? rawItem : {};
  const normalized = normalizeAiConfig(source);
  const id = String(source.id || fallbackId).trim() || fallbackId;
  const name = String(source.name || '').trim() || (normalized.model ? `${normalized.model} 配置` : '未命名配置');
  return {
    id,
    name,
    ...normalized
  };
}

export function normalizeAiConfigsState(rawState, legacySingleConfig) {
  const raw = rawState && typeof rawState === 'object' ? rawState : null;
  const rawItems = raw && Array.isArray(raw.items) ? raw.items : [];
  let items = rawItems
    .map((item, index) => normalizeAiConfigItem(item, `cfg_${index + 1}`))
    .filter((item) => item.id);

  if (items.length === 0) {
    if (legacySingleConfig && typeof legacySingleConfig === 'object' && Object.keys(legacySingleConfig).length > 0) {
      items.push(normalizeAiConfigItem({ ...legacySingleConfig, id: 'default', name: '默认配置' }, 'default'));
    } else {
      items.push(normalizeAiConfigItem({ id: 'default', name: '默认配置' }, 'default'));
    }
  }

  const activeId = raw && items.some((item) => item.id === raw.activeId)
    ? raw.activeId
    : items[0].id;

  return {
    version: 1,
    activeId,
    items
  };
}

export function getActiveAiConfig(configsState) {
  if (!configsState || !Array.isArray(configsState.items) || configsState.items.length === 0) {
    return normalizeAiConfigItem({ id: 'default', name: '默认配置' });
  }
  const found = configsState.items.find((item) => item.id === configsState.activeId);
  return found || configsState.items[0];
}

export function renderPromptTemplate(template, context = {}) {
  const values = context && typeof context === 'object' ? context : {};
  return String(template || '').replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_match, key) => {
    const value = values[key];
    return value === undefined || value === null ? '' : String(value);
  });
}

export function buildPromotionMessages({
  promptTemplate,
  promotionWebsiteUrl,
  promotionWebsiteContent,
  pageUrl,
  title,
  description,
  bodyText
} = {}) {
  const context = {
    promotionWebsiteUrl: promotionWebsiteUrl || '未配置网站链接',
    promotionWebsiteContent: promotionWebsiteContent || '未配置网站内容',
    pageUrl: pageUrl || '',
    pageTitle: title || '',
    pageDescription: description || '',
    pageBodyText: bodyText || ''
  };

  const systemPrompt = renderPromptTemplate(promptTemplate || DEFAULT_PROMPT_TEMPLATE, context);
  const pageContext = [
    '【当前网站内容】',
    `页面链接：${context.pageUrl || '未提供'}`,
    `页面标题：${context.pageTitle || '未提供'}`,
    `页面描述：${context.pageDescription || '未提供'}`,
    '',
    '页面正文摘录：',
    context.pageBodyText || '未提供'
  ].join('\n');

  return [
    { role: 'system', content: systemPrompt },
    { role: 'user', content: pageContext }
  ];
}

function getResponseData(json) {
  if (json && json.data && typeof json.data === 'object') return json.data;
  return json || {};
}

export function extractChatCompletionText(json) {
  const data = getResponseData(json);
  const text = data.choices &&
    data.choices[0] &&
    data.choices[0].message &&
    data.choices[0].message.content;

  return text === undefined || text === null ? '' : String(text);
}

export function extractUsage(json) {
  const data = getResponseData(json);
  const usage = data.usage && typeof data.usage === 'object' ? data.usage : {};
  return {
    prompt_tokens: Number.isFinite(Number(usage.prompt_tokens)) ? Number(usage.prompt_tokens) : 0,
    completion_tokens: Number.isFinite(Number(usage.completion_tokens)) ? Number(usage.completion_tokens) : 0,
    total_tokens: Number.isFinite(Number(usage.total_tokens)) ? Number(usage.total_tokens) : 0
  };
}

function getErrorMessage(json, status) {
  if (json && json.error) {
    if (typeof json.error === 'string') return json.error;
    if (json.error.message) return String(json.error.message);
  }
  if (json && json.message) return String(json.message);
  return `AI API request failed with status ${status}`;
}

function getChatCompletionEndpoint(baseUrl) {
  try {
    const parsedBaseUrl = new URL(baseUrl);
    if (parsedBaseUrl.protocol !== 'https:' && parsedBaseUrl.protocol !== 'http:') throw new Error('unsupported protocol');
    return `${baseUrl}/chat/completions`;
  } catch (_) {
    throw new Error('API Base URL 无效，请填写完整的 http:// 或 https:// 地址。');
  }
}

function validateChatRequest(normalized, messages) {
  if (!normalized.apiKey) throw new Error('请先在扩展设置页填写 AI API Key。');
  if (!Array.isArray(messages) || messages.length === 0) throw new Error('AI 请求缺少 messages。');
}

export async function requestChatCompletion({ config, messages, fetchImpl = fetch } = {}) {
  const normalized = normalizeAiConfig(config);
  validateChatRequest(normalized, messages);
  const endpoint = getChatCompletionEndpoint(normalized.baseUrl);

  const response = await fetchImpl(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${normalized.apiKey}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      model: normalized.model,
      messages,
      temperature: normalized.temperature,
      max_tokens: normalized.maxTokens,
      stream: false
    })
  });

  const json = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(getErrorMessage(json, response.status));
  }

  const text = extractChatCompletionText(json).trim();
  if (!text) {
    throw new Error('AI API 未返回有效文案内容。');
  }

  return {
    text,
    usage: extractUsage(json),
    raw: json
  };
}

/**
 * 请求标准 OpenAI SSE 流，并在每个文本增量到达时调用 onChunk。
 * 某些兼容平台会忽略 stream=true 并直接返回 JSON，因此这里同时保留普通响应兜底。
 */
export async function requestChatCompletionStream({ config, messages, onChunk, fetchImpl = fetch } = {}) {
  const normalized = normalizeAiConfig(config);
  validateChatRequest(normalized, messages);
  const response = await fetchImpl(getChatCompletionEndpoint(normalized.baseUrl), {
    method: 'POST',
    headers: { Authorization: `Bearer ${normalized.apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: normalized.model,
      messages,
      temperature: normalized.temperature,
      max_tokens: normalized.maxTokens,
      // 只发送最通用的 stream 参数，避免部分兼容平台因不认识 stream_options 而拒绝请求。
      stream: true
    })
  });
  if (!response.ok) {
    const json = await response.json().catch(() => ({}));
    throw new Error(getErrorMessage(json, response.status));
  }

  const contentType = response.headers?.get?.('content-type') || '';
  if (!contentType.includes('text/event-stream') || !response.body) {
    const json = await response.json().catch(() => ({}));
    const text = extractChatCompletionText(json).trim();
    if (!text) throw new Error('AI API 未返回有效文案内容。');
    if (typeof onChunk === 'function') onChunk(text);
    return { text, usage: extractUsage(json), raw: json };
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let text = '';
  let usage = extractUsage({});

  const processEvent = (eventBlock) => {
    const data = eventBlock.split(/\r?\n/)
      .filter((line) => line.startsWith('data:'))
      .map((line) => line.slice(5).trimStart())
      .join('\n');
    if (!data || data === '[DONE]') return;
    let json;
    try { json = JSON.parse(data); } catch (_) { return; }
    if (json.error) throw new Error(getErrorMessage(json, response.status));
    const payload = getResponseData(json);
    const chunk = payload.choices?.[0]?.delta?.content;
    if (chunk) {
      text += String(chunk);
      if (typeof onChunk === 'function') onChunk(String(chunk));
    }
    if (payload.usage) usage = extractUsage(payload);
  };

  while (true) {
    const { value, done } = await reader.read();
    buffer += decoder.decode(value || new Uint8Array(), { stream: !done });
    const blocks = buffer.split(/\r?\n\r?\n/);
    buffer = blocks.pop() || '';
    blocks.forEach(processEvent);
    if (done) break;
  }
  if (buffer.trim()) processEvent(buffer);
  text = text.trim();
  if (!text) throw new Error('AI API 未返回有效文案内容。');
  return { text, usage };
}
