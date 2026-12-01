import test from 'node:test';
import assert from 'node:assert/strict';

import {
  DEFAULT_AI_CONFIG,
  AI_PROVIDER_PRESETS,
  buildPromotionMessages,
  normalizeAiConfig,
  normalizeAiConfigItem,
  normalizeAiConfigsState,
  getActiveAiConfig,
  requestChatCompletion,
  requestChatCompletionStream,
  renderPromptTemplate
} from '../ai-client.js';

test('normalizes AI configuration with local defaults', () => {
  const config = normalizeAiConfig({ apiKey: ' token-123 ', baseUrl: 'https://api.apimart.ai/v1/' });

  assert.equal(config.baseUrl, 'https://api.apimart.ai/v1');
  assert.equal(config.apiKey, 'token-123');
  assert.equal(config.model, 'deepseek-v4-flash');
  assert.equal(config.temperature, 0.8);
  assert.equal(config.maxTokens, 300);
  assert.ok(config.promptTemplate.includes('{{promotionWebsiteUrl}}'));
});

test('preserves a custom OpenAI-compatible base URL', () => {
  const config = normalizeAiConfig({
    apiKey: 'token-123',
    baseUrl: 'https://api.openai-compatible.example/v1'
  });

  assert.equal(config.baseUrl, 'https://api.openai-compatible.example/v1');
});

test('removes trailing slashes from a custom base URL', () => {
  const config = normalizeAiConfig({
    apiKey: 'token-123',
    baseUrl: 'https://api.openai-compatible.example/v1///'
  });

  assert.equal(config.baseUrl, 'https://api.openai-compatible.example/v1');
});

test('renders editable prompt placeholders', () => {
  const rendered = renderPromptTemplate(
    'Promote {{promotionWebsiteUrl}} with {{promotionWebsiteContent}} on {{pageTitle}}.',
    {
      promotionWebsiteUrl: 'https://example.com',
      promotionWebsiteContent: 'a product site',
      pageTitle: 'Current page'
    }
  );

  assert.equal(rendered, 'Promote https://example.com with a product site on Current page.');
});

test('builds promotion messages from site and current page context', () => {
  const messages = buildPromotionMessages({
    promptTemplate: DEFAULT_AI_CONFIG.promptTemplate,
    promotionWebsiteUrl: 'https://example.com',
    promotionWebsiteContent: 'Example helps teams publish docs.',
    pageUrl: 'https://blog.test/post',
    title: 'A useful article',
    description: 'Article summary',
    bodyText: 'This article explains documentation workflows.'
  });

  assert.equal(messages.length, 2);
  assert.equal(messages[0].role, 'system');
  assert.match(messages[0].content, /https:\/\/example\.com/);
  assert.equal(messages[1].role, 'user');
  assert.match(messages[1].content, /A useful article/);
  assert.match(messages[1].content, /documentation workflows/);
});

test('sends a non-streaming OpenAI-compatible chat completion request', async () => {
  const calls = [];
  const fakeFetch = async (url, options) => {
    calls.push({ url, options });
    return {
      ok: true,
      status: 200,
      json: async () => ({
        code: 200,
        data: {
          choices: [
            {
              message: {
                content: 'Generated comment'
              }
            }
          ],
          usage: {
            prompt_tokens: 10,
            completion_tokens: 5,
            total_tokens: 15
          }
        }
      })
    };
  };

  const result = await requestChatCompletion({
    config: normalizeAiConfig({ apiKey: 'test-key' }),
    messages: [{ role: 'user', content: 'Write a comment' }],
    fetchImpl: fakeFetch
  });

  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://api.apimart.ai/v1/chat/completions');
  assert.equal(calls[0].options.method, 'POST');
  assert.equal(calls[0].options.headers.Authorization, 'Bearer test-key');

  const payload = JSON.parse(calls[0].options.body);
  assert.equal(payload.model, 'deepseek-v4-flash');
  assert.equal(payload.stream, false);
  assert.equal(payload.max_tokens, 300);
  assert.equal(result.text, 'Generated comment');
  assert.deepEqual(result.usage, {
    prompt_tokens: 10,
    completion_tokens: 5,
    total_tokens: 15
  });
});

