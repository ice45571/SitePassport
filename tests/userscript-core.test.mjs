import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  DEFAULT_USER_SCRIPT_SETTINGS,
  createDefaultUserScript,
  extractUserScriptCandidate,
  isLocalOrIpHost,
  isValidMatchPattern,
  normalizeUserScript,
  normalizeUserScriptStore,
  parseUserScriptMetadata,
  toRegisteredUserScript,
  validateUserScriptCode
} from '../userscript-core.js';

test('user script generation defaults to an output budget suitable for complete scripts', () => {
  assert.equal(DEFAULT_USER_SCRIPT_SETTINGS.maxTokens, 8000);
});

test('default AI prompt requires a descriptive name for newly generated scripts', () => {
  assert.match(DEFAULT_USER_SCRIPT_SETTINGS.prompt, /新建脚本/);
  assert.match(DEFAULT_USER_SCRIPT_SETTINGS.prompt, /简洁、贴切、可辨识的 @name/);
  assert.match(DEFAULT_USER_SCRIPT_SETTINGS.prompt, /不要沿用“新建脚本”“未命名脚本”/);
});

const validCode = `// ==UserScript==
// @name         Example helper
// @version      1.2.0
// @description  Test script
// @match        https://example.com/*
// @exclude      https://example.com/private/*
// @run-at       document-start
// ==/UserScript==
(function () { 'use strict'; document.documentElement.dataset.ready = '1'; })();`;

test('parses supported userscript metadata and normalizes run-at', () => {
  const metadata = parseUserScriptMetadata(validCode);
  assert.equal(metadata.name, 'Example helper');
  assert.deepEqual(metadata.matches, ['https://example.com/*']);
  assert.deepEqual(metadata.excludes, ['https://example.com/private/*']);
  assert.equal(metadata.runAt, 'document_start');
});

test('validates match patterns and rejects unsupported executable features', () => {
  assert.equal(isValidMatchPattern('*://*.example.com/*'), true);
  assert.equal(isValidMatchPattern('https://example.com/path/*'), true);
  assert.equal(isValidMatchPattern('https://example.com'), false);
  assert.equal(validateUserScriptCode(validCode).valid, true);
  const unsafe = validCode.replace('// @run-at', '// @require https://cdn.example/a.js\n// @run-at') + '\neval("alert(1)");';
  const validation = validateUserScriptCode(unsafe);
  assert.equal(validation.valid, false);
  assert.match(validation.errors.join(' '), /@require/);
  assert.match(validation.errors.join(' '), /eval/);
});

test('normalizes records and converts enabled code to Chrome registration shape', () => {
  const script = normalizeUserScript({ id: 'demo', code: validCode, enabled: true, conversation: [{ role: 'system', content: 'drop' }, { role: 'user', content: 'keep' }] });
  assert.equal(script.name, 'Example helper');
  assert.deepEqual(script.conversation, [{ role: 'user', content: 'keep' }]);
  assert.deepEqual(toRegisteredUserScript(script), {
    id: 'demo', matches: ['https://example.com/*'], excludeMatches: ['https://example.com/private/*'],
    js: [{ code: validCode }], runAt: 'document_start', world: 'USER_SCRIPT', allFrames: false
  });
});

test('deduplicates stored scripts while preserving legacy empty stores', () => {
  const store = normalizeUserScriptStore({ scripts: [{ id: 'same', code: validCode }, { id: 'same', code: validCode }] });
  assert.equal(store.version, 1);
  assert.equal(store.scripts.length, 1);
  assert.deepEqual(normalizeUserScriptStore(null).scripts, []);
});

test('extracts only complete userscript candidates from AI replies', () => {
  assert.equal(extractUserScriptCandidate(`说明\n\n\`\`\`javascript\n${validCode}\n\`\`\``), validCode);
  assert.equal(extractUserScriptCandidate('没有代码块'), '');
  assert.equal(extractUserScriptCandidate('```js\nalert(1)\n```'), '');
});

test('default draft binds to current HTTP origin', () => {
  const draft = createDefaultUserScript('https://www.example.com/path?q=1');
  assert.match(draft, /@match\s+https:\/\/www\.example\.com\/\*/);
  assert.equal(validateUserScriptCode(draft).valid, true);
});

test('background keeps privileged execution behind validation and restores previous registration', () => {
  const background = readFileSync(new URL('../background.js', import.meta.url), 'utf8');
  assert.match(background, /validateUserScriptCode\(script\.code\)/);
  assert.match(background, /assertUserScriptsAvailable\(\)/);
  assert.match(background, /await chrome\.userScripts\.register\(\[toRegisteredUserScript\(script\)\]\)/);
  assert.match(background, /toRegisteredUserScript\(previous\)/);
  assert.match(background, /chrome\.userScripts\.unregister/);
  assert.match(background, /context\.domHtml/);
  assert.match(background, /渲染后的 DOM 结构/);
});

