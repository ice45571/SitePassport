import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const batchSource = readFileSync(new URL('../batch.js', import.meta.url), 'utf8');
const batchHtml = readFileSync(new URL('../batch.html', import.meta.url), 'utf8');

function getFunctionBody(source, name) {
  const match = new RegExp(`\\bfunction\\s+${name}\\s*\\(`).exec(source);
  assert.ok(match, `${name} should exist`);
  const start = match.index;
  const braceStart = source.indexOf('{', start);
  let depth = 0;
  for (let i = braceStart; i < source.length; i += 1) {
    const ch = source[i];
    if (ch === '{') depth += 1;
    if (ch === '}') depth -= 1;
    if (depth === 0) return source.slice(braceStart + 1, i);
  }
  throw new Error(`Could not parse ${name}`);
}

function getStatsHeaderLabels() {
  const headerStart = batchHtml.indexOf('<span class="stats-count-label"');
  assert.notEqual(headerStart, -1, 'stats table section should exist');
  const theadStart = batchHtml.indexOf('<thead>', headerStart);
  const theadEnd = batchHtml.indexOf('</thead>', theadStart);
  const thead = batchHtml.slice(theadStart, theadEnd);
  return [...thead.matchAll(/<th>([^<]+)<\/th>/g)].map((match) => match[1].trim());
}

test('stats result table header matches rendered profile and url columns', () => {
  assert.deepEqual(getStatsHeaderLabels(), [
    '#',
    '站点',
    '目标页面',
    '结果',
    '错误信息',
    'AI 生成内容',
    '耗时',
    '时间'
  ]);
});

test('stats success rate counts only newly successful submissions', () => {
  const body = getFunctionBody(batchSource, 'renderStats');

  assert.match(body, /const successRate = total > 0 \? Math\.round\(\(success \/ total\) \* 100\) : 0;/);
  assert.doesNotMatch(body, /success \+ skipped/);
});

test('batch timeout defaults to 180 seconds and uses a named constant', () => {
  const body = getFunctionBody(batchSource, 'loadTimeoutSetting');

  assert.match(batchSource, /const DEFAULT_BATCH_TIMEOUT_SECONDS = 180;/);
  assert.match(body, /DEFAULT_BATCH_TIMEOUT_SECONDS/);
});

test('timeout result includes the active processing stage', () => {
  const body = getFunctionBody(batchSource, 'checkTimeouts');

  assert.match(batchSource, /function updateTabStage/);
  assert.match(batchSource, /function getTimeoutErrorMessage/);
  assert.match(body, /getTimeoutErrorMessage\(info\)/);
});

test('benign async message-channel closure does not immediately mark the URL failed', () => {
  const body = getFunctionBody(batchSource, 'openNextTab');

  assert.match(batchSource, /function isBenignBatchMessageClosureError/);
  assert.match(body, /isBenignBatchMessageClosureError\(err\)/);
});

test('batch page persists completed send results into independent history storage', () => {
  const body = getFunctionBody(batchSource, 'onAllCompleted');

  assert.match(batchSource, /const BATCH_HISTORY_STORAGE_KEY = 'batch_history_runs';/);
  assert.match(batchSource, /function saveBatchHistoryRun/);
  assert.match(body, /await saveBatchHistoryRun\(\)/);
});

test('batch page loads and renders historical send results on startup', () => {
  const initBody = getFunctionBody(batchSource, 'init');

  assert.match(batchHtml, /id="historyPanel"/);
  assert.match(batchHtml, /id="historyTableBody"/);
  assert.match(batchSource, /function loadBatchHistory/);
  assert.match(batchSource, /function renderHistory/);
  assert.match(initBody, /await loadBatchHistory\(\)/);
});

test('clearing the current batch does not delete historical send results', () => {
  const body = getFunctionBody(batchSource, 'clearBatch');

  assert.doesNotMatch(body, /BATCH_HISTORY_STORAGE_KEY/);
  assert.doesNotMatch(body, /batch_history_runs/);
});

test('idle page can still show viewed historical result details', () => {
  const body = getFunctionBody(batchSource, 'updateUI');

  assert.match(body, /const hasStatsResults = getStatsResults\(\)\.length > 0;/);
  assert.match(body, /footerActions\.style\.display = \(isIdle && !hasStatsResults\) \? 'none' : 'flex';/);
  assert.match(body, /if \(hasStatsResults\)/);
});

