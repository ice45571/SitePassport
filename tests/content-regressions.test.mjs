import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const contentSource = readFileSync(new URL('../content.js', import.meta.url), 'utf8');
const userScriptPanelSource = readFileSync(new URL('../userscript-panel.js', import.meta.url), 'utf8');
const optionsSource = readFileSync(new URL('../options.html', import.meta.url), 'utf8');
const manifest = JSON.parse(readFileSync(new URL('../manifest.json', import.meta.url), 'utf8'));

function getFunctionBody(name) {
  const match = new RegExp(`\\bfunction\\s+${name}\\s*\\(`).exec(contentSource);
  assert.ok(match, `${name} should exist`);
  const start = match.index;
  const braceStart = contentSource.indexOf('{', start);
  let depth = 0;
  for (let i = braceStart; i < contentSource.length; i += 1) {
    const ch = contentSource[i];
    if (ch === '{') depth += 1;
    if (ch === '}') depth -= 1;
    if (depth === 0) return contentSource.slice(braceStart + 1, i);
  }
  throw new Error(`Could not parse ${name}`);
}

test('wpDiscuz wrapper uses contenteditable fill path instead of textarea-only robust setter', () => {
  const body = getFunctionBody('tryFillCommentTextareaWithPromotion');

  assert.match(body, /targetTextarea\._isWpDiscuz/);
  assert.match(body, /setValueForEditableDiv\(targetTextarea\._realElement,\s*promotionText\)/);
});

test('wpDiscuz editor detection runs before returning null for pages without textareas', () => {
  const body = getFunctionBody('findLikelyCommentTextarea');

  assert.ok(
    body.indexOf('const wpDiscuzEditor = findWpDiscuzEditor()') < body.indexOf('if (allTextareas.length === 0) return null'),
    'wpDiscuz contenteditable editor should be checked before textarea-only early return'
  );
});