test('startup user-script repair is deferred and protected from concurrent full syncs', () => {
  const background = readFileSync(new URL('../background.js', import.meta.url), 'utf8');
  assert.match(background, /activeUserScriptSync/);
  assert.match(background, /if \(activeUserScriptSync\) return activeUserScriptSync/);
  assert.match(background, /sitepassport-deferred-user-script-sync/);
  assert.match(background, /chrome\.alarms\.create/);
  assert.match(background, /Date\.now\(\) \+ 5000/);
  assert.doesNotMatch(background, /onInstalled\.addListener\(\(\) => \{\s*syncEnabledUserScripts/);
});

test('page workspace uses Shadow DOM and never evaluates editor code directly', () => {
  const panel = readFileSync(new URL('../userscript-panel.js', import.meta.url), 'utf8');
  assert.match(panel, /attachShadow\(\{ mode: 'closed' \}\)/);
  assert.match(panel, /USER_SCRIPT_SAVE/);
  assert.match(panel, /AI 生成的代码不会自动保存或执行/);
  assert.doesNotMatch(panel, /\beval\s*\(/);
  assert.doesNotMatch(panel, /new\s+Function\s*\(/);
});

test('floating launcher opens a dedicated workspace bound to the source tab', () => {
  const panel = readFileSync(new URL('../userscript-panel.js', import.meta.url), 'utf8');
  const background = readFileSync(new URL('../background.js', import.meta.url), 'utf8');
  const workspace = readFileSync(new URL('../workspace.html', import.meta.url), 'utf8');
  assert.match(panel, /OPEN_USER_SCRIPT_WORKSPACE/);
  assert.match(panel, /USER_SCRIPT_GET_PAGE_CONTEXT/);
  assert.match(panel, /USER_SCRIPT_COLLECT_PAGE_CONTEXT/);
  assert.match(panel, /切回目标页/);
  assert.match(background, /sourceTabId/);
  assert.match(background, /chrome\.action\.onClicked\.addListener/);
  assert.match(background, /workspace\.html/);
  assert.match(background, /chrome\.tabs\.sendMessage/);
  assert.match(background, /chrome\.tabs\.update\(sourceTabId, \{ active: true \}\)/);
  assert.match(workspace, /userscript-panel\.js/);
});

test('floating launcher executes all actions through the configurable quick-script store', () => {
  const panel = readFileSync(new URL('../userscript-panel.js', import.meta.url), 'utf8');
  const background = readFileSync(new URL('../background.js', import.meta.url), 'utf8');
  const defaults = readFileSync(new URL('../default-quick-scripts.js', import.meta.url), 'utf8');
  assert.match(panel, /floating_quick_scripts/);
  assert.doesNotMatch(panel, /floating_quick_searches/);
  assert.match(defaults, /平台足迹/);
  assert.match(defaults, /site:facebook\.com/);
  assert.match(defaults, /site:instagram\.com/);
  assert.match(background, /google\.com\/search\?q=/);
  assert.match(panel, /RUN_QUICK_SCRIPT/);
  assert.match(background, /chrome\.userScripts\.execute/);
  assert.match(panel, /floating_launcher_bottom/);
  assert.match(panel, /pointerdown/);
  assert.match(panel, /suppressLauncherClick/);
  assert.match(panel, /contextmenu/);
  assert.match(panel, /刷新页面后恢复/);
  assert.match(panel, /width:32px;height:32px/);
  assert.match(panel, /menu-open/);
  assert.match(panel, /sp-quick-menu::before/);
  assert.match(panel, /position:absolute;right:0;bottom:calc\(100% \+ 7px\)/);
});

test('built-in quick scripts include domain age and Wayback history actions', () => {
  const defaults = readFileSync(new URL('../default-quick-scripts.js', import.meta.url), 'utf8');
  assert.match(defaults, /查看域名注册时间/);
  assert.match(defaults, /追溯历史/);
  assert.match(defaults, /web\.archive\.org\/web\/20260000000000/);
  assert.match(defaults, /平台足迹/);
  assert.match(defaults, /sitePassport\.openGoogleSearches/);
  assert.match(defaults, /dah-status\.dah-done/);
  assert.match(defaults, /translate\(-50%,-50%\)/);
  assert.match(defaults, /个不同域名，页面共标注/);
});

test('options page provides a lightweight AI quick-script draft assistant', () => {
  const optionsHtml = readFileSync(new URL('../options.html', import.meta.url), 'utf8');
  const optionsJs = readFileSync(new URL('../options.js', import.meta.url), 'utf8');
  const background = readFileSync(new URL('../background.js', import.meta.url), 'utf8');
  assert.match(optionsHtml, /AI 快捷脚本助手/);
  assert.match(optionsHtml, /不读取当前网页内容/);
  assert.match(optionsJs, /QUICK_SCRIPT_AI_GENERATE/);
  assert.match(optionsJs, /草稿已生成，请检查后保存/);
  assert.match(background, /handleQuickScriptAiGenerate/);
  assert.match(background, /不要使用 eval 或 new Function/);
});

test('identifies localhost and IP hosts to suppress floating launcher', () => {
  assert.equal(isLocalOrIpHost('localhost'), true);
  assert.equal(isLocalOrIpHost('sub.localhost'), true);
  assert.equal(isLocalOrIpHost('app.local'), true);
  assert.equal(isLocalOrIpHost('127.0.0.1'), true);
  assert.equal(isLocalOrIpHost('0.0.0.0'), true);
  assert.equal(isLocalOrIpHost('192.168.1.1'), true);
  assert.equal(isLocalOrIpHost('10.0.0.1'), true);
  assert.equal(isLocalOrIpHost('[::1]'), true);
  assert.equal(isLocalOrIpHost('::1'), true);
  assert.equal(isLocalOrIpHost('[2001:db8::1]'), true);
  assert.equal(isLocalOrIpHost('google.com'), false);
  assert.equal(isLocalOrIpHost('github.com'), false);
  assert.equal(isLocalOrIpHost('my-localhost.com'), false);
  assert.equal(isLocalOrIpHost('localhost.org'), false);

  const panel = readFileSync(new URL('../userscript-panel.js', import.meta.url), 'utf8');
  assert.match(panel, /isLocalOrIpHost/);
  assert.match(panel, /isLocalOrIpPage/);
});