test('cleared history is not repopulated from legacy current-batch storage', () => {
  const loadBody = getFunctionBody(batchSource, 'loadBatchHistory');
  const clearBody = getFunctionBody(batchSource, 'clearBatchHistory');

  assert.match(loadBody, /const shouldImportLegacy = !Array\.isArray\(data\[BATCH_HISTORY_STORAGE_KEY\]\);/);
  assert.match(clearBody, /chrome\.storage\.local\.set\(\{ \[BATCH_HISTORY_STORAGE_KEY\]: \[\] \}/);
});

test('batch execution updates action badge and tab title with progress', () => {
  const updateStatsUIBody = getFunctionBody(batchSource, 'updateStatsUI');
  assert.match(batchSource, /function updateActionBadge/);
  assert.match(updateStatsUIBody, /document\.title = `\[\${processed}\/\${totalCount} - \${percent}%\] 批量自动化 · SitePassport`/);
  assert.match(updateStatsUIBody, /updateActionBadge\(`\${processed}\/\${totalCount}`, '#e65f3c'\)/);
  assert.match(updateStatsUIBody, /updateActionBadge\('✓', '#10b981'\)/);
});

test('batch dispatch sends progress counters to target tab for in-page HUD', () => {
  assert.match(batchSource, /currentIndex: urlIndex \+ 1/);
  assert.match(batchSource, /totalCount/);
});

test('batch export includes result, detail status, error message, elapsed time, and AI content', () => {
  const exportBody = getFunctionBody(batchSource, 'exportResults');
  assert.match(exportBody, /'运行结果'/);
  assert.match(exportBody, /'详细状态'/);
  assert.match(exportBody, /'错误信息'/);
  assert.match(exportBody, /'耗时\(秒\)'/);
  assert.match(exportBody, /'AI生成内容'/);
  assert.match(exportBody, /'执行时间'/);
  assert.match(exportBody, /getResultText\(r\.result\)/);
});

test('batch openNextTab performs pre-flight deduplication check against historical successes', () => {
  assert.match(batchSource, /function findPreviousSuccessfulComment/);
  const openNextTabBody = getFunctionBody(batchSource, 'openNextTab');
  assert.match(openNextTabBody, /findPreviousSuccessfulComment\(url/);
  assert.match(openNextTabBody, /already_commented/);
});

test('resumeBatch cleans up interrupted manual termination items to retry them cleanly', () => {
  const resumeBody = getFunctionBody(batchSource, 'resumeBatch');
  assert.match(resumeBody, /r\.errorMessage === '手动终止'/);
  assert.match(resumeBody, /localResults = localResults\.filter/);
});

test('batch CSV parsing flexibly detects URL columns from aliases and raw links without rigid constraints', () => {
  assert.match(batchSource, /function detectCsvColumns/);
  assert.match(batchSource, /function isLikelyUrlCandidate/);
  assert.match(batchSource, /target url/);
  assert.match(batchSource, /link/);
  assert.match(batchSource, /referring page url/);
  assert.match(batchHtml, /智能格式适配/);
});

test('detectCsvColumns does not falsely match 页面AS as a URL column', () => {
  // Extract detectCsvColumns, parseCSVLine and isLikelyUrlCandidate functions from batchSource
  const fnMatch = /function detectCsvColumns[\s\S]*?\n\}/.exec(batchSource);
  const isLikelyMatch = /function isLikelyUrlCandidate[\s\S]*?\n\}/.exec(batchSource);
  const parseMatch = /function parseCSVLine[\s\S]*?\n\}/.exec(batchSource);
  assert.ok(fnMatch && isLikelyMatch && parseMatch);

  const sandbox = new Function(`
    ${isLikelyMatch[0]}
    ${parseMatch[0]}
    ${fnMatch[0]}
    return detectCsvColumns;
  `)();

  const lines = [
    '页面AS,原URL,URL对应域名,目标域名,类型,外部链接数量,自动评论运行结果',
    '56,https://bevcooks.com/2012/03/crispy-baked-avocado-fries/,bevcooks.com,example.com,dofollow,1,',
    '56,https://bevcooks.com/2013/05/skillet-cheesy-chickpeas/,bevcooks.com,example.com,dofollow,1,'
  ];

  const result = sandbox(lines);
  assert.equal(result.colUrl, 1, '原URL should be detected as column index 1, NOT 页面AS');
  assert.equal(result.colDomain, 2, 'URL对应域名 should be detected as column index 2');
});

test('formatTime includes year-month-day and handles invalid dates', () => {
  const fnMatch = /function formatTime[\s\S]*?\n\}/.exec(batchSource);
  assert.ok(fnMatch, 'formatTime should exist');

  const formatTime = new Function(`
    ${fnMatch[0]}
    return formatTime;
  `)();

  assert.equal(formatTime(new Date(2026, 3, 5, 8, 9, 7)), '2026-04-05 08:09:07');
  assert.equal(formatTime(new Date(NaN)), '—');
});
