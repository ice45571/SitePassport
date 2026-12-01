(function () {
  'use strict';

  function isLocalOrIpHost(hostname) {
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

  const isWorkspacePage = window.location.protocol === 'chrome-extension:' &&
    window.location.pathname.endsWith('/workspace.html');
  const isLocalOrIpPage = !isWorkspacePage && isLocalOrIpHost(window.location.hostname);
  // 普通内容脚本只在 HTTP(S) 页面工作；扩展自己的 workspace.html 复用同一套编辑器。
  if ((!/^https?:$/.test(window.location.protocol) && !isWorkspacePage) ||
    document.getElementById('sitepassport-userscript-root')) return;
  const workspaceParams = isWorkspacePage ? new URLSearchParams(window.location.search) : null;
  const sourceTabId = Number(workspaceParams?.get('sourceTabId')) || 0;
  const sourcePageUrl = workspaceParams?.get('sourceUrl') || '';
  const sourcePageTitle = workspaceParams?.get('sourceTitle') || '目标网页';
  // 独立工作区自身是 chrome-extension:// 地址，所有脚本匹配和草稿生成都必须
  // 以打开工作区时绑定的来源网页为准。
  const targetPageUrl = isWorkspacePage ? sourcePageUrl : window.location.href;

  const root = document.createElement('div');
  root.id = 'sitepassport-userscript-root';
  const shadow = root.attachShadow({ mode: 'closed' });
  document.documentElement.appendChild(root);

  const style = document.createElement('style');
  style.textContent = `
    :host { all: initial; }
    * { box-sizing: border-box; }
    button, input, textarea, select { font: inherit; }
    .sp-fab { position:fixed;right:14px;bottom:18px;z-index:2147483646;width:32px;height:32px;font-family:"Avenir Next",Avenir,"PingFang SC","Microsoft YaHei",sans-serif; }
    .sp-launcher { width:32px;height:32px;border:1px solid rgba(148,163,184,.22);border-radius:9px;cursor:grab;touch-action:none;user-select:none;background-color:#202521;background-position:center;background-repeat:no-repeat;background-size:26px 26px;box-shadow:0 6px 18px rgba(27,38,34,.24);transition:box-shadow .2s ease,filter .2s ease; }
    .sp-fab.dragging .sp-launcher { cursor:grabbing;transform:scale(1.05); }
    .sp-fab.dragging .sp-quick-menu { opacity:0;visibility:hidden;pointer-events:none; }
    .sp-launcher:hover { box-shadow:0 10px 24px rgba(27,38,34,.32);filter:brightness(1.08); }
    .sp-launcher:focus-visible,.sp-quick-btn:focus-visible { outline:3px solid rgba(230,95,60,.3);outline-offset:2px; }
    .sp-quick-menu { position:absolute;right:0;bottom:calc(100% + 7px);display:flex;flex-direction:column;align-items:flex-end;gap:5px;opacity:0;visibility:hidden;pointer-events:none;transition:opacity .18s ease,visibility .18s; }
    .sp-quick-menu::before { content:"";position:absolute;inset:-10px -14px -14px -20px;pointer-events:auto;z-index:-1; }
    .sp-fab:hover .sp-quick-menu,.sp-fab:focus-within .sp-quick-menu,.sp-fab.menu-open .sp-quick-menu { opacity:1;visibility:visible;pointer-events:auto; }
    .sp-quick-item { position:relative;display:flex;justify-content:flex-end; }
    .sp-quick-btn { min-height:32px;border:1px solid rgba(148,163,184,.24);border-radius:9px;background:#202521;color:#f8faf9;padding:6px 10px;cursor:pointer;box-shadow:0 6px 16px rgba(27,38,34,.17);font-size:11px;font-weight:650;line-height:1.25;white-space:nowrap;transition:transform .2s ease,background-color .2s ease,border-color .2s ease; }
    .sp-quick-btn:hover { background:#313933;border-color:rgba(230,95,60,.55);transform:translateX(-2px); }
    .sp-quick-btn:active { transform:translateX(-1px) scale(.98); }
    .sp-quick-description { position:absolute;right:calc(100% + 10px);top:50%;width:max-content;max-width:min(270px,calc(100vw - 190px));padding:9px 11px;color:#3f423e;background:rgba(251,250,247,.97);border:1px solid rgba(210,205,194,.9);border-radius:9px 9px 3px 9px;box-shadow:0 12px 28px rgba(40,43,39,.16);font-size:11px;font-weight:500;line-height:1.5;text-align:left;white-space:normal;opacity:0;visibility:hidden;transform:translate(6px,-50%);pointer-events:none;transition:opacity .18s ease,transform .18s ease,visibility .18s; }
    .sp-quick-description::after { position:absolute;right:-5px;top:50%;width:8px;height:8px;content:"";background:inherit;border-top:1px solid rgba(210,205,194,.9);border-right:1px solid rgba(210,205,194,.9);transform:translateY(-50%) rotate(45deg); }
    .sp-quick-item:hover .sp-quick-description,.sp-quick-item:focus-within .sp-quick-description { opacity:1;visibility:visible;transform:translate(0,-50%); }
    .sp-overlay { position:fixed;inset:0;z-index:2147483647;display:none;background:#ebe8df;color:#20201e;font-family:"Avenir Next",Avenir,"PingFang SC","Microsoft YaHei",sans-serif;font-size:14px; }
    .sp-overlay.open { display:flex;flex-direction:column;animation:sp-workspace-in .24s ease-out; }
    .sp-target { min-width:0;max-width:min(430px,34vw);display:flex;align-items:center;gap:8px;padding:6px 10px;color:#b9bab4;background:#30312e;border:1px solid #444540;border-radius:7px;font-size:10px; }
    .sp-target::before { flex:0 0 auto;width:6px;height:6px;content:"";background:#70b98d;border-radius:50%;box-shadow:0 0 0 3px rgba(112,185,141,.12); }
    .sp-target-text { overflow:hidden;text-overflow:ellipsis;white-space:nowrap; }
    @keyframes sp-workspace-in { from { opacity:0;transform:scale(.995); } to { opacity:1;transform:none; } }
    .sp-topbar { height:64px;flex:none;display:flex;align-items:center;gap:12px;padding:0 20px;background:#242522;color:#f7f4ed;border-bottom:1px solid #393a36; }
    .sp-brand-block { display:flex;align-items:center;gap:11px;min-width:218px; }
    .sp-brand-copy { display:flex;flex-direction:column;line-height:1.15; }
    .sp-brand { font-size:15px;font-weight:700;letter-spacing:-.02em;color:#f7f4ed; }
    .sp-brand-kicker { margin-top:3px;color:#7f817a;font:9px/1.2 ui-monospace,SFMono-Regular,Menlo,monospace;letter-spacing:.12em; }
    .sp-brand-logo { width:34px;height:34px;object-fit:contain;filter:drop-shadow(0 5px 10px rgba(0,0,0,.22)); }
    .sp-title { padding-left:18px;color:#aeb0aa;border-left:1px solid #444540;font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis; }
    .sp-spacer { flex:1; }
    .sp-main { min-height:0;flex:1;display:grid;grid-template-columns:230px minmax(410px,1fr) minmax(340px,38%);gap:10px;padding:10px;background:#ebe8df; }
    .sp-sidebar,.sp-editor,.sp-chat { min-height:0;display:flex;flex-direction:column;overflow:hidden;border-radius:12px; }
    .sp-sidebar { color:#dadbd5;background:#242522;padding:18px 12px 12px;gap:12px;box-shadow:0 16px 40px rgba(76,67,52,.12); }
    .sp-section-head { display:flex;align-items:end;justify-content:space-between;gap:8px;padding:0 5px 4px; }
    .sp-section-title { color:#f7f4ed;font-size:13px;font-weight:650;letter-spacing:-.01em; }
    .sp-section-count { color:#777872;font:10px/1.2 ui-monospace,SFMono-Regular,Menlo,monospace; }
    .sp-script-list { min-height:0;flex:1;overflow:auto;display:flex;flex-direction:column;gap:5px;padding-right:2px;scrollbar-width:thin;scrollbar-color:#50514c transparent; }
    .sp-script-item { width:100%;text-align:left;border:1px solid transparent;border-radius:8px;background:transparent;color:#c8c9c3;padding:10px 11px;cursor:pointer;transition:background-color .18s ease,border-color .18s ease,transform .18s ease; }
    .sp-script-item:hover { background:#30312e;transform:translateX(2px); }
    .sp-script-item.active { color:#fff;border-color:#4a4943;background:#353632;box-shadow:inset 3px 0 #e65f3c; }
    .sp-script-name { display:block;font-size:12px;font-weight:650;white-space:nowrap;overflow:hidden;text-overflow:ellipsis; }
    .sp-script-meta { display:block;margin-top:5px;font-size:10px;color:#85867f; }
    .sp-status-dot { margin-right:2px;color:#64655f;font-size:8px; }
    .sp-status-dot.enabled { color:#6fbd8e; }
    .sp-script-match { display:inline-block;margin-top:7px;padding:2px 6px;border-radius:3px;background:#37493e;color:#a9d5b9;font:9px/1.5 ui-monospace,SFMono-Regular,Menlo,monospace;font-weight:700; }
    /* author CSS 的 display 会覆盖浏览器对 hidden 属性的默认样式，必须显式恢复隐藏。 */
    .sp-script-match[hidden],.sp-target[hidden] { display:none; }
    .sp-editor { background:#191b19;box-shadow:0 16px 40px rgba(76,67,52,.14); }
    .sp-chat { background:#f8f6f0;border:1px solid #d9d5ca;box-shadow:0 16px 40px rgba(76,67,52,.1); }
    .sp-pane-head { min-height:58px;display:flex;align-items:center;gap:8px;padding:10px 13px;border-bottom:1px solid #dcd8cd; }
    .sp-editor .sp-pane-head { border-color:#30322f;background:#222421; }
    .sp-pane-label { display:flex;flex-direction:column;line-height:1.2; }
    .sp-pane-label strong { color:#2c2d29;font-size:13px; }
    .sp-pane-label small { margin-top:4px;color:#8a887f;font:9px/1.2 ui-monospace,SFMono-Regular,Menlo,monospace;letter-spacing:.08em; }
    .sp-name-wrap { display:flex;flex-direction:column;gap:3px;min-width:140px;width:min(360px,42%); }
    .sp-input-label { color:#777872;font:9px/1.2 ui-monospace,SFMono-Regular,Menlo,monospace;letter-spacing:.1em; }
    .sp-name-input { width:100%;min-width:0;border:0;border-bottom:1px solid #51534e;border-radius:0;padding:3px 1px 5px;background:transparent;color:#f3f1eb;outline:none;font-size:13px;font-weight:650; }
    .sp-name-input:focus { border-color:#e65f3c;box-shadow:none; }
    .sp-code { min-height:0;flex:1;width:100%;resize:none;border:0;outline:0;padding:22px 24px;background:#191b19;color:#d8dbd4;caret-color:#f18567;font:12px/1.68 ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;tab-size:2;scrollbar-color:#464944 #191b19; }
    .sp-code:focus { box-shadow:inset 3px 0 #e65f3c; }
    .sp-status { min-height:38px;padding:10px 14px;border-top:1px solid #30322f;font-size:11px;color:#8d918a;background:#222421; }
    .sp-status.error { color:#e89a8f;background:#302321; }
    .sp-status.success { color:#8bc3a1;background:#213028; }
    .sp-chat-log { min-height:0;flex:1;overflow:auto;padding:18px;display:flex;flex-direction:column;gap:13px;background:radial-gradient(circle at 85% 5%,rgba(230,95,60,.07),transparent 16rem),#f8f6f0;scrollbar-color:#c7c2b7 transparent; }
    .sp-empty { margin:auto;max-width:260px;color:#98958c;text-align:center;font-size:12px;line-height:1.8;white-space:pre-line;text-wrap:balance; }
    .sp-msg { max-width:90%;padding:10px 12px;border-radius:10px;white-space:pre-wrap;word-break:break-word;font-size:12px;line-height:1.65;box-shadow:0 5px 15px rgba(74,67,54,.07); }
    .sp-msg.user { align-self:flex-end;background:#343632;color:#f9f7f1;border-bottom-right-radius:3px; }
    .sp-msg.assistant { align-self:flex-start;background:#fffdf9;border:1px solid #ded9ce;color:#3a3b37;border-bottom-left-radius:3px; }
    .sp-chat-compose { flex:none;padding:14px;border-top:1px solid #dcd8cd;background:#fbfaf7; }
    .sp-context { display:flex;align-items:flex-start;gap:7px;margin-bottom:10px;color:#76736b;font-size:10px;line-height:1.45; }
    .sp-context input { margin:1px 0 0;accent-color:#e65f3c; }
    .sp-prompt { width:100%;height:92px;resize:none;border:1px solid #d4cfc3;border-radius:8px;padding:11px 12px;background:#fff;color:#2f302d;outline:none;font-size:12px;line-height:1.55;transition:border-color .18s ease,box-shadow .18s ease; }
    .sp-prompt:focus { border-color:#e65f3c;box-shadow:0 0 0 3px rgba(230,95,60,.1); }
    .sp-actions { display:flex;gap:8px;align-items:center;margin-top:9px;flex-wrap:wrap;color:#8b887f;font-size:10px; }
    .sp-btn { min-height:34px;border:1px solid #d2cdc1;border-radius:7px;background:#f8f6f0;color:#454641;padding:7px 11px;cursor:pointer;font-weight:650;font-size:11px;white-space:nowrap;transition:transform .18s ease,background-color .18s ease,border-color .18s ease,box-shadow .18s ease; }
    .sp-btn:hover { background:#ebe8df;transform:translateY(-1px); }
    .sp-btn:active { transform:translateY(1px) scale(.98); }
    .sp-btn:focus-visible { outline:3px solid rgba(230,95,60,.25);outline-offset:2px; }
    .sp-btn.primary { border-color:#e65f3c;background:#e65f3c;color:#fff;box-shadow:0 7px 16px rgba(183,67,39,.17); }
    .sp-btn.primary:hover { border-color:#c94b2b;background:#c94b2b; }
    .sp-btn.danger { color:#b54b3e;border-color:#ead0ca;background:#f8ece8; }
    .sp-btn:disabled { opacity:.42;cursor:not-allowed;transform:none; }
    .sp-sidebar > .sp-btn.primary { width:100%;color:#f5b19e;border-color:#4b3a34;background:#352e2a;box-shadow:none; }
    .sp-sidebar > .sp-btn.primary:hover { color:#fff;border-color:#80503f;background:#44342e; }
    .sp-topbar > .sp-btn { color:#c5c6c0;border-color:#484944;background:#30312e; }
    .sp-topbar > .sp-btn:hover { color:#fff;background:#3a3b37; }
    .sp-editor .sp-pane-head > .sp-btn:not(.primary):not(.danger) { color:#d3d4ce;border-color:#484a45;background:#30322f; }
    .sp-guide-backdrop { position:absolute;inset:0;z-index:20;display:grid;place-items:center;padding:24px;background:rgba(28,29,27,.5);backdrop-filter:blur(5px); }
    .sp-guide-backdrop[hidden] { display:none; }
    .sp-guide-dialog { width:min(430px,calc(100vw - 36px));padding:28px;color:#2b2c29;background:#fbfaf7;border:1px solid #d8d3c8;border-radius:16px 16px 16px 5px;box-shadow:0 28px 80px rgba(34,33,29,.3);animation:sp-guide-in .22s ease-out; }
    @keyframes sp-guide-in { from { opacity:0;transform:translateY(8px) scale(.98); } to { opacity:1;transform:none; } }
    .sp-guide-mark { display:grid;place-items:center;width:38px;height:38px;margin-bottom:20px;color:#c94b2b;background:#f9e8e1;border-radius:10px;font:700 18px/1 ui-monospace,SFMono-Regular,Menlo,monospace; }
    .sp-guide-dialog h2 { margin:0;color:#232421;font-size:22px;line-height:1.2;letter-spacing:-.035em; }
    .sp-guide-dialog p { margin:10px 0 0;color:#706e67;font-size:12px;line-height:1.7; }
    .sp-guide-steps { margin:18px 0 0;padding:12px 14px;color:#66645e;background:#efede6;border-radius:8px;font-size:11px;line-height:1.7; }
    .sp-guide-actions { display:flex;justify-content:flex-end;gap:8px;margin-top:22px; }
    @media (max-width:1080px) { .sp-main { grid-template-columns:200px minmax(360px,1fr); }.sp-chat { position:absolute;right:10px;top:74px;bottom:10px;width:min(440px,48vw);box-shadow:-18px 0 40px rgba(56,51,42,.2); }.sp-title { display:none; } }
    @media (max-width:720px) { .sp-main { grid-template-columns:1fr;padding:7px; }.sp-sidebar { display:none; }.sp-chat { top:71px;right:7px;bottom:7px;width:calc(100vw - 14px); }.sp-brand-block { min-width:0; }.sp-name-wrap { width:100%; }.sp-pane-head { flex-wrap:wrap; }.sp-editor .sp-pane-head { min-height:96px; } }
    @media (max-width:520px) { .sp-quick-description { right:0;top:auto;bottom:calc(100% + 7px);max-width:calc(100vw - 28px);transform:translateY(5px); }.sp-quick-description::after { display:none; }.sp-quick-item:hover .sp-quick-description,.sp-quick-item:focus-within .sp-quick-description { transform:none; } }
  `;

  const fab = document.createElement('div');
  fab.className = 'sp-fab';
  if (isWorkspacePage || isLocalOrIpPage) {
    fab.style.display = 'none';
    fab.hidden = true;
  }
  const quickMenu = document.createElement('div');
  quickMenu.className = 'sp-quick-menu';
  quickMenu.setAttribute('aria-label', 'SitePassport 快捷功能');
  const launcher = document.createElement('button');
  launcher.className = 'sp-launcher';
  launcher.type = 'button';
  launcher.title = '左键打开 SitePassport AI 用户脚本工作区，右键关闭悬浮按钮（刷新页面后恢复）';
  launcher.style.backgroundImage = `url("${chrome.runtime.getURL('assets/icons/sitepassport-logo.png')}")`;

  const overlay = document.createElement('div');
  overlay.className = 'sp-overlay';
  overlay.innerHTML = `
    <header class="sp-topbar">
      <div class="sp-brand-block">
        <img class="sp-brand-logo" data-role="brand-logo" alt="SitePassport" />
        <span class="sp-brand-copy"><span class="sp-brand">SitePassport</span><span class="sp-brand-kicker">SCRIPT STUDIO</span></span>
      </div>
      <span class="sp-title">AI 用户脚本工作区</span>
      <span class="sp-spacer"></span>
      <span class="sp-target" data-role="source-target" hidden><span class="sp-target-text"></span></span>
      <button class="sp-btn" data-action="source" hidden>切回目标页 ↗</button>
      <button class="sp-btn" data-action="options">设置 ⚙</button>
      <button class="sp-btn" data-action="close">关闭</button>
    </header>
    <main class="sp-main">
      <aside class="sp-sidebar">
        <div class="sp-section-head"><div class="sp-section-title">我的脚本</div><span class="sp-section-count" data-role="script-count">0 SCRIPTS</span></div>
        <button class="sp-btn primary" data-action="new">＋ 新建脚本</button>
        <div class="sp-script-list" data-role="script-list"></div>
      </aside>
      <section class="sp-editor">
        <div class="sp-pane-head">
          <label class="sp-name-wrap"><span class="sp-input-label">SCRIPT NAME</span><input class="sp-name-input" data-role="script-name" value="新建脚本" aria-label="脚本名称" /></label>
          <span class="sp-spacer"></span>
          <button class="sp-btn" data-action="save">保存</button>
          <button class="sp-btn primary" data-action="toggle-enabled">启用</button>
          <button class="sp-btn danger" data-action="delete">删除</button>
        </div>
        <textarea class="sp-code" data-role="code" spellcheck="false"></textarea>
        <div class="sp-status" data-role="status">AI 生成的代码不会自动保存或执行。</div>
      </section>
      <section class="sp-chat">
        <div class="sp-pane-head"><span class="sp-pane-label"><strong>AI 编程助手</strong><small>DESCRIBE · GENERATE · REVIEW</small></span></div>
        <div class="sp-chat-log" data-role="chat-log"></div>
        <div class="sp-chat-compose">
          <label class="sp-context"><input type="checkbox" data-role="include-context" checked> 将当前页面的 URL、可见正文和 DOM 结构作为上下文</label>
          <textarea class="sp-prompt" data-role="prompt" placeholder="例如：在这个页面右下角添加一个返回顶部按钮。Enter 换行，Ctrl/Cmd+Enter 发送。"></textarea>
          <div class="sp-actions"><button class="sp-btn primary" data-action="send">发送给 AI</button><span data-role="chat-status"></span></div>
        </div>
      </section>
    </main>`;
  overlay.insertAdjacentHTML('beforeend', `
    <div class="sp-guide-backdrop" data-role="ai-config-guide" hidden>
      <section class="sp-guide-dialog" role="dialog" aria-modal="true" aria-labelledby="sp-ai-config-title">
        <div class="sp-guide-mark">AI</div>
        <h2 id="sp-ai-config-title">先连接你的 AI 服务</h2>
        <p>生成用户脚本需要调用你配置的 AI 平台。API Key 只会保存在本机浏览器扩展存储中。</p>
        <div class="sp-guide-steps">打开设置后，在「AI API 配置」中填写 API Key，并确认 Base URL 与模型名称。</div>
        <div class="sp-guide-actions"><button class="sp-btn" data-action="dismiss-ai-guide">稍后再说</button><button class="sp-btn primary" data-action="configure-ai">去配置 API Key →</button></div>
      </section>
    </div>`);

  fab.append(quickMenu, launcher);
  shadow.append(style, fab, overlay);
  overlay.querySelector('[data-role="brand-logo"]').src = chrome.runtime.getURL('assets/icons/sitepassport-logo.png');

  const $ = (selector) => shadow.querySelector(selector);
  const listEl = $('[data-role="script-list"]');
  const scriptCountEl = $('[data-role="script-count"]');
  const codeEl = $('[data-role="code"]');
  const statusEl = $('[data-role="status"]');
  const scriptNameEl = $('[data-role="script-name"]');
  const toggleEnabledBtn = $('[data-action="toggle-enabled"]');
  const deleteBtn = $('[data-action="delete"]');
  const chatLogEl = $('[data-role="chat-log"]');
  const promptEl = $('[data-role="prompt"]');
  const chatStatusEl = $('[data-role="chat-status"]');
  const includeContextEl = $('[data-role="include-context"]');
  const sourceTargetEl = $('[data-role="source-target"]');
  const sourceActionBtn = $('[data-action="source"]');
  const aiConfigGuideEl = $('[data-role="ai-config-guide"]');
  const configureAiBtn = $('[data-action="configure-ai"]');

  let scripts = [];
  let current = null;
  let savedCode = '';
  let savedName = '';
  let busy = false;
  const LAUNCHER_BOTTOM_STORAGE_KEY = 'floating_launcher_bottom';
  let suppressLauncherClick = false;

  /**
   * 按钮只沿垂直方向移动。使用 bottom 保存位置，可以在页面高度和视口变化时
   * 始终保持与右下角一致的坐标语义；同时将按钮限制在可视区域内。
   */
  function clampLauncherBottom(value) {
    const launcherHeight = launcher.getBoundingClientRect().height || 32;
    return Math.max(8, Math.min(Number(value) || 8, window.innerHeight - launcherHeight - 8));
  }

  function setLauncherBottom(value) {
    fab.style.bottom = `${clampLauncherBottom(value)}px`;
  }

  chrome.storage.local.get([LAUNCHER_BOTTOM_STORAGE_KEY], (data) => {
    if (Number.isFinite(data?.[LAUNCHER_BOTTOM_STORAGE_KEY])) {
      setLauncherBottom(data[LAUNCHER_BOTTOM_STORAGE_KEY]);
    }
  });

  let menuCloseTimer = null;
  const openQuickMenu = () => {
    if (menuCloseTimer) {
      clearTimeout(menuCloseTimer);
      menuCloseTimer = null;
    }
    if (!fab.classList.contains('dragging') && !isLocalOrIpPage) {
      fab.classList.add('menu-open');
    }
  };
  const closeQuickMenu = (delay = 320) => {
    if (menuCloseTimer) clearTimeout(menuCloseTimer);
    menuCloseTimer = setTimeout(() => {
      fab.classList.remove('menu-open');
      menuCloseTimer = null;
    }, delay);
  };

  fab.addEventListener('pointerenter', openQuickMenu);
  fab.addEventListener('pointerleave', () => closeQuickMenu(320));

  launcher.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 && event.pointerType === 'mouse') return;
    if (menuCloseTimer) {
      clearTimeout(menuCloseTimer);
      menuCloseTimer = null;
    }
    fab.classList.remove('menu-open');
    const startY = event.clientY;
    const startBottom = parseFloat(getComputedStyle(fab).bottom) || 18;
    let dragged = false;
    launcher.setPointerCapture(event.pointerId);

    const handleMove = (moveEvent) => {
      const deltaY = moveEvent.clientY - startY;
      if (!dragged && Math.abs(deltaY) < 5) return;
      dragged = true;
      fab.classList.add('dragging');
      setLauncherBottom(startBottom - deltaY);
      moveEvent.preventDefault();
    };

    const handleEnd = () => {
      launcher.removeEventListener('pointermove', handleMove);
      launcher.removeEventListener('pointerup', handleEnd);
      launcher.removeEventListener('pointercancel', handleEnd);
      fab.classList.remove('dragging');
      if (!dragged) return;
      suppressLauncherClick = true;
      const finalBottom = clampLauncherBottom(parseFloat(fab.style.bottom));
      chrome.storage.local.set({ [LAUNCHER_BOTTOM_STORAGE_KEY]: finalBottom });
      // click 会紧跟 pointerup 触发；延迟清除标记，避免一次拖拽意外打开工作区。
      window.setTimeout(() => { suppressLauncherClick = false; }, 0);
    };

    launcher.addEventListener('pointermove', handleMove);
    launcher.addEventListener('pointerup', handleEnd);
    launcher.addEventListener('pointercancel', handleEnd);
  });

  window.addEventListener('resize', () => {
    setLauncherBottom(parseFloat(getComputedStyle(fab).bottom) || 18);
  });

  const QUICK_SCRIPTS_STORAGE_KEY = 'floating_quick_scripts';

  function renderQuickMenu(customScripts) {
    quickMenu.textContent = '';
    (Array.isArray(customScripts) ? customScripts : []).slice(0, 30).forEach((script, index) => {
      if (!script?.id || !script?.name || !script?.code) return;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'sp-quick-btn';
      button.textContent = String(script.name).slice(0, 40);
      const item = document.createElement('div');
      item.className = 'sp-quick-item';
      const description = document.createElement('span');
      description.className = 'sp-quick-description';
      description.id = `sp-quick-description-${index}-${String(script.id).replace(/[^a-zA-Z0-9_-]/g, '')}`;
      description.setAttribute('role', 'tooltip');
      description.textContent = String(script.description || '这个脚本暂时没有填写功能描述。').slice(0, 300);
      button.setAttribute('aria-describedby', description.id);
      button.addEventListener('click', () => {
        fab.classList.remove('menu-open');
        chrome.runtime.sendMessage({ type: 'RUN_QUICK_SCRIPT', id: String(script.id) }, (response) => {
          if (chrome.runtime.lastError || !response?.ok) {
            window.alert(`快捷脚本执行失败：${response?.error || chrome.runtime.lastError?.message || '扩展后台没有响应'}`);
          }
        });
      });
      item.append(description, button);
      quickMenu.appendChild(item);
    });
  }

  let quickScripts = [];
  chrome.storage.local.get([QUICK_SCRIPTS_STORAGE_KEY], (data) => {
    quickScripts = Array.isArray(data?.[QUICK_SCRIPTS_STORAGE_KEY]) ? data[QUICK_SCRIPTS_STORAGE_KEY] : [];
    renderQuickMenu(quickScripts);
  });
  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== 'local') return;
    if (changes[QUICK_SCRIPTS_STORAGE_KEY]) quickScripts = changes[QUICK_SCRIPTS_STORAGE_KEY].newValue || [];
    if (changes[QUICK_SCRIPTS_STORAGE_KEY]) renderQuickMenu(quickScripts);
  });

  /**
   * 将 Chrome 在扩展重新加载后抛出的底层英文错误转换为可操作的中文提示。
   * 已经注入网页的内容脚本属于旧扩展实例，无法连接到新的后台进程；
   * 这种情况下必须刷新网页，让 Chrome 重新注入当前版本的内容脚本。
   */
  function normalizeRuntimeError(error) {
    const message = String((error && error.message) || error || '扩展后台没有响应');
    if (message.includes('Extension context invalidated')) {
      return new Error('扩展刚刚被更新或重新加载，请刷新当前网页后再试。');
    }
    return new Error(message);
  }

  function sendMessage(message) {
    return new Promise((resolve, reject) => {
      try {
        chrome.runtime.sendMessage(message, (response) => {
          if (chrome.runtime.lastError) return reject(normalizeRuntimeError(chrome.runtime.lastError));
          if (!response || !response.ok) return reject(normalizeRuntimeError(response?.error || '扩展后台没有响应'));
          resolve(response.data);
        });
      } catch (error) {
        // 扩展上下文失效时，sendMessage 本身也可能同步抛错，而不是进入回调。
        reject(normalizeRuntimeError(error));
      }
    });
  }

  function sendStreamingChat(message, onChunk) {
    return new Promise((resolve, reject) => {
      let port;
      try { port = chrome.runtime.connect({ name: 'sitepassport-userscript-chat' }); }
      catch (error) { reject(normalizeRuntimeError(error)); return; }
      let settled = false;
      port.onMessage.addListener((event) => {
        if (event?.type === 'chunk') onChunk(String(event.text || ''));
        if (event?.type === 'done') { settled = true; resolve(event.data); port.disconnect(); }
        if (event?.type === 'error') { settled = true; reject(normalizeRuntimeError(event.error)); port.disconnect(); }
      });
      port.onDisconnect.addListener(() => {
        if (!settled) reject(normalizeRuntimeError(chrome.runtime.lastError || 'AI 流式连接意外中断'));
      });
      try { port.postMessage(message); }
      catch (error) { reject(normalizeRuntimeError(error)); }
    });
  }

  function setStatus(text, kind = '') {
    statusEl.textContent = text;
    statusEl.className = `sp-status${kind ? ` ${kind}` : ''}`;
  }

  function hasUnsavedChanges() {
    return Boolean(current && (codeEl.value !== savedCode || scriptNameEl.value.trim() !== savedName));
  }

  function confirmDiscard() {
    return !hasUnsavedChanges() || window.confirm('当前脚本有未保存的修改，确定放弃吗？');
  }

  /**
   * 创建供 AI 分析的“渲染后 DOM”快照。
   * 相比原始页面源码，渲染后 DOM 能包含前端框架动态创建的列表和节点，
   * 更适合让 AI 判断准确的选择器、插入位置以及是否需要 MutationObserver。
   *
   * 快照保留标签层级、class、id、data-* 和 aria-* 等结构信息；但移除
   * 密码、隐藏表单字段、用户输入值、脚本和嵌入页面，避免把无关或敏感数据交给 AI。
   */
  function collectSanitizedDomSnapshot() {
    if (!document.documentElement) return '';
    const clone = document.documentElement.cloneNode(true);

    // SitePassport 自己的工作区不属于目标网站，不能让它干扰 AI 对页面结构的判断。
    clone.querySelector('#sitepassport-userscript-root')?.remove();

    // 脚本源码、样式表和第三方嵌入内容通常非常庞大，也不提供目标节点的渲染后层级。
    clone.querySelectorAll('script, style, noscript, iframe, object, embed').forEach((element) => element.remove());

    // 隐藏字段经常包含 CSRF Token、会话标识等敏感值，直接从快照中删除。
    clone.querySelectorAll('input[type="hidden"], input[type="password"]').forEach((element) => element.remove());

    // 保留控件本身及其 class/id，帮助 AI 定位表单，但不发送用户填写的内容。
    clone.querySelectorAll('input, textarea, select, option').forEach((element) => {
      element.removeAttribute('value');
      element.removeAttribute('checked');
      element.removeAttribute('selected');
      if (element.tagName === 'TEXTAREA') element.textContent = '';
    });

    // 先压缩纯格式空白，提高有效 DOM 信息密度。上限主要用于避免超大型页面
    // 超过浏览器消息通道或模型上下文的硬限制，而不是以节省 Token 为目标。
    return clone.outerHTML.replace(/>\s+</g, '><').trim().slice(0, 300000);
  }

  function collectLocalPageContext() {
    if (!includeContextEl.checked) return {};
    const description = document.querySelector('meta[name="description"]')?.content || '';
    // innerText 只读取页面可见文本，不读取 input/textarea 的 value，也不访问 Cookie 或网站存储。
    const bodyText = String(document.body?.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 50000);
    return {
      url: location.href,
      title: document.title,
      description,
      bodyText,
      domHtml: collectSanitizedDomSnapshot()
    };
  }

  /** 独立工作区通过后台向来源标签页索取最新上下文，普通网页则直接读取本页。 */
  async function collectPageContext() {
    if (!includeContextEl.checked) return {};
    if (!isWorkspacePage) return collectLocalPageContext();
    if (!sourceTabId) return {};
    return sendMessage({ type: 'USER_SCRIPT_GET_PAGE_CONTEXT', sourceTabId });
  }

  if (!isWorkspacePage) {
    chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
      if (message?.type !== 'USER_SCRIPT_COLLECT_PAGE_CONTEXT') return false;
      try { sendResponse({ ok: true, data: collectLocalPageContext() }); }
      catch (error) { sendResponse({ ok: false, error: error?.message || String(error) }); }
      return false;
    });
  }

  function renderList() {
    listEl.textContent = '';
    if (scriptCountEl) scriptCountEl.textContent = `${scripts.length} ${scripts.length === 1 ? 'SCRIPT' : 'SCRIPTS'}`;
    if (!scripts.length) {
      const empty = document.createElement('div');
      empty.className = 'sp-empty';
      empty.textContent = '还没有保存的脚本';
      listEl.appendChild(empty);
      return;
    }
    const orderedScripts = scripts.map((script, index) => ({ script, index, matches: scriptMatchesUrl(script, targetPageUrl) }))
      .sort((a, b) => Number(b.matches) - Number(a.matches) || a.index - b.index);
    orderedScripts.forEach(({ script, matches }) => {
      const button = document.createElement('button');
      button.className = `sp-script-item${current?.id === script.id ? ' active' : ''}`;
      button.type = 'button';
      button.innerHTML = `<span class="sp-script-name"></span><span class="sp-script-meta"></span><span class="sp-script-match" hidden>匹配当前网页</span>`;
      button.querySelector('.sp-script-name').textContent = script.name;
      const meta = button.querySelector('.sp-script-meta');
      meta.innerHTML = `<span class="sp-status-dot${script.enabled ? ' enabled' : ''}">●</span> ${script.enabled ? '已启用' : '未启用'}`;
      button.querySelector('.sp-script-match').hidden = !matches;
      button.addEventListener('click', () => {
        if (!confirmDiscard()) return;
        selectScript(script);
      });
      listEl.appendChild(button);
    });
  }

  function matchPatternMatchesUrl(pattern, pageUrl) {
    if (pattern === '<all_urls>') return /^https?:/.test(pageUrl);
    const match = String(pattern || '').match(/^(\*|https?|http):\/\/([^/]+)(\/.*)$/);
    if (!match) return false;
    let url;
    try { url = new URL(pageUrl); } catch (_) { return false; }
    if (match[1] !== '*' && `${match[1]}:` !== url.protocol) return false;
    const host = match[2].toLowerCase();
    const currentHost = url.hostname.toLowerCase();
    if (host !== '*' && !(host.startsWith('*.')
      ? (currentHost === host.slice(2) || currentHost.endsWith(`.${host.slice(2)}`))
      : currentHost === host)) return false;
    const pathRegex = new RegExp(`^${match[3].replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')}$`);
    return pathRegex.test(`${url.pathname}${url.search}`);
  }

  function scriptMatchesUrl(script, pageUrl) {
    const included = (script.matches || []).some((pattern) => matchPatternMatchesUrl(pattern, pageUrl));
    const excluded = (script.excludes || []).some((pattern) => matchPatternMatchesUrl(pattern, pageUrl));
    return included && !excluded;
  }

  function updateMetadataName(code, name) {
    const safeName = String(name || '').replace(/[\r\n]+/g, ' ').trim() || '未命名脚本';
    return String(code || '').replace(/^(\s*\/\/\s*@name\s+).*$/mi, (_line, prefix) => `${prefix}${safeName}`);
  }

  function renderConversation() {
    chatLogEl.textContent = '';
    const messages = current?.conversation || [];
    if (!messages.length) {
      const empty = document.createElement('div');
      empty.className = 'sp-empty';
      empty.textContent = '描述你想在当前网页实现的功能\nAI 会生成可预览的完整用户脚本';
      chatLogEl.appendChild(empty);
      return;
    }
    messages.forEach((message) => {
      const item = document.createElement('div');
      item.className = `sp-msg ${message.role}`;
      item.textContent = message.content;
      chatLogEl.appendChild(item);
    });
    chatLogEl.scrollTop = chatLogEl.scrollHeight;
  }

  function selectScript(script, draftCode) {
    current = script ? JSON.parse(JSON.stringify(script)) : {
      id: '', name: '新建脚本', description: '', code: draftCode || '', enabled: false,
      conversation: [], createdAt: Date.now(), updatedAt: Date.now()
    };
    savedCode = current.code || '';
    savedName = current.name || '新建脚本';
    codeEl.value = savedCode;
    scriptNameEl.value = savedName;
    // 编辑区不重复展示启用状态；侧边栏负责显示状态，按钮只表达下一步操作。
    toggleEnabledBtn.textContent = current.enabled ? '停用' : '启用';
    toggleEnabledBtn.className = `sp-btn ${current.enabled ? 'danger' : 'primary'}`;
    deleteBtn.disabled = !current.id;
    setStatus('AI 生成的代码不会自动保存或执行。');
    renderList();
    renderConversation();
  }

  async function loadState() {
    const state = await sendMessage({
      type: 'USER_SCRIPT_GET_STATE',
      pageUrl: targetPageUrl
    });
    scripts = state.scripts || [];
    if (current?.id) {
      const refreshed = scripts.find((item) => item.id === current.id);
      if (refreshed) return selectScript(refreshed);
    }
    if (scripts.length) selectScript(scripts[0]);
    else selectScript(null, state.draft);
    if (!state.apiAvailable) setStatus('用户脚本权限尚未开启；可以编辑草稿，但启用前需在扩展详情中允许用户脚本。', 'error');
  }

  async function saveCurrent(enabled) {
    if (!current || busy) return;
    busy = true;
    setStatus(enabled ? '正在校验、保存并启用…' : '正在校验并保存…');
    try {
      const name = scriptNameEl.value.trim() || '未命名脚本';
      const code = updateMetadataName(codeEl.value, name);
      codeEl.value = code;
      const saved = await sendMessage({
        type: 'USER_SCRIPT_SAVE',
        script: { ...current, name, code, enabled }
      });
      const index = scripts.findIndex((item) => item.id === saved.id);
      if (index >= 0) scripts[index] = saved;
      else scripts.push(saved);
      selectScript(saved);
      setStatus(enabled ? '脚本已保存并启用，刷新匹配页面后自动运行。' : '脚本已保存但未启用。', 'success');
    } catch (error) {
      setStatus(error.message, 'error');
    } finally {
      busy = false;
    }
  }

  async function sendChat() {
    const prompt = promptEl.value.trim();
    if (!prompt || busy || !current) return;
    // 在创建会话消息前检查配置，避免把可预防的设置问题渲染成一次 AI 请求失败。
    const aiConfigData = await chrome.storage.local.get(['auto_comment_ai_config']);
    const hasApiKey = Boolean(String(aiConfigData?.auto_comment_ai_config?.apiKey || '').trim());
    if (!hasApiKey) {
      aiConfigGuideEl.hidden = false;
      configureAiBtn.focus();
      return;
    }
    busy = true;
    promptEl.value = '';
    const history = current.conversation || [];
    const assistantMessage = { role: 'assistant', content: '' };
    current.conversation = [...history, { role: 'user', content: prompt }, assistantMessage];
    renderConversation();
    chatStatusEl.textContent = '正在连接 AI…';
    try {
      const pageContext = await collectPageContext();
      const result = await sendStreamingChat({
        type: 'USER_SCRIPT_CHAT', prompt, history,
        script: { ...current, code: codeEl.value },
        context: pageContext
      }, (chunk) => {
        assistantMessage.content += chunk;
        chatStatusEl.textContent = 'AI 正在输出…';
        const lastMessage = chatLogEl.lastElementChild;
        if (lastMessage) lastMessage.textContent = assistantMessage.content;
        chatLogEl.scrollTop = chatLogEl.scrollHeight;
      });
      assistantMessage.content = result.text;
      if (result.candidate) {
        codeEl.value = result.candidate;
        const generatedName = result.candidate.match(/^\s*\/\/\s*@name\s+(.+)$/mi)?.[1]?.trim();
        if (generatedName) scriptNameEl.value = generatedName;
        setStatus('AI 已生成新的代码草稿。请检查后再保存或启用。');
      } else {
        setStatus('AI 已回复，但未返回完整用户脚本，因此编辑器未被覆盖。');
      }
      renderConversation();
    } catch (error) {
      assistantMessage.content = `${assistantMessage.content ? `${assistantMessage.content}\n\n` : ''}请求失败：${error.message}`;
      renderConversation();
    } finally {
      busy = false;
      chatStatusEl.textContent = '';
    }
  }

  launcher.addEventListener('click', async () => {
    if (suppressLauncherClick) return;
    chrome.runtime.sendMessage({ type: 'OPEN_USER_SCRIPT_WORKSPACE' }, (response) => {
      if (chrome.runtime.lastError || !response?.ok) {
        window.alert(`无法打开脚本工作区：${response?.error || chrome.runtime.lastError?.message || '扩展后台没有响应'}`);
      }
    });
  });
  launcher.addEventListener('contextmenu', (event) => {
    event.preventDefault();
    event.stopPropagation();
    // 右键关闭悬浮按钮，不写入 storage；刷新页面后恢复。
    fab.style.display = 'none';
  });
  $('[data-action="close"]').addEventListener('click', () => {
    if (!confirmDiscard()) return;
    if (isWorkspacePage) window.close();
    else {
      overlay.classList.remove('open');
      if (!isLocalOrIpPage) {
        fab.style.display = '';
        fab.hidden = false;
      }
    }
  });
  sourceActionBtn.addEventListener('click', () => {
    if (!sourceTabId) return;
    sendMessage({ type: 'USER_SCRIPT_ACTIVATE_SOURCE_TAB', sourceTabId })
      .catch((error) => setStatus(error.message, 'error'));
  });
  $('[data-action="dismiss-ai-guide"]').addEventListener('click', () => {
    aiConfigGuideEl.hidden = true;
    promptEl.focus();
  });
  configureAiBtn.addEventListener('click', () => {
    sendMessage({ type: 'OPEN_AI_API_SETTINGS' })
      .then(() => { aiConfigGuideEl.hidden = true; })
      .catch((error) => setStatus(error.message, 'error'));
  });
  $('[data-action="options"]')?.addEventListener('click', () => {
    sendMessage({ type: 'OPEN_AI_API_SETTINGS' })
      .catch((error) => setStatus(error.message, 'error'));
  });
  $('[data-action="new"]').addEventListener('click', async () => {
    if (!confirmDiscard()) return;
    try {
      const state = await sendMessage({
        type: 'USER_SCRIPT_GET_STATE',
        pageUrl: targetPageUrl
      });
      selectScript(null, state.draft);
    } catch (error) { setStatus(error.message, 'error'); }
  });
  $('[data-action="save"]').addEventListener('click', () => saveCurrent(Boolean(current?.enabled)));
  toggleEnabledBtn.addEventListener('click', () => saveCurrent(!current?.enabled));
  deleteBtn.addEventListener('click', async () => {
    if (!current?.id || busy || !window.confirm(`确定删除“${current.name}”吗？`)) return;
    busy = true;
    try {
      await sendMessage({ type: 'USER_SCRIPT_DELETE', id: current.id });
      scripts = scripts.filter((item) => item.id !== current.id);
      const state = await sendMessage({ type: 'USER_SCRIPT_GET_STATE', pageUrl: location.href });
      scripts = state.scripts || [];
      selectScript(scripts[0] || null, state.draft);
      setStatus('脚本已删除。', 'success');
    } catch (error) { setStatus(error.message, 'error'); }
    finally { busy = false; }
  });
  $('[data-action="send"]').addEventListener('click', sendChat);
  promptEl.addEventListener('keydown', (event) => {
    // 普通 Enter 保留 textarea 的原生换行行为，避免用户整理多行需求时误发送。
    // Ctrl+Enter（Windows/Linux）和 Cmd+Enter（macOS）作为明确的快捷发送操作。
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      sendChat();
    }
  });

  if (isWorkspacePage) {
    fab.style.display = 'none';
    overlay.classList.add('open');
    if (sourceTabId && sourcePageUrl) {
      sourceTargetEl.hidden = false;
      sourceTargetEl.querySelector('.sp-target-text').textContent = sourcePageTitle;
      sourceTargetEl.title = sourcePageUrl;
      sourceActionBtn.hidden = false;
    } else {
      sourceTargetEl.hidden = true;
      sourceActionBtn.hidden = true;
      if (includeContextEl) {
        includeContextEl.checked = false;
        includeContextEl.disabled = true;
        includeContextEl.parentElement.title = '未绑定目标网页，无法采集页面上下文';
      }
    }
    $('[data-action="close"]').textContent = '关闭工作区';
    loadState().catch((error) => setStatus(error.message, 'error'));
  }
})();