test('sends requests to the configured OpenAI-compatible platform', async () => {
  const calls = [];
  const fakeFetch = async (url) => {
    calls.push(url);
    return {
      ok: true,
      status: 200,
      json: async () => ({ choices: [{ message: { content: 'OK' } }] })
    };
  };

  await requestChatCompletion({
    config: normalizeAiConfig({
      apiKey: 'custom-key',
      baseUrl: 'https://custom-ai.example/v1/'
    }),
    messages: [{ role: 'user', content: 'Test connection' }],
    fetchImpl: fakeFetch
  });

  assert.equal(calls[0], 'https://custom-ai.example/v1/chat/completions');
});

test('streams OpenAI-compatible SSE text chunks in arrival order', async () => {
  const encoder = new TextEncoder();
  const events = [
    'data: {"choices":[{"delta":{"content":"Hello "}}]}\n\n',
    'data: {"choices":[{"delta":{"content":"world"}}]}\n\n',
    'data: [DONE]\n\n'
  ].map((item) => encoder.encode(item));
  const fakeFetch = async (_url, options) => ({
    ok: true,
    status: 200,
    headers: { get: () => 'text/event-stream; charset=utf-8' },
    body: {
      getReader() {
        let index = 0;
        return { read: async () => index < events.length ? { value: events[index++], done: false } : { done: true } };
      }
    },
    requestOptions: options
  });
  const chunks = [];
  const result = await requestChatCompletionStream({
    config: { apiKey: 'stream-key' },
    messages: [{ role: 'user', content: 'Say hello' }],
    fetchImpl: fakeFetch,
    onChunk: (chunk) => chunks.push(chunk)
  });

  assert.deepEqual(chunks, ['Hello ', 'world']);
  assert.equal(result.text, 'Hello world');
});

test('surfaces API errors clearly', async () => {
  const fakeFetch = async () => ({
    ok: false,
    status: 401,
    json: async () => ({
      error: {
        message: 'Authentication failed, please check your API key'
      }
    })
  });

  await assert.rejects(
    requestChatCompletion({
      config: normalizeAiConfig({ apiKey: 'bad-key' }),
      messages: [{ role: 'user', content: 'Hello' }],
      fetchImpl: fakeFetch
    }),
    /Authentication failed/
  );
});

test('normalizes individual AI config item and assigns sensible name fallback', () => {
  const item = normalizeAiConfigItem({
    model: 'gpt-4o-mini',
    baseUrl: 'https://api.openai.com/v1/',
    apiKey: 'sk-test'
  }, 'openai_cfg');

  assert.equal(item.id, 'openai_cfg');
  assert.equal(item.name, 'gpt-4o-mini 配置');
  assert.equal(item.baseUrl, 'https://api.openai.com/v1');
  assert.equal(item.apiKey, 'sk-test');
});

test('normalizes multi-config state migrating from legacy single config', () => {
  const legacy = {
    baseUrl: 'https://api.deepseek.com/v1',
    apiKey: 'ds-123',
    model: 'deepseek-chat'
  };

  const state = normalizeAiConfigsState(null, legacy);
  assert.equal(state.version, 1);
  assert.equal(state.activeId, 'default');
  assert.equal(state.items.length, 1);
  assert.equal(state.items[0].id, 'default');
  assert.equal(state.items[0].apiKey, 'ds-123');
  assert.equal(state.items[0].model, 'deepseek-chat');

  const active = getActiveAiConfig(state);
  assert.equal(active.id, 'default');
  assert.equal(active.apiKey, 'ds-123');
});

test('preserves multi-config state and retrieves chosen active config', () => {
  const rawState = {
    activeId: 'cfg_2',
    items: [
      { id: 'cfg_1', name: 'OpenAI 备用', model: 'gpt-4o-mini', apiKey: 'sk-1' },
      { id: 'cfg_2', name: 'DeepSeek 主力', model: 'deepseek-chat', apiKey: 'sk-2' }
    ]
  };

  const state = normalizeAiConfigsState(rawState);
  assert.equal(state.activeId, 'cfg_2');
  assert.equal(state.items.length, 2);

  const active = getActiveAiConfig(state);
  assert.equal(active.id, 'cfg_2');
  assert.equal(active.name, 'DeepSeek 主力');
  assert.equal(active.apiKey, 'sk-2');
});

test('includes standard OpenAI provider presets', () => {
  assert.ok(AI_PROVIDER_PRESETS.length >= 5);
  const ids = AI_PROVIDER_PRESETS.map((p) => p.id);
  assert.ok(ids.includes('deepseek'));
  assert.ok(ids.includes('openai'));
  assert.ok(ids.includes('siliconflow'));
  assert.ok(ids.includes('moonshot'));
  assert.ok(ids.includes('zhipu'));
});