test('missing profile config path does not call floating-panel scoped setStatus', () => {
  const body = getFunctionBody('ensureAllCommentFormFieldsFilled');
  const missingConfigBlock = body.slice(body.indexOf('if (!USERNAME || !EMAIL)'), body.indexOf('// ── 步骤1'));

  assert.doesNotMatch(missingConfigBlock, /\bsetStatus\s*\(/);
});

test('BATCH_HANDLE responds immediately before async batch work starts', () => {
  const batchHandleStart = contentSource.indexOf("message.type === 'BATCH_HANDLE'");
  assert.notEqual(batchHandleStart, -1, 'BATCH_HANDLE listener should exist');
  const batchHandleBlock = contentSource.slice(batchHandleStart, contentSource.indexOf('// ==================== 批量处理任务函数', batchHandleStart));
  const ackIndex = batchHandleBlock.indexOf('_sendResponse({ ok: true, accepted: true');
  const workIndex = batchHandleBlock.indexOf('handleBatchTask(message.batchId');

  assert.ok(ackIndex >= 0, 'BATCH_HANDLE should send an immediate accepted response');
  assert.ok(workIndex >= 0, 'BATCH_HANDLE should still start async batch work');
  assert.ok(ackIndex < workIndex, 'immediate ack should be sent before async work starts');
  assert.doesNotMatch(batchHandleBlock, /return true;/);
});

test('batch task fast-probes standard comment boxes before waiting for page readiness', () => {
  const body = getFunctionBody('handleBatchTask');

  assert.match(contentSource, /function findFastStandardCommentTarget/);
  assert.match(contentSource, /textarea\[name="comment"\]/);
  assert.ok(
    body.indexOf('findFastStandardCommentTarget()') < body.indexOf('await waitForPageReady()'),
    'standard comment box probe should happen before the slow page-ready wait'
  );
});

test('batch task reports stages around slow operations', () => {
  const body = getFunctionBody('handleBatchTask');

  assert.match(contentSource, /function updateBatchStage/);
  for (const stage of ['fast_comment_probe', 'page_ready', 'comment_probe', 'ai_generation', 'fill_form', 'submit']) {
    assert.match(body, new RegExp(`updateBatchStage\\('${stage}'`));
  }
});

test('user script chat uses Enter for newline and an explicit modifier to send', () => {
  assert.match(
    userScriptPanelSource,
    /event\.key === 'Enter' && \(event\.ctrlKey \|\| event\.metaKey\)/
  );
  assert.doesNotMatch(
    userScriptPanelSource,
    /event\.key === 'Enter' && !event\.shiftKey/
  );
});

test('user script chat guides missing API configuration before creating a failed conversation', () => {
  assert.match(userScriptPanelSource, /data-role="ai-config-guide"/);
  assert.match(userScriptPanelSource, /去配置 API Key/);
  assert.match(userScriptPanelSource, /OPEN_AI_API_SETTINGS/);
  const configCheckIndex = userScriptPanelSource.indexOf("chrome.storage.local.get(['auto_comment_ai_config'])");
  const conversationWriteIndex = userScriptPanelSource.indexOf("current.conversation = [...history");
  assert.ok(configCheckIndex >= 0 && configCheckIndex < conversationWriteIndex);
});

test('user script workspace explains how to recover from an invalidated extension context', () => {
  assert.match(userScriptPanelSource, /Extension context invalidated/);
  assert.match(userScriptPanelSource, /请刷新当前网页后再试/);
});

test('user script AI receives a sanitized rendered DOM snapshot for accurate selectors', () => {
  assert.match(userScriptPanelSource, /document\.documentElement\.cloneNode\(true\)/);
  assert.match(userScriptPanelSource, /domHtml: collectSanitizedDomSnapshot\(\)/);
  assert.match(userScriptPanelSource, /input\[type="hidden"\], input\[type="password"\]/);
  assert.match(userScriptPanelSource, /script, style, noscript, iframe, object, embed/);
});

test('user script workspace streams chat and highlights current-page matches', () => {
  assert.match(userScriptPanelSource, /sitepassport-userscript-chat/);
  assert.match(userScriptPanelSource, /event\?\.type === 'chunk'/);
  assert.match(userScriptPanelSource, /匹配当前网页/);
  assert.match(userScriptPanelSource, /scriptMatchesUrl/);
  assert.match(userScriptPanelSource, /sp-status-dot\.enabled/);
  assert.match(userScriptPanelSource, /scriptMatchesUrl\(script, targetPageUrl\)/);
  assert.doesNotMatch(userScriptPanelSource, /scriptMatchesUrl\(script, location\.href\)/);
  assert.match(userScriptPanelSource, /\.sp-script-match\[hidden\].*display:none/);
});

test('user script name is editable and synchronized to the metadata block', () => {
  assert.match(userScriptPanelSource, /data-role="script-name"/);
  assert.match(userScriptPanelSource, /function updateMetadataName/);
  assert.match(userScriptPanelSource, /scriptNameEl\.value/);
});

test('user script editor uses a compact save and enable toggle toolbar', () => {
  assert.match(userScriptPanelSource, /data-action="save"/);
  assert.match(userScriptPanelSource, /data-action="toggle-enabled"/);
  assert.match(userScriptPanelSource, /current\.enabled \? '停用' : '启用'/);
  assert.doesNotMatch(userScriptPanelSource, /data-action="save-enable"/);
  assert.doesNotMatch(userScriptPanelSource, /data-action="revert"/);
  assert.doesNotMatch(userScriptPanelSource, /data-role="enabled-badge"/);
});

test('AI user script settings link to the illustrated Chrome permission guide', () => {
  assert.match(optionsSource, /https:\/\/www\.tampermonkey\.net\/faq\.php\?q=Q209/);
  assert.match(optionsSource, /允许用户脚本/);
  assert.match(optionsSource, /开发者模式/);
});

test('product UI uses the generated SitePassport logo asset', () => {
  assert.match(optionsSource, /assets\/icons\/sitepassport-logo\.png/);
  assert.match(userScriptPanelSource, /chrome\.runtime\.getURL\('assets\/icons\/sitepassport-logo\.png'\)/);
  assert.ok(
    manifest.web_accessible_resources?.some((entry) =>
      entry.resources?.includes('assets/icons/sitepassport-logo.png') && entry.matches?.includes('<all_urls>')
    ),
    'the logo injected into ordinary webpages must be declared as a web-accessible resource'
  );
});

test('provides an enable switch for auto comment and form filling', () => {
  assert.match(optionsSource, /id="autoCommentEnabled"/);
  assert.match(optionsSource, /id="autoCommentStatusBadge"/);
  assert.match(contentSource, /const AUTO_COMMENT_ENABLED_STORAGE_KEY = 'auto_comment_enabled'/);
  assert.match(contentSource, /function getAutoCommentEnabledSetting/);
  assert.match(contentSource, /const enabled = await getAutoCommentEnabledSetting\(\);/);
});

test('batch task renders and updates an in-page floating progress HUD banner', () => {
  assert.match(contentSource, /function renderBatchProgressHud/);
  assert.match(contentSource, /sitepassport-batch-hud-host/);
  assert.match(contentSource, /BATCH_STAGE_METADATA/);
  assert.match(contentSource, /FOCUS_BATCH_TAB/);

  const updateStageBody = getFunctionBody('updateBatchStage');
  assert.match(updateStageBody, /renderBatchProgressHud\(stage, detail\)/);
});

test('performClick provides a fallback timeout so background tabs do not freeze on requestAnimationFrame', () => {
  const performClickBody = getFunctionBody('performClick');
  assert.match(performClickBody, /setTimeout\(finish, 120\)/);
  assert.match(performClickBody, /requestAnimationFrame\(\(\) =>/);
});

test('legacy floating promotion panel is removed from content script', () => {
  assert.doesNotMatch(contentSource, /auto-register-qwen-panel/);
  assert.doesNotMatch(contentSource, /createOrToggleQwenPanel/);
  assert.doesNotMatch(contentSource, /AI · 网站推广助手/);
});
