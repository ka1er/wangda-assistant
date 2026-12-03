import { isTaskComplete } from './queue.js';
import { getStorageStatus } from './knowledge-storage.js';
import { formatTimestamp, buildKnowledgeMarkdown, formatSubtitleDiagnosticsText, sanitizeCompleteText } from './knowledge-vtt.js';
import { buildSegmentIndex, verifyCitation, tokenizeTextWithCitations, normalizeCitationCompareText } from './knowledge-citations.js';
import { createKnowledgeService, getAiProviderPreset, resolveAiProtocol, normalizeAiBaseUrl, WD_AI_PRIVACY_NOTICE, WD_AI_PROVIDERS } from './knowledge-ai.js';
import { sectionHasSubtitle, loadSectionChat, saveSectionChat, createSectionChatSession, switchSectionChatSession, clearSectionChat, askSectionQuestion, loadSectionQuiz, saveSectionQuiz, gradeSectionQuiz, submitSectionQuizAttempt, generateSectionQuiz, buildWrongQuestionDeepDivePrompt, mountSectionGuideButtons, mountSubjectCourseGuideBadges, WD_NO_SUBTITLE_TOOLTIP, WD_PENDING_GUIDE_TOOLTIP } from './knowledge-tutor.js';
import { renderKnowledgeMindmap } from './knowledge-map.js';

export function createPanel(win, controller, version, knowledge = null) {
  const document = win.document;
  const existing = document.getElementById('wangda-assistant');
  if (existing?.wdPanel) return existing.wdPanel;
  const kg = knowledge || createKnowledgeService({ win, pageWin: win, controller });
  const host = document.createElement('div');
  host.id = 'wangda-assistant';
  host.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:2147483646;';
  const stopHostBubble = event => { event.stopPropagation(); };
  for (const type of ['click', 'dblclick', 'mousedown', 'mouseup', 'pointerdown', 'pointerup', 'contextmenu']) {
    host.addEventListener(type, stopHostBubble);
  }
  const root = host.attachShadow({ mode: 'open' });
  const wdUiThemeKey = 'wangda-assistant.ui.theme';
  const loadUiTheme = () => {
    try {
      const val = win.localStorage?.getItem?.(wdUiThemeKey);
      return ['auto', 'light', 'dark'].includes(val) ? val : 'auto';
    } catch { return 'auto'; }
  };
  const applyUiTheme = mode => {
    const valid = ['auto', 'light', 'dark'].includes(mode) ? mode : 'auto';
    host.dataset.theme = valid;
    try { win.localStorage?.setItem?.(wdUiThemeKey, valid); } catch { /* ignore */ }
    return valid;
  };
  host.dataset.theme = loadUiTheme();
  const element = (tag, text = '', parent = root) => { const node = document.createElement(tag); node.textContent = text; parent.append(node); return node; };
  element('style', [
    '/* Hallmark · checked: 2026-11-30 · genre: editorial (inferred) · shape: app screen · modes: light+dark · built: the project · redesign: polish · v2.0.0 */',
    ':host{all:initial;color-scheme:light;--bg:#FAF8F4;--surface:#F2EFE8;--surface-2:#EAE5DB;--surface-hover:#E3DDD1;--border:#E3DDD2;--border-strong:#C9BFB0;--text:#1C1B19;--text-2:#4A453E;--text-3:#5D574E;--accent:#1E3A5F;--accent-hover:#152B47;--accent-ink:#FAF8F4;--accent-soft:#E9EEF4;--accent-border:rgba(30,58,95,.28);--accent-text:#1E3A5F;--select-bg:#F4EFE1;--select-border:#DFD5BC;--success:#246340;--success-soft:#EDF5F0;--success-border:rgba(36,99,64,.26);--warn:#A83A27;--warn-solid:#A83A27;--warn-ink:#FAF8F4;--warn-soft:#FBF1EE;--warn-border:#E8CEC6;--danger:#A83A27;--danger-solid:#A83A27;--danger-hover:#8C2E1E;--danger-ink:#FAF8F4;--danger-soft:#FBF1EE;--danger-border:#E8CEC6;--disabled-bg:#F2EFE8;--disabled-text:#787268;--disabled-border:#DDD6CA;--tip-bg:#1C1B19;--tip-text:#FAF8F4;--tip-border:rgba(250,248,244,.16);--tip-shadow:0 6px 16px rgba(28,27,25,.24);--backdrop:rgba(16,18,22,.56);--hover-tint:rgba(28,27,25,.05);--mark:#EFE0AE;--mark-text:#1C1B19;--cache:#5D574E;--cache-soft:#EAE5DB;--ring:#1E3A5F;--skeleton-base:#EAE5DB;--skeleton-shine:#F6F3EC;--space-3xs:2px;--space-2xs:4px;--space-xs:8px;--space-sm:12px;--space-md:16px;--space-lg:20px;--space-xl:24px;--dur-micro:120ms;--dur-short:200ms;--ease-out:cubic-bezier(.22,1,.36,1);--ease-in:cubic-bezier(.4,0,1,1);--radius-xs:2px;--radius-sm:3px;--radius-md:4px;--radius-lg:4px;--shadow-panel:0 8px 18px rgba(28,27,25,.14),0 1px 4px rgba(28,27,25,.08);--shadow-modal:0 12px 22px rgba(10,12,16,.32),0 2px 8px rgba(10,12,16,.14);--map-root-bg:#1E3A5F;--map-root-text:#FAF8F4;--map-branch-bg:#F2EFE8;--map-branch-border:#B8AEA0;--map-node-bg:#FAF8F4;--map-node-border:#D5CEC2;--map-text:#1C1B19;--map-link:#1E3A5F;--map-edge:#B8AEA0;--serif:"Songti SC","Noto Serif SC","Source Han Serif CN","STSong",Georgia,serif;--sans:-apple-system,BlinkMacSystemFont,"PingFang SC","Hiragino Sans GB","Microsoft YaHei",system-ui,sans-serif;--mono:ui-monospace,SFMono-Regular,Menlo,Monaco,monospace;color:var(--text);font:13px/1.55 var(--sans);-webkit-font-smoothing:antialiased}',
    '@media (prefers-color-scheme:dark){:host(:not([data-theme="light"])){color-scheme:dark;--bg:#181715;--surface:#201E1B;--surface-2:#282521;--surface-hover:#312D28;--border:rgba(236,232,223,.13);--border-strong:rgba(236,232,223,.26);--text:#ECE8DF;--text-2:#C9C2B6;--text-3:#ADA598;--accent:#2C507A;--accent-hover:#386294;--accent-ink:#FAF8F4;--accent-soft:rgba(123,163,204,.14);--accent-border:rgba(154,192,230,.34);--accent-text:#9AC0E6;--select-bg:rgba(239,224,174,.10);--select-border:rgba(239,224,174,.24);--success:#6BC490;--success-soft:rgba(107,196,144,.12);--success-border:rgba(107,196,144,.28);--warn:#E28572;--warn-solid:#B23F2B;--warn-ink:#FAF8F4;--warn-soft:rgba(226,133,114,.12);--warn-border:rgba(226,133,114,.30);--danger:#E28572;--danger-solid:#B23F2B;--danger-hover:#983423;--danger-ink:#FAF8F4;--danger-soft:rgba(226,133,114,.14);--danger-border:rgba(226,133,114,.34);--disabled-bg:#1F1D1A;--disabled-text:#9E968A;--disabled-border:rgba(236,232,223,.18);--tip-bg:#2E2B26;--tip-text:#FAF8F4;--tip-border:rgba(236,232,223,.26);--tip-shadow:0 8px 18px rgba(0,0,0,.48);--backdrop:rgba(8,9,11,.72);--hover-tint:rgba(236,232,223,.08);--mark:rgba(224,189,102,.28);--mark-text:#FAF6EC;--cache:#BEB7AA;--cache-soft:#282521;--ring:#9AC0E6;--skeleton-base:#26231F;--skeleton-shine:#312D28;--shadow-panel:0 10px 20px rgba(0,0,0,.44),0 1px 4px rgba(0,0,0,.28);--shadow-modal:0 14px 22px rgba(0,0,0,.58),0 2px 8px rgba(0,0,0,.34);--map-root-bg:#2C507A;--map-root-text:#FAF8F4;--map-branch-bg:#26231F;--map-branch-border:rgba(236,232,223,.26);--map-node-bg:#1D1B18;--map-node-border:rgba(236,232,223,.18);--map-text:#ECE8DF;--map-link:#9AC0E6;--map-edge:rgba(236,232,223,.30)}}',
    ':host([data-theme="dark"]){color-scheme:dark;--bg:#181715;--surface:#201E1B;--surface-2:#282521;--surface-hover:#312D28;--border:rgba(236,232,223,.13);--border-strong:rgba(236,232,223,.26);--text:#ECE8DF;--text-2:#C9C2B6;--text-3:#ADA598;--accent:#2C507A;--accent-hover:#386294;--accent-ink:#FAF8F4;--accent-soft:rgba(123,163,204,.14);--accent-border:rgba(154,192,230,.34);--accent-text:#9AC0E6;--select-bg:rgba(239,224,174,.10);--select-border:rgba(239,224,174,.24);--success:#6BC490;--success-soft:rgba(107,196,144,.12);--success-border:rgba(107,196,144,.28);--warn:#E28572;--warn-solid:#B23F2B;--warn-ink:#FAF8F4;--warn-soft:rgba(226,133,114,.12);--warn-border:rgba(226,133,114,.30);--danger:#E28572;--danger-solid:#B23F2B;--danger-hover:#983423;--danger-ink:#FAF8F4;--danger-soft:rgba(226,133,114,.14);--danger-border:rgba(226,133,114,.34);--disabled-bg:#1F1D1A;--disabled-text:#9E968A;--disabled-border:rgba(236,232,223,.18);--tip-bg:#2E2B26;--tip-text:#FAF8F4;--tip-border:rgba(236,232,223,.26);--tip-shadow:0 8px 18px rgba(0,0,0,.48);--backdrop:rgba(8,9,11,.72);--hover-tint:rgba(236,232,223,.08);--mark:rgba(224,189,102,.28);--mark-text:#FAF6EC;--cache:#BEB7AA;--cache-soft:#282521;--ring:#9AC0E6;--skeleton-base:#26231F;--skeleton-shine:#312D28;--shadow-panel:0 10px 20px rgba(0,0,0,.44),0 1px 4px rgba(0,0,0,.28);--shadow-modal:0 14px 22px rgba(0,0,0,.58),0 2px 8px rgba(0,0,0,.34);--map-root-bg:#2C507A;--map-root-text:#FAF8F4;--map-branch-bg:#26231F;--map-branch-border:rgba(236,232,223,.26);--map-node-bg:#1D1B18;--map-node-border:rgba(236,232,223,.18);--map-text:#ECE8DF;--map-link:#9AC0E6;--map-edge:rgba(236,232,223,.30)}',
    '*{box-sizing:border-box}[hidden]{display:none!important}::selection{background:var(--mark);color:var(--mark-text)}button,input,select{font:inherit;caret-color:var(--accent-text)}',
    '@keyframes wdSheetIn{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}',
    '@keyframes wdMarginFade{from{opacity:0;transform:translateY(3px)}to{opacity:1;transform:none}}',
    '@keyframes wdMenuIn{from{opacity:0;transform:translateY(-4px)}to{opacity:1;transform:none}}',
    '@keyframes wdTipIn{from{opacity:0;transform:translateY(2px)}to{opacity:1;transform:none}}',
    '@keyframes wdToastIn{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}',
    '@keyframes wdSkelShimmer{0%{background-position:200% 0}100%{background-position:-200% 0}}',
    '@keyframes wdSkelReveal{from{opacity:0}to{opacity:1}}',
    '@media (prefers-reduced-motion:reduce){*{animation-duration:.01ms!important;transition-duration:.01ms!important}}',
    'button{cursor:pointer;border:1px solid var(--border-strong);background:var(--bg);border-radius:var(--radius-sm);padding:var(--space-2xs) var(--space-xs);min-height:28px;color:var(--text);font-size:12.5px;font-weight:500;display:inline-flex;align-items:center;justify-content:center;gap:var(--space-2xs);white-space:nowrap;transition:background var(--dur-micro) var(--ease-out),border-color var(--dur-micro) var(--ease-out),color var(--dur-micro) var(--ease-out),transform var(--dur-micro) var(--ease-out)}',
    'button:hover:not(:disabled){background:var(--surface);border-color:var(--border-strong)}button:active:not(:disabled){transform:translateY(1px)}button:disabled{background:var(--disabled-bg);color:var(--disabled-text);border-color:var(--disabled-border);cursor:not-allowed}',
    'button.primary{background:var(--accent);color:var(--accent-ink);border-color:var(--accent)}button.primary:hover:not(:disabled){background:var(--accent-hover);border-color:var(--accent-hover)}button.primary:disabled{background:var(--disabled-bg);color:var(--disabled-text);border-color:var(--disabled-border);cursor:not-allowed}',
    'button.soft{background:var(--surface);color:var(--accent-text);border-color:var(--border-strong)}button.soft:hover:not(:disabled){background:var(--surface-hover);border-color:var(--accent-border)}button.soft:disabled{background:var(--disabled-bg);color:var(--disabled-text);border-color:var(--disabled-border);cursor:not-allowed}',
    'button.warn-solid{background:var(--warn-solid);color:var(--warn-ink);border-color:var(--warn-solid)}button.warn-solid:hover:not(:disabled){background:var(--danger-hover);border-color:var(--danger-hover)}button.warn-solid:disabled{background:var(--disabled-bg);color:var(--disabled-text);border-color:var(--disabled-border);cursor:not-allowed}',
    'button.danger{color:var(--danger);border-color:var(--danger-border);background:transparent}button.danger:hover:not(:disabled){background:var(--danger-soft);border-color:var(--danger)}button.danger:disabled{background:var(--disabled-bg);color:var(--disabled-text);border-color:var(--disabled-border);cursor:not-allowed}',
    'button.danger-confirm{background:var(--danger-solid);color:var(--danger-ink);border-color:var(--danger-solid)}button.danger-confirm:hover:not(:disabled){background:var(--danger-hover);border-color:var(--danger-hover)}button.danger-confirm:disabled{background:var(--disabled-bg);color:var(--disabled-text);border-color:var(--disabled-border);cursor:not-allowed}',
    'button.ghost{background:transparent;border-color:transparent;color:var(--text-2)}button.ghost:hover:not(:disabled){background:var(--surface);color:var(--text)}button.ghost:disabled{background:transparent;color:var(--disabled-text);border-color:transparent;cursor:not-allowed}',
    'section{width:360px;max-width:calc(100vw - 32px);display:flex;flex-direction:column;max-height:calc(100dvh - 32px);background:var(--bg);color:var(--text);border:1px solid var(--border-strong);border-radius:var(--radius-lg);box-shadow:var(--shadow-panel);overflow:hidden}',
    'header{flex-shrink:0;padding:var(--space-sm) var(--space-md) var(--space-xs);background:var(--bg);color:var(--text);border-bottom:1px solid var(--border)}',
    'section[data-collapsed="true"] header{border-bottom:0;padding-bottom:var(--space-sm)}',
    'header strong{font-family:var(--serif);font-size:14.5px;font-weight:700;letter-spacing:-0.01em;color:var(--text)}.brand-wrap{display:flex;align-items:center;gap:var(--space-xs)}.brand-dot{width:7px;height:7px;border-radius:999px;background:var(--text-3);flex-shrink:0;transition:background var(--dur-short) var(--ease-out)}',
    'section[data-status="running"] .brand-dot{background:var(--success)}section[data-status="attention"] .brand-dot{background:var(--warn)}',
    '.panel-nav{flex-shrink:0;display:flex;align-items:center;justify-content:space-between;gap:var(--space-xs);padding:0 var(--space-md);background:var(--surface);color:var(--text);border-bottom:1px solid var(--border)}',
    '.panel-tabs{display:flex;align-items:center;gap:var(--space-md);width:100%}',
    '.panel-tabs button{min-height:36px;padding:var(--space-2xs) 0;border:0;border-bottom:2px solid transparent;border-radius:0;background:transparent;color:var(--text-3);font-size:12.5px;font-weight:500;margin-bottom:-1px;white-space:nowrap}',
    '.panel-tabs button:hover:not(:disabled){color:var(--text);background:transparent;border-bottom-color:var(--border-strong)}',
    '.panel-tabs button[aria-selected="true"]{color:var(--text);font-weight:600;border-bottom-color:var(--accent);background:transparent}',
    '.course-actions-right{display:inline-flex;align-items:center;gap:var(--space-2xs);flex-shrink:0;margin-left:auto;align-self:center}',
    '.course-guide-wrap{position:relative;display:inline-flex;align-items:center;flex-shrink:0}',
    '.course-guide-btn{display:inline-flex;align-items:center;gap:var(--space-2xs);min-height:24px;padding:var(--space-3xs) var(--space-xs);border:1px solid var(--border-strong);border-radius:var(--radius-sm);background:var(--bg);color:var(--accent-text);font-size:11px;font-weight:500;white-space:nowrap;line-height:16px}',
    '.course-guide-btn::before{content:"§";font-family:var(--serif);font-weight:700;font-size:11px}',
    '.course-guide-btn[data-guide-state="ai"]{background:var(--accent);border-color:var(--accent);color:var(--accent-ink);font-weight:600}',
    '.course-guide-btn[data-guide-state="ai"]:hover:not(:disabled){background:var(--accent-hover);border-color:var(--accent-hover);color:var(--accent-ink)}',
    '.course-guide-btn:hover:not(:disabled){background:var(--surface);border-color:var(--accent);color:var(--accent-text)}',
    '.course-guide-btn:disabled{color:var(--disabled-text);background:var(--disabled-bg);border-color:var(--disabled-border);cursor:not-allowed}',
    '.course-guide-btn:disabled::before{color:var(--disabled-text)}',
    '.course-guide-tip{display:none;position:absolute;right:0;bottom:calc(100% + 6px);width:max-content;max-width:236px;padding:var(--space-2xs) var(--space-xs);border:1px solid var(--tip-border);border-radius:var(--radius-sm);background:var(--tip-bg);color:var(--tip-text);font-size:11.5px;line-height:1.45;font-weight:400;white-space:normal;text-align:left;box-shadow:var(--tip-shadow);pointer-events:none;z-index:40}',
    '.course-guide-tip::after{content:"";position:absolute;right:14px;top:100%;border:4px solid transparent;border-top-color:var(--tip-bg)}',
    '.course-guide-wrap:hover .course-guide-tip{display:block;animation:wdTipIn var(--dur-micro) var(--ease-out) 800ms both}',
    '.course-guide-wrap:focus-within .course-guide-tip{display:block;animation:wdTipIn var(--dur-micro) var(--ease-out) 0ms both}',
    '.guides-live-card{display:flex;align-items:center;justify-content:space-between;gap:var(--space-xs);padding:var(--space-xs) var(--space-sm);background:var(--select-bg);border-left:2px solid var(--accent);border-radius:0 var(--radius-sm) var(--radius-sm) 0}',
    '.guides-live-info{min-width:0;flex:1;display:flex;flex-direction:column;gap:var(--space-3xs)}.guides-live-label{font-size:11px;color:var(--accent-text);font-weight:600}.guides-live-title{font-size:12.5px;font-weight:600;color:var(--text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.guides-filter{border:0!important;border-bottom:1px solid var(--border-strong)!important;border-radius:0!important;background:transparent!important;padding:var(--space-2xs) var(--space-3xs)!important;min-height:28px!important;font-size:12px!important}',
    '.guides-list{display:flex;flex-direction:column}',
    '.guide-archive-item{display:flex;align-items:center;justify-content:space-between;gap:var(--space-xs);padding:var(--space-xs) 0;border-bottom:1px solid var(--border)}.guide-archive-item:last-child{border-bottom:0}',
    '.guide-archive-main{min-width:0;flex:1;display:flex;flex-direction:column;gap:var(--space-3xs)}',
    '.guide-archive-title{font-size:12.5px;font-weight:600;color:var(--text);line-height:1.4;overflow-wrap:break-word}',
    '.guide-archive-meta{font-size:11.5px;color:var(--text-3);display:flex;align-items:center;gap:var(--space-xs);flex-wrap:wrap}',
    '.guide-status-tag{font-weight:500}.guide-status-tag[data-status="ai"]{color:var(--accent-text)}.guide-status-tag[data-status="local"]{color:var(--text-2)}.guide-status-tag[data-status="no-subtitle"]{color:var(--text-3)}',
    '.guide-wrong-tag{color:var(--warn);font-weight:500}',
    '.task-current-row{display:flex;align-items:flex-start;justify-content:space-between;gap:var(--space-xs)}.task-current-main{min-width:0;flex:1}',
    '.task-prio{display:inline-block;margin-right:var(--space-xs);color:var(--text-3);font-variant-numeric:tabular-nums}',
    '.ai-autogen-box{padding:var(--space-xs) 0 var(--space-2xs);border-top:1px solid var(--border);display:flex;flex-direction:column;gap:var(--space-2xs)}.ai-autogen-box .check-row{margin-bottom:0}.ai-autogen-box small{padding-left:var(--space-lg);line-height:1.45}',
    '.headline,.buttons,.row{display:flex;align-items:center;gap:var(--space-xs)}.headline{justify-content:space-between}.buttons{flex-wrap:wrap;margin:var(--space-xs) 0}.detail-actions{justify-content:space-between;margin:var(--space-xs) 0 0;padding-top:var(--space-xs);border-top:1px dashed var(--border)}.detail-actions button{min-height:24px;padding:var(--space-3xs) var(--space-xs);font-size:12px}.leave-bar{margin:0 0 var(--space-xs)}.row{align-items:flex-start}.row label{flex:1;min-width:0}',
    'small,.muted{font-size:12px;color:var(--text-3)}.progress{margin-top:var(--space-2xs);font-size:12px;color:var(--text-2);font-variant-numeric:tabular-nums}',
    '.body{padding:var(--space-sm) var(--space-md) var(--space-md);flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain;display:flex;flex-direction:column;gap:var(--space-2xs);animation:wdMarginFade var(--dur-micro) var(--ease-out)}.body>*{flex-shrink:0}',
    '.panel-pane{display:flex;flex-direction:column;gap:var(--space-xs);animation:wdMarginFade var(--dur-micro) var(--ease-out)}',
    '.theme-seg{display:grid;grid-template-columns:repeat(3,1fr);gap:0;border:1px solid var(--border-strong);border-radius:var(--radius-sm);overflow:hidden;background:var(--surface)}',
    '.theme-seg button{border:0;border-right:1px solid var(--border);border-radius:0;background:transparent;color:var(--text-2);min-height:32px;padding:var(--space-2xs) var(--space-xs);font-size:12px;font-weight:500}',
    '.theme-seg button:last-child{border-right:0}',
    '.theme-seg button:hover:not(:disabled){background:var(--surface-hover);color:var(--text)}',
    '.theme-seg button[aria-pressed="true"]{background:var(--accent);color:var(--accent-ink);font-weight:600}',
    '.diag-fold{margin:var(--space-2xs) 0 0;border:0;border-top:1px solid var(--border);padding:var(--space-xs) 0 0}',
    '.diag-fold>summary{display:flex;align-items:center;justify-content:space-between;font-size:12px;color:var(--text-3);padding:var(--space-2xs) 0}',
    '.diag-fold>summary:hover{color:var(--text-2)}',
    '.diag-fold>summary::after{content:"▸";font-size:11px}.diag-fold[open]>summary::after{content:"▾"}',
    '.diag-fold-body{margin-top:var(--space-xs);display:flex;flex-direction:column;gap:var(--space-xs)}',
    '.status,.problem,.ui-error{padding:var(--space-xs) var(--space-sm);background:var(--surface);color:var(--text);white-space:pre-wrap;overflow-wrap:break-word;border-radius:0 var(--radius-sm) var(--radius-sm) 0;margin-bottom:var(--space-xs);font-size:12.5px;border:0;border-left:2px solid var(--accent)}',
    '.problem{background:var(--warn-soft);border-left:2px solid var(--warn);color:var(--warn)}.problem .buttons{margin:var(--space-xs) 0 0}',
    '.ui-error{background:var(--danger-soft);border-left:2px solid var(--danger);color:var(--danger);display:flex;align-items:flex-start;justify-content:space-between;gap:var(--space-xs)}.ui-error button{min-width:24px;min-height:24px;padding:0 var(--space-xs);line-height:1;flex-shrink:0}',
    'h2{font-family:var(--serif);font-size:14px;font-weight:700;margin:var(--space-xs) 0;color:var(--text);letter-spacing:-0.01em;text-wrap:balance;overflow-wrap:break-word;min-width:0}h3{text-wrap:balance;overflow-wrap:break-word;min-width:0}p{margin:var(--space-2xs) 0;overflow-wrap:break-word}label{display:block;margin-bottom:var(--space-xs);font-size:12px;color:var(--text-2)}',
    'input[type=text],input[type=password],input[type=search],select{width:100%;border:1px solid var(--border-strong);border-radius:var(--radius-sm);background:var(--bg);color:var(--text);padding:var(--space-2xs) var(--space-xs);min-height:30px;font-size:12.5px;transition:border-color var(--dur-micro) var(--ease-out),background var(--dur-micro) var(--ease-out)}',
    'input::placeholder{color:var(--text-3)}',
    'input[type=text]:hover:not(:disabled),input[type=password]:hover:not(:disabled),input[type=search]:hover:not(:disabled),select:hover:not(:disabled){border-color:var(--accent)}',
    'input[aria-invalid="true"]{border-color:var(--danger)}',
    'input[type=text]:disabled,input[type=password]:disabled,input[type=search]:disabled,select:disabled{background:var(--disabled-bg);border-color:var(--disabled-border);color:var(--disabled-text);cursor:not-allowed}',
    'input[type=checkbox]{margin:var(--space-2xs) 0;flex-shrink:0;accent-color:var(--accent)}input[type=checkbox]:disabled{cursor:not-allowed}',
    'button:focus-visible,summary:focus-visible,select:focus-visible{outline:2px solid var(--ring);outline-offset:2px}',
    'input:focus-visible{outline:2px solid var(--ring);outline-offset:-2px}',
    '.course-toolbar{display:flex;align-items:center;gap:var(--space-xs);margin:var(--space-xs) 0 var(--space-2xs)}.course-toolbar select{width:104px;flex-shrink:0;min-height:28px;padding:var(--space-3xs) var(--space-2xs);font-size:12px;border:0;border-bottom:1px solid var(--border-strong);border-radius:0;background:transparent}.course-toolbar input{flex:1;min-width:0;min-height:28px;padding:var(--space-3xs) var(--space-2xs);font-size:12px;margin:0;border:0;border-bottom:1px solid var(--border-strong);border-radius:0;background:transparent}',
    '.course-batch-row{display:flex;align-items:center;justify-content:space-between;gap:var(--space-xs);flex-wrap:wrap;margin:0 0 var(--space-xs);padding-bottom:var(--space-2xs);border-bottom:1px solid var(--border)}.course-batch-row .muted{margin:0;font-size:11.5px;white-space:nowrap}.course-batch-row .buttons{margin:0;gap:var(--space-3xs)}.course-batch-row .buttons button{min-height:24px;padding:var(--space-3xs) var(--space-xs);font-size:11.5px;border-color:transparent;background:transparent;color:var(--text-2)}.course-batch-row .buttons button:hover:not(:disabled){background:var(--surface);color:var(--accent-text)}.course-batch-row .buttons button:disabled{background:var(--disabled-bg);color:var(--disabled-text);border-color:var(--disabled-border);cursor:not-allowed}',
    'article{border:0;border-top:1px solid var(--border);border-radius:0;padding:var(--space-xs) var(--space-2xs);margin:0;background:transparent;transition:background var(--dur-micro) var(--ease-out)}article h3{font-size:13px;font-weight:600;margin:0 0 var(--space-2xs);overflow-wrap:break-word;text-wrap:balance;min-width:0;color:var(--text)}',
    '.course{display:flex;align-items:flex-start;gap:var(--space-xs);margin:0;padding:var(--space-xs) var(--space-3xs);border-bottom:1px solid var(--border);color:var(--text)}.course:last-child{border-bottom:0}.course span{flex:1;overflow-wrap:break-word}.course small{display:block}.course button{font-size:11.5px;min-height:24px;padding:var(--space-3xs) var(--space-xs);flex-shrink:0}',
    'details{margin:var(--space-xs) 0}summary{cursor:pointer;color:var(--text-2);font-weight:500;font-size:12.5px;list-style:none}summary::-webkit-details-marker{display:none}',
    'pre{white-space:pre-wrap;overflow-wrap:anywhere;font:11.5px/1.55 var(--mono);margin:var(--space-xs) 0;padding:var(--space-xs) var(--space-sm);background:var(--surface);color:var(--text-2);border:1px solid var(--border);border-radius:var(--radius-sm)}',
    '.candidate{width:100%;text-align:left;justify-content:flex-start;overflow-wrap:break-word;white-space:normal;margin:var(--space-2xs) 0}',
    '.separator{border-top:1px solid var(--border);margin-top:var(--space-xs);padding-top:var(--space-xs)}',
    '.settings-sheet{padding:var(--space-2xs) 0;display:flex;flex-direction:column;gap:var(--space-sm);background:transparent}',
    '.settings-group{margin:0;padding:var(--space-sm) 0 0;border:0;border-top:1px solid var(--border);border-radius:0;background:transparent}.settings-group:first-child{border-top:0;padding-top:0}',
    '.settings-group label:last-child{margin-bottom:0}',
    '.settings-title{font-size:12px;font-weight:600;color:var(--text-3);margin:0 0 var(--space-xs)}',
    '.check-row{display:flex;align-items:center;gap:var(--space-xs);margin-bottom:var(--space-xs);cursor:pointer;color:var(--text);font-size:12.5px}',
    '.diag-bar{display:flex;align-items:center;justify-content:space-between;gap:var(--space-xs);margin-top:var(--space-2xs)}.diag-bar>button.ghost{padding-left:0}.diag-actions{display:flex;gap:var(--space-xs);align-items:center}.diag-actions button{min-height:26px;padding:var(--space-3xs) var(--space-xs);font-size:12px}',
    '.version-meta{font-size:12px;color:var(--text-3);display:flex;align-items:center;justify-content:space-between;gap:var(--space-xs);margin-bottom:var(--space-xs);font-variant-numeric:tabular-nums}',
  ].join(''));
  element('style', [
    '.ai-privacy-fold{margin:0 0 var(--space-xs);border:0;padding:0;background:transparent}',
    '.ai-privacy-fold>summary{display:flex;align-items:center;justify-content:space-between;gap:var(--space-xs);font-size:12px;color:var(--text-3);padding:var(--space-3xs) 0}',
    '.ai-privacy-fold>summary:hover{color:var(--text-2)}',
    '.ai-privacy-fold>summary span:last-child{color:var(--accent-text);text-decoration:underline;text-underline-offset:2px;font-weight:500}',
    '.ai-privacy{font-size:12px;line-height:1.55;color:var(--text-2);background:var(--surface);border-left:2px solid var(--border-strong);border-radius:0 var(--radius-xs) var(--radius-xs) 0;padding:var(--space-xs) var(--space-sm);margin:var(--space-xs) 0 0}',
    '.ai-card-head{display:flex;align-items:center;justify-content:space-between;gap:var(--space-xs);margin:0 0 var(--space-xs)}',
    '.ai-card-head .settings-title{margin:0}',
    '.ai-status-pill{display:inline-flex;align-items:center;gap:var(--space-2xs);padding:0;border:0;background:transparent;font-size:12px;font-weight:500;color:var(--text-3);white-space:nowrap;flex-shrink:0}',
    '.ai-status-dot{width:6px;height:6px;border-radius:999px;background:currentColor;flex-shrink:0}',
    '.ai-status-pill[data-status="idle"]{color:var(--text-2)}',
    '.ai-status-pill[data-status="testing"]{color:var(--accent-text)}',
    '.ai-status-pill[data-status="testing"] .ai-status-dot{animation:wdAiPulse 1.1s ease-in-out infinite}',
    '.ai-status-pill[data-status="ok"]{color:var(--success)}',
    '.ai-status-pill[data-status="error"]{color:var(--danger)}',
    '.ai-test-head .ai-status-pill{font-size:11.5px}',
    '@keyframes wdAiPulse{0%,100%{opacity:1;transform:scale(1)}50%{opacity:.35;transform:scale(.75)}}',
    '@keyframes wdAiSpin{to{transform:rotate(360deg)}}',
    '.ai-spinner{width:11px;height:11px;border:1.6px solid currentColor;border-right-color:transparent;border-radius:999px;display:inline-block;animation:wdAiSpin .7s linear infinite;flex-shrink:0}',
    '.ai-form-stack{display:flex;flex-direction:column;gap:var(--space-sm)}',
    '.ai-field{display:flex;flex-direction:column;gap:var(--space-2xs)}',
    '.ai-field-head{display:flex;align-items:center;justify-content:space-between;gap:var(--space-xs);flex-wrap:wrap}',
    '.ai-field-label{font-size:12px;font-weight:500;color:var(--text-2);margin:0;display:inline-flex;align-items:center;gap:var(--space-2xs)}',
    '.ai-proto-chip{font-size:11.5px;font-weight:500;color:var(--text-3)}',
    '.ai-req-tag{font-size:11px;font-weight:600;color:var(--warn)}',
    '.ai-cors-card{padding:var(--space-3xs) 0;border:0;background:transparent;display:flex;flex-direction:column;gap:var(--space-3xs);margin-top:var(--space-3xs)}',
    '.ai-cors-card[data-cors="relay-needed"],.ai-cors-card[data-cors="proxy-or-relay"]{padding:var(--space-2xs) 0 var(--space-2xs) var(--space-xs);border-left:2px solid var(--warn)}',
    '.ai-cors-card[data-cors="custom"],.ai-cors-card[data-cors="local"]{padding:var(--space-2xs) 0 var(--space-2xs) var(--space-xs);border-left:2px solid var(--border-strong)}',
    '.ai-cors-head{display:flex;align-items:center;justify-content:space-between;gap:var(--space-xs);flex-wrap:wrap}',
    '.ai-cors-badge{font-size:11.5px;font-weight:500;color:var(--text-3)}',
    '.ai-cors-card[data-cors="direct"] .ai-cors-badge{color:var(--text-3)}',
    '.ai-cors-card[data-cors="relay-needed"] .ai-cors-badge,.ai-cors-card[data-cors="proxy-or-relay"] .ai-cors-badge{color:var(--warn);font-weight:600}',
    '.ai-cors-card[data-cors="custom"] .ai-cors-badge,.ai-cors-card[data-cors="local"] .ai-cors-badge{color:var(--text-2)}',
    '.ai-cors-endpoint{display:none}',
    '.ai-note{display:block;margin:0;font-size:11.5px;line-height:1.45;color:var(--text-3)}',
    '.ai-cors-card[data-cors="direct"] .ai-note{display:none}',
    '.ai-key-box{display:flex;align-items:center;border:1px solid var(--border-strong);border-radius:var(--radius-sm);background:var(--bg);transition:border-color var(--dur-micro) var(--ease-out);overflow:hidden}',
    '.ai-key-box:hover{border-color:var(--accent)}',
    '.ai-key-box:focus-within{border-color:var(--accent);outline:2px solid var(--ring);outline-offset:-2px}',
    '.ai-key-box input{flex:1;min-width:0;border:0;border-radius:0;background:transparent;padding:var(--space-2xs) var(--space-xs);min-height:30px;font-family:var(--mono);font-size:12px}',
    '.ai-key-box input:focus-visible{outline:none}',
    '.ai-icon-btn{border:0;border-left:1px solid var(--border);border-radius:0;background:transparent;color:var(--text-2);min-width:34px;min-height:30px;padding:0 var(--space-xs);flex-shrink:0}',
    '.ai-icon-btn:hover:not(:disabled){background:var(--surface);color:var(--text);border-color:var(--border)}',
    '.ai-icon-btn:focus-visible{outline:2px solid var(--ring);outline-offset:-2px}',
    '.ai-eye-glyph{position:relative;display:inline-block;width:15px;height:9px;border:1.4px solid currentColor;border-radius:75%/90%}',
    '.ai-eye-glyph::before{content:"";position:absolute;left:50%;top:50%;width:3.5px;height:3.5px;border-radius:999px;background:currentColor;transform:translate(-50%,-50%)}',
    '.ai-icon-btn[data-visible="false"] .ai-eye-glyph::after{content:"";position:absolute;left:-2px;top:50%;width:17px;height:1.5px;background:currentColor;transform:translateY(-50%) rotate(-32deg);border-radius:2px}',
    '.ai-url-input{font-family:var(--mono);font-size:12px}',
    '.ai-field-error{font-size:11.5px;color:var(--danger);line-height:1.45;margin:0;min-height:1lh}',
    '.ai-inline-actions{display:inline-flex;align-items:center;gap:var(--space-2xs);flex-wrap:wrap}',
    '.ai-compact-btn{min-height:26px;padding:var(--space-3xs) var(--space-xs);font-size:12px;border-radius:var(--radius-sm)}',
    '.ai-model-combo{position:relative;display:flex;flex-direction:column;gap:0}',
    '.ai-model-input-wrap{display:flex;align-items:center;border:1px solid var(--border-strong);border-radius:var(--radius-sm);background:var(--bg);transition:border-color var(--dur-micro) var(--ease-out);overflow:hidden}',
    '.ai-model-input-wrap:hover{border-color:var(--accent)}',
    '.ai-model-input-wrap:focus-within{border-color:var(--accent);outline:2px solid var(--ring);outline-offset:-2px}',
    '.ai-model-input-wrap input{flex:1;min-width:0;border:0;border-radius:0;background:transparent;padding:var(--space-2xs) var(--space-xs);min-height:30px;font-family:var(--mono);font-size:12px}',
    '.ai-model-input-wrap input:focus-visible{outline:none}',
    '.ai-model-toggle-btn{border:0;border-left:1px solid var(--border);border-radius:0;background:transparent;color:var(--text-2);min-width:30px;min-height:30px;padding:0 var(--space-xs);font-size:11px;flex-shrink:0}',
    '.ai-model-toggle-btn:hover:not(:disabled){background:var(--surface);color:var(--text);border-color:var(--border)}',
    '.ai-model-current-pill{font-size:11.5px;color:var(--text-3);max-width:140px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.ai-model-dropdown{margin-top:var(--space-2xs);border:1px solid var(--border-strong);border-radius:var(--radius-sm);background:var(--bg);color:var(--text);box-shadow:var(--shadow-panel);overflow:hidden;display:flex;flex-direction:column;animation:wdMenuIn var(--dur-micro) var(--ease-out)}',
    '.ai-model-search-bar{display:flex;align-items:center;gap:var(--space-xs);padding:var(--space-xs);border-bottom:1px solid var(--border);background:var(--surface)}',
    '.ai-model-search-bar input{flex:1;min-width:0;min-height:26px;padding:var(--space-2xs) var(--space-xs);font-size:12px}',
    '.ai-model-count{font-size:11px;color:var(--text-3);white-space:nowrap;font-variant-numeric:tabular-nums;flex-shrink:0}',
    '.ai-model-list{max-height:176px;overflow-y:auto;padding:var(--space-2xs);display:flex;flex-direction:column;gap:var(--space-3xs);overscroll-behavior:contain}',
    '.ai-model-option{width:100%;min-height:28px;padding:var(--space-2xs) var(--space-xs);border:1px solid transparent;border-radius:var(--radius-xs);background:transparent;color:var(--text);display:flex;align-items:center;justify-content:space-between;gap:var(--space-xs);text-align:left;font-weight:400}',
    '.ai-model-option:hover:not(:disabled),.ai-model-option[data-focused="true"]{background:var(--surface);border-color:var(--border)}',
    '.ai-model-option[aria-selected="true"]{background:var(--select-bg);border-color:var(--select-border);color:var(--accent-text)}',
    '.ai-model-opt-main{display:flex;flex-direction:column;gap:var(--space-3xs);min-width:0;flex:1}',
    '.ai-model-opt-id{font-family:var(--mono);font-size:12px;font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
    '.ai-model-opt-sub{font-size:11px;color:var(--text-3);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
    '.ai-model-opt-tag{font-size:11px;padding:0 var(--space-2xs);border-radius:var(--radius-xs);background:var(--surface);border:1px solid var(--border);color:var(--text-3);flex-shrink:0}',
    '.ai-model-opt-check{font-size:12px;font-weight:700;color:var(--accent-text);flex-shrink:0}',
    '.ai-model-empty{padding:var(--space-sm) var(--space-xs);text-align:center;font-size:12px;color:var(--text-3);display:flex;flex-direction:column;gap:var(--space-xs);align-items:center}',
    '.ai-model-drop-foot{display:flex;align-items:center;justify-content:space-between;gap:var(--space-xs);padding:var(--space-2xs) var(--space-xs);border-top:1px solid var(--border);background:var(--surface);font-size:11px;color:var(--text-3)}',
    '.ai-inline-feedback{margin-top:var(--space-2xs);padding:var(--space-3xs) 0;border:0;background:transparent;color:var(--text-3);font-size:11.5px;line-height:1.45;display:flex;flex-direction:column;gap:var(--space-3xs)}',
    '.ai-inline-feedback[data-tone="error"]{padding:var(--space-2xs) 0 var(--space-2xs) var(--space-xs);border-left:2px solid var(--danger);color:var(--danger)}',
    '.ai-inline-feedback[data-tone="warn"]{padding:var(--space-2xs) 0 var(--space-2xs) var(--space-xs);border-left:2px solid var(--warn);color:var(--warn)}',
    '.ai-inline-feedback[data-tone="ok"]{color:var(--text-3)}',
    '.ai-inline-feedback[data-tone="info"]{color:var(--accent-text)}',
    '.ai-fb-head{display:flex;align-items:center;justify-content:space-between;gap:var(--space-xs);font-weight:500;flex-wrap:wrap}',
    '.ai-fb-hint{font-size:11.5px;line-height:1.45;color:var(--text-3)}',
    '.ai-inline-feedback[data-tone="error"] .ai-fb-hint{color:var(--danger)}',
    '.ai-inline-feedback[data-tone="warn"] .ai-fb-hint{color:var(--warn)}',
    '.ai-test-card{padding:var(--space-xs) 0 0;border:0;border-top:1px solid var(--border);background:transparent;display:flex;flex-direction:column;gap:var(--space-xs)}',
    '.ai-test-head{display:flex;align-items:center;justify-content:space-between;gap:var(--space-xs);flex-wrap:wrap}',
    '.ai-test-result{padding:var(--space-xs) 0 var(--space-xs) var(--space-xs);border:0;border-left:2px solid var(--border-strong);background:transparent;font-size:12px;line-height:1.5;color:var(--text-2);display:flex;flex-direction:column;gap:var(--space-3xs)}',
    '.ai-test-result[data-tone="ok"]{border-left-color:var(--success);color:var(--success)}',
    '.ai-test-result[data-tone="partial"]{border-left-color:var(--accent);color:var(--accent-text)}',
    '.ai-test-result[data-tone="error"]{border-left-color:var(--danger);color:var(--danger)}',
    '.ai-test-result[data-tone="info"]{border-left-color:var(--accent);color:var(--accent-text)}',
    '.ai-test-summary{display:flex;align-items:center;justify-content:space-between;gap:var(--space-xs);flex-wrap:wrap;font-weight:600}',
    '.ai-test-meta{font-size:11.5px;font-family:var(--mono);color:var(--text-3)}',
    '.ai-test-detail{font-size:11.5px;line-height:1.45;color:var(--text-3);overflow-wrap:break-word}',
    '.ai-test-result[data-tone="error"] .ai-test-detail{color:var(--danger)}',
    '.ai-advanced{margin:0;border:0;border-top:1px solid var(--border);background:transparent;padding:var(--space-xs) 0 0}',
    '.ai-advanced>summary{font-size:12px;color:var(--text-3);display:flex;align-items:center;justify-content:space-between;gap:var(--space-xs)}',
    '.ai-advanced>summary::after{content:"▸";font-size:11px}.ai-advanced[open]>summary::after{content:"▾"}',
    '.ai-advanced-body{margin-top:var(--space-xs);display:flex;flex-direction:column;gap:var(--space-xs)}',
    '.ai-footer-bar{display:flex;align-items:center;gap:var(--space-xs);flex-wrap:wrap;padding-top:var(--space-2xs)}',
    '.ai-save-status{display:block;font-size:11.5px;color:var(--text-3);min-height:1lh}',
    '.kg-backdrop{position:fixed;inset:0;z-index:2147483646;background:var(--backdrop);display:flex;align-items:center;justify-content:center;padding:var(--space-lg)}',
    '.kg-dialog{position:relative;width:min(1120px,94vw);max-width:100%;height:min(760px,88dvh);display:flex;flex-direction:column;background:var(--bg);color:var(--text);border:1px solid var(--border-strong);border-radius:var(--radius-lg);box-shadow:var(--shadow-modal);overflow:hidden;animation:wdSheetIn var(--dur-short) var(--ease-out)}',
    '.kg-head{flex-shrink:0;padding:var(--space-md) var(--space-xl) 0;background:var(--bg);color:var(--text);border-bottom:1px solid var(--border);display:flex;flex-direction:column;gap:var(--space-xs)}',
    '.kg-head-top{display:flex;align-items:center;justify-content:space-between;gap:var(--space-md)}',
    '.kg-title-wrap{display:flex;align-items:baseline;gap:var(--space-xs);min-width:0;flex:1;flex-wrap:wrap}',
    '.kg-title-wrap h2{margin:0;font-family:var(--serif);font-size:19px;font-weight:700;color:var(--text);line-height:1.3;white-space:normal;text-wrap:balance;overflow-wrap:break-word;min-width:0}',
    '.kg-head-controls{display:flex;align-items:center;gap:var(--space-xs);flex-shrink:0}',
    '.kg-head-row2{display:flex;align-items:center;justify-content:space-between;gap:var(--space-md);flex-wrap:wrap}',
    '.kg-tabs{display:inline-flex;align-items:center;gap:var(--space-lg);padding:0;border:0;background:transparent}',
    '.kg-tabs button{min-height:32px;padding:var(--space-2xs) 0 var(--space-xs);border:0;border-bottom:2px solid transparent;border-radius:0;background:transparent;color:var(--text-3);font-size:13.5px;font-weight:500;margin-bottom:-1px}',
    '.kg-tabs button:hover:not(:disabled){color:var(--text);background:transparent;border-bottom-color:var(--border-strong)}',
    '.kg-tabs button[aria-selected=true]{background:transparent;color:var(--text);font-weight:600;border-bottom-color:var(--accent);box-shadow:none}',
    '.kg-row2-right{display:flex;align-items:center;gap:var(--space-xs);padding-bottom:var(--space-xs);flex-wrap:wrap}',
    '.kg-progress-track{position:relative;flex-shrink:0;height:2px;background:var(--surface-2);overflow:hidden}',
    '.kg-progress-fill{height:100%;width:100%;background:var(--accent);transform-origin:left center;transform:scaleX(.12);transition:transform var(--dur-short) var(--ease-out)}',
    '.kg-progress-track[data-indeterminate="true"] .kg-progress-fill{width:38%;animation:wdProgressSweep 1.3s var(--ease-out) infinite}',
    '@keyframes wdProgressSweep{0%{transform:translateX(-110%)}100%{transform:translateX(290%)}}',
    '.kg-badge{font-size:12px;font-weight:500;padding:0;border:0;background:transparent;color:var(--text-3);flex-shrink:0}',
    '.kg-badge[data-tone=ai]{color:var(--success);font-weight:500}',
    '.kg-badge[data-tone=local]{color:var(--text-3)}',
    '.kg-badge[data-tone=fallback]{color:var(--warn);font-weight:500}',
    '.kg-badge[data-tone=cache]{color:var(--text-3);font-variant-numeric:tabular-nums}',
    '.kg-badge[data-tone=scope]{color:var(--text-3)}',
    '.kg-badge[data-tone=nosub]{color:var(--warn);font-weight:600}',
    '.kg-meta-fold{position:relative;margin:0;flex-shrink:0}',
    '.kg-meta-fold>summary{padding:var(--space-2xs) var(--space-xs);display:inline-flex;align-items:center;gap:var(--space-2xs);font-size:12px;color:var(--text-3);font-weight:400;border-radius:var(--radius-sm);font-variant-numeric:tabular-nums;white-space:nowrap}',
    '.kg-meta-fold>summary:hover{background:var(--surface);color:var(--text-2)}',
    '.kg-meta-body{position:absolute;right:0;top:calc(100% + 6px);width:360px;max-width:80vw;z-index:30;padding:var(--space-sm) var(--space-md);border:1px solid var(--border-strong);border-radius:var(--radius-md);background:var(--bg);color:var(--text);box-shadow:var(--shadow-panel);display:flex;flex-direction:column;gap:var(--space-xs);animation:wdMenuIn var(--dur-micro) var(--ease-out)}',
    '.kg-more-menu{position:relative;margin:0}',
    '.kg-more-menu>summary{padding:var(--space-2xs) var(--space-xs);min-height:28px;border:1px solid var(--border-strong);border-radius:var(--radius-sm);background:var(--bg);color:var(--text-2);font-size:12.5px;font-weight:500;display:inline-flex;align-items:center;gap:var(--space-2xs)}',
    '.kg-more-menu>summary:hover{background:var(--surface);color:var(--text)}',
    '.kg-more-panel{position:absolute;right:0;top:calc(100% + 4px);min-width:168px;z-index:30;padding:var(--space-2xs);border:1px solid var(--border-strong);border-radius:var(--radius-md);background:var(--bg);color:var(--text);box-shadow:var(--shadow-panel);display:flex;flex-direction:column;gap:var(--space-3xs);animation:wdMenuIn var(--dur-micro) var(--ease-out)}',
    '.kg-more-panel button{width:100%;justify-content:flex-start;border:0;background:transparent;padding:var(--space-xs) var(--space-sm);min-height:30px;font-size:12.5px;color:var(--text);font-weight:400}',
    '.kg-more-panel button:hover:not(:disabled){background:var(--surface)}',
    '.kg-more-panel button:disabled{background:var(--disabled-bg);color:var(--disabled-text);border:1px solid var(--disabled-border);cursor:not-allowed}',
    '.kg-more-sep{height:1px;background:var(--border);margin:var(--space-2xs) var(--space-xs)}',
    '.kg-estimate{font-size:12px;color:var(--text-2);display:flex;flex-direction:column;gap:var(--space-2xs);line-height:1.5}',
    '.kg-banner{flex-shrink:0;font-size:12.5px;padding:var(--space-xs) var(--space-xl);background:var(--warn-soft);border-bottom:1px solid var(--warn-border);color:var(--warn);white-space:pre-wrap;line-height:1.5;font-variant-numeric:tabular-nums}',
    '.kg-banner[data-tone=info]{background:var(--surface);border-bottom-color:var(--border);color:var(--text-2)}',
    '.kg-workspace{flex:1;min-height:0;display:grid;grid-template-columns:minmax(0,1fr) 368px;background:var(--bg);color:var(--text)}',
    '.kg-workspace[data-tab="map"]{grid-template-columns:1fr}',
    '.kg-workspace[data-tab="map"] .kg-margin-col{display:none}',
    '.kg-body{flex:1;min-height:0;overflow-y:auto;position:relative;background:var(--bg);color:var(--text);border-right:1px solid var(--border)}',
    '.kg-workspace[data-tab="map"] .kg-body{border-right:0}',
    '.kg-pane{height:100%;width:100%;display:flex;flex-direction:column}',
    '.kg-svg-wrap{flex:1;min-height:0;position:relative;overflow:hidden;background:var(--bg)}.kg-svg-wrap svg{width:100%;height:100%;display:block}.kg-svg-wrap .markmap-node a{color:var(--accent-text);text-decoration:underline;cursor:pointer;font-weight:600}',
    '.kg-map-controls{display:inline-flex;align-items:center;gap:var(--space-2xs)}.kg-map-controls button{min-height:28px;min-width:28px;padding:var(--space-3xs) var(--space-xs);font-size:12px}',
    '.kg-engine-foot{font-size:12px;color:var(--text-2);padding:var(--space-xs) var(--space-lg);border-top:1px solid var(--border);background:var(--surface);display:flex;align-items:center;justify-content:space-between;gap:var(--space-sm)}',
    '.kg-scroll{padding:var(--space-lg) var(--space-xl) var(--space-xl);display:flex;flex-direction:column;gap:var(--space-md)}',
    '.kg-source-callout{display:flex;align-items:center;justify-content:space-between;gap:var(--space-md);flex-wrap:wrap;padding:var(--space-xs) var(--space-xl);border:0;border-bottom:1px solid var(--warn-border);background:var(--warn-soft);color:var(--warn);margin:calc(-1 * var(--space-lg)) calc(-1 * var(--space-xl)) 0}',
    '.kg-source-callout[data-tone=local]{background:var(--surface);border-bottom:1px solid var(--border);color:var(--text-2)}',
    '.kg-source-callout[data-tone=fallback]{background:var(--warn-soft);border-bottom:1px solid var(--warn-border);color:var(--warn)}',
    '.kg-source-callout-body{flex:1;min-width:0;display:flex;flex-direction:column;gap:var(--space-3xs)}',
    '.kg-source-callout-title{font-size:12.5px;font-weight:600;line-height:1.45;color:inherit;overflow-wrap:break-word}',
    '.kg-source-callout-desc{font-size:12px;line-height:1.5;color:var(--text-2);overflow-wrap:break-word}',
    '.kg-source-callout[data-tone=fallback] .kg-source-callout-desc{color:var(--warn)}',
    '.kg-source-callout-actions{display:flex;align-items:center;gap:var(--space-xs);flex-shrink:0;flex-wrap:nowrap}',
    '.kg-source-callout-actions button{min-height:26px;padding:var(--space-3xs) var(--space-xs);font-size:12px;border-color:transparent;background:transparent;text-decoration:underline;text-underline-offset:3px;white-space:nowrap}',
    '.kg-source-callout-actions button.primary{color:var(--accent-text);font-weight:600;background:transparent;border-color:transparent}',
    '.kg-source-callout[data-tone=fallback] .kg-source-callout-actions button.primary{color:var(--warn)}',
    '.kg-source-callout-actions button:hover:not(:disabled){background:var(--hover-tint)}',
    '.kg-card{border:0;border-top:1px solid var(--border);border-radius:0;padding:var(--space-md) 0 var(--space-2xs);background:transparent;box-shadow:none}.kg-card:first-child,.kg-source-callout+.kg-card{border-top:0;padding-top:0}',
    '.kg-card-course{border-top:0;padding-top:0}',
    '.kg-card-head{display:flex;align-items:baseline;justify-content:space-between;gap:var(--space-sm);padding-bottom:var(--space-xs);border-bottom:1px solid var(--border);margin-bottom:var(--space-sm)}',
    '.kg-card-head h3{margin:0;font-family:var(--serif);font-size:16.5px;font-weight:700;color:var(--text);letter-spacing:-0.01em;line-height:1.35;text-wrap:balance;overflow-wrap:break-word;min-width:0}',
    '.kg-card-head-right{display:inline-flex;align-items:center;gap:var(--space-sm);flex-shrink:0;flex-wrap:wrap;font-size:12px;color:var(--text-3)}',
    '.kg-sec-fallback-note{margin:0 0 var(--space-sm);padding:var(--space-xs) var(--space-sm);border-left:2px solid var(--warn);background:var(--warn-soft);color:var(--warn);font-size:12px;line-height:1.5;display:flex;align-items:center;justify-content:space-between;gap:var(--space-xs);flex-wrap:wrap}',
    '.kg-one-line{margin:0 0 var(--space-sm);padding:0;border:0;background:transparent;font-size:14px;color:var(--text);font-weight:400;line-height:1.72;white-space:normal;overflow-wrap:break-word}',
    '.kg-theme-bar{display:flex;align-items:center;flex-wrap:wrap;gap:var(--space-2xs) 0;margin:0 0 var(--space-sm)}.kg-theme-label{display:none}.kg-theme-chip{font-size:12px;padding:0;border:0;background:transparent;color:var(--text-3);font-weight:400}.kg-theme-chip+.kg-theme-chip::before{content:" · ";color:var(--border-strong);margin:0 var(--space-2xs)}',
    '.kg-subhead{font-size:12px;font-weight:600;color:var(--text-3);margin:var(--space-md) 0 var(--space-xs);display:flex;align-items:center;justify-content:space-between}',
    '.kg-kp-list{list-style:none;margin:0;padding:0;display:flex;flex-direction:column}',
    '.kg-kp-item{display:flex;align-items:baseline;flex-wrap:wrap;gap:var(--space-xs);padding:var(--space-sm) var(--space-xs);background:transparent;border:0;border-top:1px solid var(--border);border-radius:0;font-size:14px;color:var(--text);line-height:1.68;transition:background var(--dur-micro) var(--ease-out)}',
    '.kg-kp-num{display:inline-block;min-width:22px;font-family:var(--mono);font-size:12px;color:var(--text-3);font-variant-numeric:tabular-nums;flex-shrink:0}',
    '.kg-kp-text{flex:1;min-width:min(180px,100%);white-space:normal;overflow-wrap:break-word;line-height:1.68}',
    '.kg-kp-meta{display:inline-flex;align-items:center;gap:var(--space-xs);flex-shrink:0;flex-wrap:wrap;justify-content:flex-end}',
    '.kg-kp-sec-tag{font-size:11.5px;color:var(--text-3);white-space:nowrap}',
    '.kg-fold-list{display:flex;flex-direction:column}',
    '.kg-topic-fold{margin:0;border:0;border-top:1px solid var(--border);border-radius:0;background:transparent;padding:var(--space-xs) var(--space-2xs)}',
    '.kg-topic-fold>summary{display:flex;align-items:baseline;justify-content:space-between;gap:var(--space-xs);font-size:13.5px;color:var(--text);font-weight:600;line-height:1.5}',
    '.kg-topic-fold>summary>span:first-child{flex:1;min-width:0;white-space:normal;overflow-wrap:break-word}',
    '.kg-topic-fold>summary::before{content:"▸ ";font-size:11px;color:var(--accent-text);flex-shrink:0}.kg-topic-fold[open]>summary::before{content:"▾ "}',
    '.kg-topic-count{font-size:12px;color:var(--text-3);font-weight:400;margin-left:auto;flex-shrink:0;font-variant-numeric:tabular-nums}',
    '.kg-points{list-style:none;margin:var(--space-xs) 0 var(--space-2xs) var(--space-sm);padding:0}',
    '.kg-points li{display:flex;align-items:baseline;justify-content:space-between;flex-wrap:wrap;gap:var(--space-xs);padding:var(--space-xs) var(--space-2xs);border-top:1px dashed var(--border);font-size:13.5px;color:var(--text-2);line-height:1.6;transition:background var(--dur-micro) var(--ease-out)}',
    '.kg-points li>span{flex:1;min-width:0;white-space:normal;overflow-wrap:break-word}',
    '.kg-quiz-list{display:flex;flex-direction:column}',
    '.kg-quiz-item{border:0;border-top:1px solid var(--border);padding:var(--space-sm) 0;background:transparent}',
    '.kg-quiz-q{display:flex;align-items:baseline;justify-content:space-between;gap:var(--space-xs);font-size:14px;font-weight:500;color:var(--text);line-height:1.6}',
    '.kg-quiz-q>span{flex:1;min-width:0;overflow-wrap:break-word}',
    '.kg-quiz-actions{display:flex;align-items:center;gap:var(--space-xs);flex-shrink:0}',
    '.kg-quiz-ans{margin-top:var(--space-xs);padding:var(--space-xs) var(--space-sm);background:var(--surface);border-left:2px solid var(--success);border-radius:0 var(--radius-sm) var(--radius-sm) 0;font-size:13.5px;color:var(--text);line-height:1.65;overflow-wrap:break-word}',
    '.kg-glossary-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(260px,100%),1fr));gap:var(--space-md) var(--space-lg)}',
    '.kg-term-item{border:0;border-top:1px solid var(--border);padding:var(--space-xs) 0 var(--space-2xs);background:transparent;display:flex;flex-direction:column;gap:var(--space-2xs);min-width:0}',
    '.kg-term-head{display:flex;align-items:baseline;justify-content:space-between;gap:var(--space-xs);flex-wrap:wrap}.kg-term-title-wrap{display:inline-flex;align-items:baseline;gap:var(--space-xs);min-width:0;flex-wrap:wrap}.kg-term-head strong{font-size:13.5px;color:var(--text);overflow-wrap:break-word}',
    '.kg-term-tag{font-size:11.5px;font-weight:500;color:var(--text-3)}',
    '.kg-term-tag[data-core="true"]{color:var(--accent-text);font-weight:600}',
    '.kg-term-def{font-size:13px;color:var(--text-2);margin:0;line-height:1.62;white-space:normal;overflow-wrap:break-word}',
    '.kg-timeline-item{display:flex;align-items:baseline;flex-wrap:wrap;gap:var(--space-xs);padding:var(--space-xs) var(--space-2xs);border-bottom:1px solid var(--border);font-size:13.5px}.kg-timeline-item:last-child{border-bottom:0}',
    '.kg-timeline-text{flex:1;min-width:0;color:var(--text);overflow-wrap:break-word;line-height:1.65}',
    '.kg-timeline-seg-badge{font-size:12px;font-family:var(--mono);font-weight:500;color:var(--accent-text);font-variant-numeric:tabular-nums;flex-shrink:0}',
    '.kg-cite-btn{min-height:24px;padding:var(--space-3xs) var(--space-2xs);font-family:var(--mono);font-size:12px;font-variant-numeric:tabular-nums;border:0;border-bottom:1px solid var(--accent-border);border-radius:0;background:transparent;color:var(--accent-text);flex-shrink:0;font-weight:500}',
    '.kg-cite-btn:hover:not(:disabled){background:var(--accent-soft);border-bottom-color:var(--accent)}',
    '.kg-cite-btn[data-cite-active="true"],.kg-inline-cite[data-cite-active="true"]{background:var(--accent);border-color:var(--accent);color:var(--accent-ink);border-radius:var(--radius-xs);padding:var(--space-3xs) var(--space-xs);font-weight:500}',
    '.kg-cite-unverified,.kg-inline-cite.kg-cite-unverified{background:transparent;border:0;border-bottom:1px dashed var(--warn);border-radius:0;color:var(--warn);font-family:var(--sans);font-weight:600;padding:var(--space-3xs) var(--space-2xs)}',
    '.kg-cite-unverified:hover:not(:disabled){background:var(--warn-soft);color:var(--warn)}',
    '.kg-cite-unverified[data-cite-active="true"]{background:var(--warn-solid);color:var(--warn-ink);border-radius:var(--radius-xs);padding:var(--space-3xs) var(--space-xs)}',
    '.kg-inline-cite{display:inline;min-height:0;padding:0 var(--space-2xs);margin:0 var(--space-3xs);font-family:var(--mono);font-size:12px;font-weight:500;border:0;border-bottom:1px solid var(--accent-border);border-radius:0;vertical-align:baseline;background:transparent;color:var(--accent-text)}',
    '[data-cite-highlighted="true"]{background:var(--select-bg)!important;border-top-color:var(--select-border)!important}',
    '.kg-kp-item[data-cite-highlighted="true"] .kg-kp-num{color:var(--accent-text);font-weight:600}',
    '.kg-mini-btn{min-height:26px;padding:var(--space-3xs) var(--space-xs);font-size:12px;flex-shrink:0}',
    '.kg-md-pane{padding:var(--space-lg) var(--space-xl)}.kg-md-pane pre{margin:0;max-height:100%;overflow:auto}',
    '.kg-sec-picker-wrap{display:flex;align-items:center;gap:var(--space-xs);min-width:0}.kg-sec-picker{width:auto;min-width:170px;max-width:240px;padding:var(--space-2xs) var(--space-xs);font-size:12.5px;min-height:30px;border:0;border-bottom:1px solid var(--border-strong);border-radius:var(--radius-xs) var(--radius-xs) 0 0;background:var(--surface)}',
    '.kg-margin-col{background:var(--surface);color:var(--text);display:flex;flex-direction:column;min-height:0;overflow:hidden}',
    '.kg-margin-evidence{flex:0 1 auto;max-height:54%;overflow-y:auto;padding:var(--space-md) var(--space-lg);border-bottom:1px solid var(--border);display:flex;flex-direction:column;gap:var(--space-xs)}',
    '.kg-margin-label-row{display:flex;align-items:center;justify-content:space-between;gap:var(--space-xs);padding-bottom:var(--space-xs);border-bottom:1px solid var(--border);font-size:12.5px;color:var(--text-3)}',
    '.kg-margin-label-row strong{color:var(--text);font-weight:600}',
    '.kg-margin-empty{font-size:12.5px;line-height:1.65;color:var(--text-3);padding:var(--space-xs) 0}',
    '.kg-evidence-slot{width:100%;animation:wdMarginFade var(--dur-short) var(--ease-out)}',
    '.kg-evidence-card{border:0;background:transparent;color:var(--text);padding:0;font-size:13px;line-height:1.68;display:flex;flex-direction:column;gap:var(--space-xs)}',
    '.kg-evidence-card.kg-evidence-unverified{border-left:2px solid var(--warn);padding-left:var(--space-sm);color:var(--warn)}',
    '.kg-ev-head{display:flex;align-items:center;justify-content:space-between;gap:var(--space-xs);flex-wrap:wrap;font-size:12px;font-family:var(--mono);color:var(--text-3)}',
    '.kg-ev-verified-tag{font-family:var(--sans);color:var(--success);font-weight:600}',
    '.kg-ev-neighbor{padding:var(--space-3xs) 0 var(--space-3xs) var(--space-sm);border-left:1px solid var(--border-strong);color:var(--text-3);font-size:12.5px;line-height:1.6}',
    '.kg-ev-neighbor span{display:block;font-size:11.5px;font-family:var(--mono);font-weight:600;margin-bottom:var(--space-3xs);color:var(--text-2)}',
    '.kg-ev-current{padding:var(--space-3xs) 0 var(--space-3xs) var(--space-sm);border-left:2px solid var(--accent);background:transparent;color:var(--text);font-size:13.5px;line-height:1.72}',
    '.kg-ev-current span{display:none}',
    '.kg-ev-current mark{background:var(--mark);color:var(--mark-text);padding:var(--space-3xs) var(--space-2xs);border-radius:2px;font-weight:500}',
    '.kg-ev-actions{display:flex;align-items:center;gap:var(--space-xs);flex-wrap:wrap;padding-top:var(--space-2xs)}',
    '.kg-ev-unverified-detail{padding:var(--space-xs) 0 0;border:0;border-top:1px dashed var(--border-strong);border-radius:0;background:transparent;color:var(--text-2);font-size:12.5px;line-height:1.62;display:flex;flex-direction:column;gap:var(--space-2xs)}',
    '.kg-qa-dock{flex:1;min-height:0;display:flex;flex-direction:column;background:var(--surface);color:var(--text)}',
    '.kg-qa-bar{flex-shrink:0;padding:var(--space-sm) var(--space-lg) var(--space-xs);display:flex;flex-direction:column;align-items:stretch;gap:var(--space-2xs);font-size:12px;color:var(--text-3)}.kg-qa-bar strong{font-size:12.5px;color:var(--text);font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;display:block}.kg-qa-bar-sub{display:flex;align-items:center;justify-content:space-between;gap:var(--space-xs)}.kg-qa-bar .diag-actions{flex-wrap:nowrap;gap:var(--space-2xs);flex-shrink:0;margin-left:auto}.kg-qa-bar .diag-actions button{white-space:nowrap;flex-shrink:0;min-height:24px;padding:var(--space-3xs) var(--space-xs);font-size:11.5px}',
    '.kg-qa-thread{flex:1;min-height:0;overflow-y:auto;padding:var(--space-2xs) var(--space-lg) var(--space-sm);display:flex;flex-direction:column;gap:var(--space-sm);background:transparent}',
    '.kg-qa-msg{padding:var(--space-3xs) 0;font-size:13px;line-height:1.62;overflow-wrap:break-word;animation:wdMarginFade var(--dur-micro) var(--ease-out)}',
    '.kg-qa-msg[data-role=user]{padding-left:var(--space-sm);border-left:2px solid var(--border-strong);color:var(--text);font-weight:500}',
    '.kg-qa-msg[data-role=assistant]{color:var(--text-2)}',
    '.kg-qa-msg[data-role=pending]{display:flex;align-items:center;justify-content:space-between;gap:var(--space-xs);padding:var(--space-xs) var(--space-sm);background:var(--bg);border:1px solid var(--border);border-radius:var(--radius-sm);color:var(--text-2);font-size:12px}',
    '.kg-qa-pending-left{display:inline-flex;align-items:center;gap:var(--space-xs);min-width:0}',
    '.kg-qa-cites{display:flex;flex-wrap:wrap;gap:var(--space-xs);margin-top:var(--space-xs)}',
    '.kg-qa-cite{display:inline-flex;align-items:center;gap:var(--space-2xs);font-size:11.5px;font-family:var(--mono);min-height:24px;padding:var(--space-3xs) var(--space-xs);border-radius:var(--radius-xs);background:var(--bg);border:1px solid var(--border-strong);color:var(--accent-text)}',
    '.kg-qa-cite:hover:not(:disabled){border-color:var(--accent)}',
    '.kg-qa-meta{font-size:11.5px;color:var(--text-3);margin-top:var(--space-2xs)}',
    '.kg-qa-noai{margin:0 var(--space-lg) var(--space-xs);padding:var(--space-xs) var(--space-sm);background:var(--warn-soft);border-left:2px solid var(--warn);color:var(--warn);font-size:12px;display:flex;align-items:center;justify-content:space-between;gap:var(--space-xs)}',
    '.kg-qa-nosub{margin:0 var(--space-lg) var(--space-xs);padding:var(--space-xs) 0;color:var(--text-3);font-size:12px}',
    '.kg-qa-input-row{flex-shrink:0;padding:var(--space-sm) var(--space-lg);display:flex;align-items:center;gap:var(--space-xs);border-top:1px solid var(--border);background:var(--surface)}.kg-qa-input-row input{flex:1;min-width:0;padding:var(--space-2xs) var(--space-xs);min-height:32px;background:var(--bg);border:1px solid var(--border-strong);border-radius:var(--radius-sm)}.kg-qa-input-row input:disabled{background:var(--disabled-bg);border-color:var(--disabled-border);color:var(--disabled-text);cursor:not-allowed}.kg-qa-input-row button{flex-shrink:0;min-height:32px;padding:var(--space-2xs) var(--space-sm)}',
    '.kg-qa-session-select{width:auto;max-width:140px;min-height:24px;padding:var(--space-3xs) var(--space-xs);font-size:11.5px;flex-shrink:0}',
    '.kg-score-bar{padding:var(--space-sm) var(--space-md);border-left:2px solid var(--success);background:var(--surface);color:var(--text);font-size:13.5px;font-weight:600;display:flex;align-items:center;justify-content:space-between;gap:var(--space-sm);flex-wrap:wrap;font-variant-numeric:tabular-nums}',
    '.kg-score-bar[data-tone="mid"]{border-left-color:var(--accent)}',
    '.kg-score-bar[data-tone="low"]{border-left-color:var(--danger);background:var(--danger-soft);color:var(--danger)}',
    '.kg-opt-list{display:flex;flex-direction:column;gap:var(--space-xs);margin:var(--space-sm) 0}',
    '.kg-opt-row{display:flex;align-items:center;gap:var(--space-xs);padding:var(--space-xs) var(--space-sm);border:1px solid var(--border);border-radius:var(--radius-sm);background:var(--bg);cursor:pointer;margin:0;font-size:13.5px;color:var(--text);transition:border-color var(--dur-micro) var(--ease-out),background var(--dur-micro) var(--ease-out)}',
    '.kg-opt-row:hover{border-color:var(--border-strong);background:var(--surface)}',
    '.kg-opt-row[data-grade=correct]{background:var(--success-soft);border-color:var(--success-border);color:var(--success)}',
    '.kg-opt-row[data-grade=wrong]{background:var(--danger-soft);border-color:var(--danger-border);color:var(--danger)}',
    '.kg-short-input{margin:var(--space-xs) 0 var(--space-2xs)}',
    '.kg-explain-fold{margin:var(--space-sm) 0 0;border:0;border-top:1px solid var(--border);padding:var(--space-xs) 0 0;background:transparent}.kg-explain-fold summary{font-size:12.5px;color:var(--text-2)}.kg-explain-body{margin-top:var(--space-xs);font-size:13px;color:var(--text-2);display:flex;flex-direction:column;gap:var(--space-2xs);line-height:1.65}',
    '.kg-nosub-box{padding:var(--space-sm) var(--space-md);border-left:2px solid var(--warn);background:var(--warn-soft);color:var(--warn);font-size:13px;line-height:1.6;margin:var(--space-2xs) 0}.kg-nosub-box strong{display:block;font-size:13.5px;margin-bottom:var(--space-2xs)}',
    '.kg-skipped-box{margin-top:var(--space-sm);padding:var(--space-xs) 0;color:var(--text-3);font-size:12px}',
    '.kg-diag-head{display:flex;align-items:center;justify-content:space-between;gap:var(--space-xs);margin-top:var(--space-2xs)}.kg-diag-pre{max-height:150px;overflow:auto;margin:var(--space-2xs) 0 0;font-size:11px}',
    '.kg-wrong-bar{display:flex;align-items:center;justify-content:space-between;gap:var(--space-xs);flex-wrap:wrap;margin-top:var(--space-xs)}',
    '.kg-grade-msg{margin:0;padding:var(--space-2xs) var(--space-sm);font-size:12.5px;font-weight:500;border-radius:0 var(--radius-sm) var(--radius-sm) 0}',
    '.kg-grade-msg[data-grade="correct"]{color:var(--success);background:var(--success-soft);border-left:2px solid var(--success)}',
    '.kg-grade-msg[data-grade="wrong"]{color:var(--danger);background:var(--danger-soft);border-left:2px solid var(--danger)}',
    '.kg-skeleton-wrap{display:flex;flex-direction:column;gap:var(--space-sm);padding:var(--space-2xs) 0;animation:wdSkelReveal var(--dur-short) var(--ease-out) 300ms both}',
    '.kg-skel-card{border-top:1px solid var(--border);padding-top:var(--space-sm);display:flex;flex-direction:column;gap:var(--space-xs)}.kg-skel-card:first-child{border-top:0;padding-top:0}',
    '.kg-skel-line{height:12px;border-radius:var(--radius-xs);background:linear-gradient(90deg,var(--skeleton-base) 25%,var(--skeleton-shine) 50%,var(--skeleton-base) 75%);background-size:200% 100%;animation:wdSkelShimmer 1.2s linear infinite}',
    '.kg-skel-line.is-title{height:18px;width:48%}.kg-skel-line.is-wide{width:92%}.kg-skel-line.is-mid{width:74%}.kg-skel-line.is-short{width:56%}',
    '.wd-toast-stack{position:fixed;right:20px;bottom:20px;z-index:2147483647;display:flex;flex-direction:column;gap:var(--space-xs);max-width:min(360px,calc(100vw - 32px));pointer-events:none}',
    '.wd-toast{pointer-events:auto;display:flex;align-items:center;justify-content:space-between;gap:var(--space-sm);padding:var(--space-xs) var(--space-sm);border:1px solid var(--border-strong);border-left:2px solid var(--accent);border-radius:var(--radius-sm);background:var(--bg);color:var(--text);font-size:12.5px;line-height:1.45;box-shadow:var(--shadow-panel);animation:wdToastIn var(--dur-short) var(--ease-out)}',
    '.wd-toast[data-tone="error"]{border-left-color:var(--danger);color:var(--danger)}',
    '.wd-toast-text{flex:1;min-width:0;overflow-wrap:break-word}',
    '.wd-toast-actions{display:inline-flex;align-items:center;gap:var(--space-2xs);flex-shrink:0}',
    '.ai-storage-warn{font-size:12px;line-height:1.5;color:var(--warn);background:var(--warn-soft);border-left:2px solid var(--warn);padding:var(--space-xs) var(--space-sm);margin:0 0 var(--space-xs)}',
    '@media (max-width:860px){.kg-backdrop{padding:var(--space-xs)}.kg-dialog{width:100%;height:min(94dvh,880px)}.kg-head{padding:var(--space-sm) var(--space-md) 0}.kg-head-top,.kg-head-row2{gap:var(--space-xs)}.kg-tabs{gap:var(--space-sm);max-width:100%;overflow-x:auto;overflow-y:hidden;scrollbar-width:none}.kg-tabs::-webkit-scrollbar{display:none}.kg-tabs button{margin-bottom:0}.kg-banner{padding:var(--space-xs) var(--space-md)}.kg-workspace{grid-template-columns:minmax(0,1fr);grid-template-rows:minmax(0,1.25fr) minmax(220px,.75fr)}.kg-body{border-right:0;border-bottom:1px solid var(--border)}.kg-scroll{padding:var(--space-md)}.kg-source-callout{margin:calc(-1 * var(--space-md)) calc(-1 * var(--space-md)) 0;padding:var(--space-xs) var(--space-md)}.kg-margin-evidence{max-height:46%;padding:var(--space-sm) var(--space-md)}.kg-qa-bar{padding:var(--space-xs) var(--space-md) var(--space-2xs)}.kg-qa-thread{padding:var(--space-2xs) var(--space-md) var(--space-xs)}.kg-qa-input-row{padding:var(--space-xs) var(--space-md)}.kg-sec-picker{min-width:120px;max-width:180px}}',
    '@media (max-width:540px){.kg-backdrop{padding:0}.kg-dialog{height:100dvh;border-radius:0;border:0}.kg-head-top{flex-wrap:wrap}.kg-title-wrap h2{font-size:16px}.kg-head-controls{margin-left:auto}.kg-kp-text{min-width:0}.kg-margin-label-row{flex-wrap:wrap}.kg-qa-bar-sub{flex-wrap:wrap}}',
  ].join(''));
  const shell = element('section'); shell.setAttribute('aria-label', '网大助手');
  element('style', [
    '.task-head{display:flex;align-items:flex-start;gap:var(--space-xs)}.task-head h3{flex:1;min-width:0}.sort-actions{display:flex;gap:var(--space-2xs);flex-shrink:0;opacity:.62;transition:opacity var(--dur-micro) var(--ease-out)}article:hover .sort-actions,article:focus-within .sort-actions{opacity:1}.sort-actions button{min-width:24px;min-height:24px;padding:var(--space-3xs) var(--space-2xs);font-size:11px;line-height:1;border-radius:var(--radius-xs);border-color:var(--border);color:var(--text-2)}.sort-handle{cursor:grab}.sort-handle:active{cursor:grabbing}article[data-drop=before]{border-top:2px solid var(--accent)}article[data-drop=after]{border-bottom:2px solid var(--accent)}article[data-dragging]{opacity:.55}',
    '.filter-input{margin:0}',
    'article[data-state=active]{background:var(--select-bg);margin:0 calc(-1 * var(--space-xs));padding:var(--space-xs) var(--space-sm);border-top-color:var(--select-border);box-shadow:inset 2px 0 var(--accent)}article[data-state=completed]{color:var(--text-3)}article[data-state=completed] h3{color:var(--text-3)}article[data-state=attention]{background:var(--warn-soft);margin:0 calc(-1 * var(--space-xs));padding:var(--space-xs) var(--space-sm);border-top-color:var(--warn-border)}',
    '.task-current{font-size:12px;color:var(--accent-text);white-space:pre-wrap;margin:var(--space-xs) 0}',
    '.course[data-state=active]{background:var(--bg);border:0;border-left:2px solid var(--accent);border-bottom:1px solid var(--border);border-radius:0;padding:var(--space-xs) var(--space-xs) var(--space-xs) var(--space-sm)}.course[data-state=active]>span>span,.course[data-state=active] small{color:var(--accent-text)}.course[data-state=active]>span>span{font-weight:600}.course[data-state=completed]{color:var(--text-3)}.course[data-state=attention] small{color:var(--warn)}',
    'progress{display:block;width:100%;height:3px;margin:var(--space-xs) 0;border:0;border-radius:2px;overflow:hidden;background:var(--surface-2);accent-color:var(--accent)}progress::-webkit-progress-bar{background:var(--surface-2)}progress::-webkit-progress-value{background:var(--accent);border-radius:2px}progress::-moz-progress-bar{background:var(--accent)}article[data-state=completed] progress{accent-color:var(--border-strong)}article[data-state=completed] progress::-webkit-progress-value{background:var(--border-strong)}article[data-state=completed] progress::-moz-progress-bar{background:var(--border-strong)}.course progress{margin-bottom:var(--space-3xs)}.playback-time{margin-top:var(--space-2xs);font-family:var(--mono);font-size:11.5px;font-variant-numeric:tabular-nums}.completed-actions{margin:var(--space-xs) 0}',
    '.compact-course,.course-caption,.current-name,.task-head h3{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}.course>span{min-width:0}.one-line{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.current-name{font-weight:600}.task-current small{color:inherit}.compact-notice{margin-top:var(--space-2xs);white-space:pre-wrap;overflow-wrap:break-word;color:var(--warn)}.task-current .playback-time{margin-top:var(--space-2xs)}.task-meta{display:flex;align-items:center;justify-content:space-between;gap:var(--space-xs);margin:var(--space-2xs) 0}.task-meta p{margin:0;flex:1;min-width:0;font-size:12px;color:var(--text-2)}.detail-toggle{min-height:26px;padding:var(--space-3xs) var(--space-xs);font-size:12px;flex-shrink:0}',
  ].join(''));
  const header = element('header', '', shell);
  const headline = element('div', '', header); headline.className = 'headline';
  const title = element('div', '', headline); title.className = 'brand-wrap';
  element('span', '', title).className = 'brand-dot';
  element('strong', '网大助手', title);
  const headerButtons = element('div', '', headline); headerButtons.className = 'row';
  const busy = new Set(); const editors = new Set(); let adding = false; let starting = false; let reordering = false; let draggedTaskId = null;
  let panelTab = 'queue';
  let pendingRemoveId = null; let pendingRemoveTimer = null; let copyDiagTimer = null; let copySubDiagTimer = null;
  let latest = controller.getState();
  const toastStack = element('div', '', root);
  toastStack.className = 'wd-toast-stack';
  toastStack.dataset.wdToastStack = '';
  toastStack.setAttribute('aria-live', 'polite');
  const activeToasts = new Set();
  const isImeComposing = ev => Boolean(ev?.isComposing || ev?.keyCode === 229);
  const dismissToast = entry => {
    if (!entry || !activeToasts.has(entry)) return;
    activeToasts.delete(entry);
    if (entry.timer !== null) { win.clearTimeout(entry.timer); entry.timer = null; }
    entry.node.remove();
  };
  const dismissToastsByScope = targetScope => {
    for (const entry of [...activeToasts]) {
      if (entry.scope === targetScope) dismissToast(entry);
    }
  };
  const showToast = ({ message: text = '', tone = 'info', duration = 2600, action = null, scope = 'panel' } = {}) => {
    const clean = String(text || '').trim();
    if (!clean) return null;
    while (activeToasts.size >= 3) {
      const oldest = activeToasts.values().next().value;
      dismissToast(oldest);
    }
    const node = element('div', '', toastStack);
    node.className = 'wd-toast';
    node.dataset.wdToast = '';
    node.dataset.tone = tone;
    node.dataset.scope = scope;
    node.setAttribute('role', tone === 'error' ? 'alert' : 'status');
    element('span', clean, node).className = 'wd-toast-text';
    const actWrap = element('div', '', node);
    actWrap.className = 'wd-toast-actions';
    const entry = { node, scope, timer: null, remaining: duration };
    if (action?.label && typeof action.onClick === 'function') {
      const actBtn = element('button', action.label, actWrap);
      actBtn.type = 'button';
      actBtn.className = 'soft kg-mini-btn';
      actBtn.dataset.action = action.actionName || 'wd-toast-action';
      actBtn.addEventListener('click', () => {
        dismissToast(entry);
        action.onClick();
      });
    }
    if (tone === 'error' || duration <= 0) {
      const closeT = element('button', '×', actWrap);
      closeT.type = 'button';
      closeT.className = 'ghost kg-mini-btn';
      closeT.setAttribute('aria-label', '关闭提示');
      closeT.addEventListener('click', () => dismissToast(entry));
    }
    activeToasts.add(entry);
    const arm = () => {
      if (!activeToasts.has(entry) || tone === 'error' || entry.remaining <= 0) return;
      if (entry.timer !== null) win.clearTimeout(entry.timer);
      entry.timer = win.setTimeout(() => dismissToast(entry), entry.remaining);
    };
    const pause = () => {
      if (entry.timer !== null) { win.clearTimeout(entry.timer); entry.timer = null; }
    };
    node.addEventListener('mouseenter', pause);
    node.addEventListener('focusin', pause);
    node.addEventListener('mouseleave', arm);
    node.addEventListener('focusout', arm);
    arm();
    return () => dismissToast(entry);
  };
  const clearRemoveConfirm = () => { if (pendingRemoveTimer !== null) { win.clearTimeout(pendingRemoveTimer); pendingRemoveTimer = null; } pendingRemoveId = null; };
  const clearTimers = () => {
    clearRemoveConfirm();
    if (copyDiagTimer !== null) { win.clearTimeout(copyDiagTimer); copyDiagTimer = null; }
    if (copySubDiagTimer !== null) { win.clearTimeout(copySubDiagTimer); copySubDiagTimer = null; }
    for (const entry of [...activeToasts]) dismissToast(entry);
  };
  const button = (action, text, parent, handler, edit = true) => {
    const node = element('button', text, parent); node.type = 'button'; node.dataset.action = action;
    if (edit) editors.add(node);
    node.addEventListener('click', async event => {
      if (node.disabled || busy.has(node)) return;
      busy.add(node); node.disabled = true;
      try { await handler(event); } catch { showUiError('操作未完成，请查看当前状态后重试。'); }
      finally { busy.delete(node); node.disabled = false; render(controller.getState()); }
    });
    return node;
  };
  const panelNav = element('nav', '', shell); panelNav.className = 'panel-nav'; panelNav.dataset.panelNav = ''; panelNav.setAttribute('aria-label', '助手功能分区'); panelNav.hidden = true;
  const panelTabsWrap = element('div', '', panelNav); panelTabsWrap.className = 'panel-tabs'; panelTabsWrap.setAttribute('role', 'tablist');
  const panelTabButtons = {};
  const setPanelTab = tab => {
    panelTab = ['queue', 'guides', 'ai', 'settings'].includes(tab) ? tab : 'queue';
    for (const [id, btn] of Object.entries(panelTabButtons)) btn.setAttribute('aria-selected', String(id === panelTab));
    queuePane.hidden = panelTab !== 'queue';
    guidesPane.hidden = panelTab !== 'guides';
    aiPane.hidden = panelTab !== 'ai';
    settingsPane.hidden = panelTab !== 'settings';
    body.scrollTop = 0;
    if (panelTab === 'guides') renderGuidesPane();
    if (panelTab === 'ai') syncAiForm();
  };
  for (const [id, label] of [['queue', '队列'], ['guides', '讲义'], ['ai', 'AI 配置'], ['settings', '设置']]) {
    const tb = button(`panel-tab-${id}`, label, panelTabsWrap, () => setPanelTab(id), false);
    tb.setAttribute('role', 'tab');
    tb.dataset.panelTab = id;
    tb.setAttribute('aria-selected', String(id === 'queue'));
    panelTabButtons[id] = tb;
  }

  const body = element('div', '', shell); body.className = 'body'; body.hidden = true;
  const uiErrorBox = element('div', '', body); uiErrorBox.className = 'ui-error'; uiErrorBox.setAttribute('role', 'alert'); uiErrorBox.hidden = true;
  const uiErrorText = element('span', '', uiErrorBox);
  const closeUiError = element('button', '×', uiErrorBox); closeUiError.type = 'button'; closeUiError.className = 'ghost'; closeUiError.setAttribute('aria-label', '关闭提示');
  closeUiError.addEventListener('click', () => { uiErrorBox.hidden = true; uiErrorText.textContent = ''; });
  const showUiError = text => { uiErrorText.textContent = text; uiErrorBox.hidden = false; body.scrollTop = 0; };
  const isRunning = state => ['running', 'preparing'].includes(state.status);
  const runButton = button('run-toggle', '开始', headerButtons, () => isRunning(controller.getState()) ? controller.pause() : startQueue(), false);
  const toggle = button('toggle', '展开', headerButtons, () => setOpen(body.hidden), false); toggle.setAttribute('aria-expanded', 'false');
  const playGesture = button('play-current', '播放当前课节', header, event => controller.playFromGesture(event), false);
  playGesture.className = 'primary';
  playGesture.style.marginTop = '8px';
  const progress = element('div', '', header); progress.className = 'progress'; progress.setAttribute('role', 'status'); progress.setAttribute('aria-live', 'polite');
  const compact = element('div', '', header); compact.className = 'muted compact-course';
  const compactTime = element('div', '', header); compactTime.className = 'muted playback-time'; compactTime.dataset.playbackTime = '';
  const compactNotice = element('div', '', header); compactNotice.className = 'muted compact-notice';

  // Tab 1 Pane: 队列 (任务队列 + 添加专区子页)
  const queuePane = element('div', '', body); queuePane.className = 'panel-pane'; queuePane.dataset.panelPane = 'queue';
  const execution = element('div', '', queuePane); execution.className = 'status';
  const message = element('div', '', execution);
  const problemBox = element('div', '', queuePane); problemBox.className = 'problem'; problemBox.dataset.problem = '';
  const problemText = element('div', '', problemBox); const problemActions = element('div', '', problemBox); problemActions.className = 'buttons';
  const problemRetryBtn = button('retry', '重试本课程', problemActions, () => controller.retry(latest.problem?.taskId, latest.problem?.courseId, 'panel-retry'));
  problemRetryBtn.className = 'warn-solid';
  button('skip', '跳过并继续', problemActions, () => controller.skipCurrent());
  const leaveBar = element('div', '', queuePane); leaveBar.className = 'buttons leave-bar'; leaveBar.hidden = true;
  const leaveLearningButton = button('stop-learning', '退出学习页', leaveBar, () => controller.pause(), false);
  const queueView = element('div', '', queuePane); queueView.dataset.view = 'queue';
  const queueHeading = element('div', '', queueView); queueHeading.className = 'headline'; element('h2', '任务队列', queueHeading);
  const queueHeaderActions = element('div', '', queueHeading); queueHeaderActions.className = 'row';
  const clearCompleted = button('clear-completed', '清除已完成', queueHeaderActions, () => controller.clearCompletedTasks(), false);
  clearCompleted.className = 'ghost';
  clearCompleted.title = '清理已完成专区，保留执行中、未完成和待处理任务。';
  const addButton = button('add', '+ 添加专区', queueHeaderActions, () => { adding = true; clearRemoveConfirm(); render(controller.getState()); target.focus(); });
  const empty = element('p', '暂无学习任务', queueView); empty.className = 'muted';
  const taskList = element('div', '', queueView);
  const addView = element('div', '', queuePane); addView.dataset.view = 'add';
  const exitAddView = async () => { if (await controller.discardDraft() !== false) { adding = false; target.value = ''; } };
  const addHeading = element('div', '', addView); addHeading.className = 'headline';
  element('h2', '添加专区', addHeading);
  const backButton = button('back', '返回队列', addHeading, exitAddView); backButton.className = 'ghost';
  const searchBox = element('div', '', addView);
  const labelInput = (caption, name, parent) => { const label = element('label', caption, parent); const input = element('input', '', label); input.type = 'text'; input.name = name; input.id = `wd-${name}`; label.htmlFor = input.id; editors.add(input); return input; };
  const target = labelInput('专区名称', 'target', searchBox);
  target.placeholder = '输入名称后按回车搜索';
  const searchActions = element('div', '', searchBox); searchActions.className = 'buttons';
  const searchButton = button('search', '搜索', searchActions, () => controller.search(target.value.trim())); searchButton.className = 'primary';
  button('collect', '读取当前页', searchActions, () => controller.collectDraft());
  target.addEventListener('keydown', event => { if (isImeComposing(event)) return; if (event.key === 'Enter') { event.preventDefault(); searchButton.click(); } });
  const candidates = element('div', '', addView); candidates.dataset.candidates = '';
  const draftBox = element('div', '', addView); draftBox.dataset.draft = '';
  const draftTitle = element('h3', '', draftBox);
  const draftCourses = createCourseList(draftBox);
  const addActions = element('div', '', draftBox); addActions.className = 'buttons';
  const addDraftButton = button('add-draft', '加入队列', addActions, async () => { if (await controller.addDraft()) { adding = false; target.value = ''; } }); addDraftButton.className = 'primary';
  const cancelDraftButton = button('cancel-draft', '取消', addActions, exitAddView); cancelDraftButton.className = 'ghost';

  // Tab 2 Pane: 讲义 (当前课程直达 + 最近已学课程归档回溯)
  const guidesPane = element('div', '', body); guidesPane.className = 'panel-pane'; guidesPane.dataset.panelPane = 'guides'; guidesPane.hidden = true;
  const guidesLiveCard = element('div', '', guidesPane); guidesLiveCard.className = 'guides-live-card'; guidesLiveCard.dataset.guidesLiveCard = '';
  const guidesLiveInfo = element('div', '', guidesLiveCard); guidesLiveInfo.className = 'guides-live-info';
  const guidesLiveLabel = element('span', '当前页面课程', guidesLiveInfo); guidesLiveLabel.className = 'guides-live-label';
  const guidesLiveTitle = element('span', '打开当前课程导览', guidesLiveInfo); guidesLiveTitle.className = 'guides-live-title';
  const guideTrigger = button('knowledge-open', '打开导览', guidesLiveCard, () => openKnowledgeModal(), false);
  guideTrigger.className = 'soft';
  const guidesHeadRow = element('div', '', guidesPane); guidesHeadRow.className = 'headline';
  element('h2', '课程讲义库', guidesHeadRow);
  const guidesCountTag = element('small', '', guidesHeadRow); guidesCountTag.className = 'muted'; guidesCountTag.dataset.guidesCount = '';
  const guidesFilter = element('input', '', guidesPane); guidesFilter.type = 'search'; guidesFilter.className = 'guides-filter'; guidesFilter.name = 'guide-filter';
  guidesFilter.placeholder = '搜索已学课程或专题名…'; guidesFilter.setAttribute('aria-label', '搜索已学课程讲义');
  guidesFilter.addEventListener('input', () => renderGuidesPane());
  const guidesList = element('div', '', guidesPane); guidesList.className = 'guides-list'; guidesList.dataset.guidesList = '';

  // Tab 3 Pane: AI 配置 (独立一屏，默认只显 4 项，Base URL 与请求通道收进高级选项)
  const aiPane = element('div', '', body); aiPane.className = 'panel-pane'; aiPane.dataset.panelPane = 'ai'; aiPane.hidden = true;

  // Tab 4 Pane: 设置 (外观主题 + 诊断与版本)
  const settingsPane = element('div', '', body); settingsPane.className = 'panel-pane'; settingsPane.dataset.panelPane = 'settings'; settingsPane.dataset.settings = ''; settingsPane.hidden = true;
  const settingsSheet = element('div', '', settingsPane); settingsSheet.className = 'settings-sheet';

  // Group 1: 外观（分段单选条，一键切换）
  const themeGroup = element('div', '', settingsSheet); themeGroup.className = 'settings-group'; themeGroup.dataset.settingsGroup = 'appearance';
  element('p', '外观主题', themeGroup).className = 'settings-title';
  const themeSeg = element('div', '', themeGroup); themeSeg.className = 'theme-seg'; themeSeg.dataset.themeSeg = ''; themeSeg.setAttribute('role', 'group'); themeSeg.setAttribute('aria-label', '界面主题');
  const themeButtons = {};
  const syncThemeButtons = mode => {
    for (const [val, btn] of Object.entries(themeButtons)) btn.setAttribute('aria-pressed', String(val === mode));
  };
  for (const [val, txt] of [['auto', '跟随系统'], ['light', '浅色'], ['dark', '深色']]) {
    const tb = button(`theme-${val}`, txt, themeSeg, () => {
      const applied = applyUiTheme(val);
      syncThemeButtons(applied);
    }, false);
    tb.dataset.themeOpt = val;
    themeButtons[val] = tb;
  }
  syncThemeButtons(host.dataset.theme || 'auto');

  // Group 3 (Mounted inside Tab 2: AI 配置)
  const aiGroup = element('div', '', aiPane); aiGroup.className = 'settings-group'; aiGroup.dataset.aiSettings = ''; aiGroup.dataset.settingsGroup = 'ai';
  const aiCardHead = element('div', '', aiGroup); aiCardHead.className = 'ai-card-head';
  element('p', 'AI 模型配置（选填）', aiCardHead).className = 'settings-title';
  const aiTopStatusPill = element('span', '', aiCardHead);
  aiTopStatusPill.className = 'ai-status-pill';
  aiTopStatusPill.dataset.aiStatusPill = '';
  aiTopStatusPill.dataset.status = 'unconfigured';
  element('span', '', aiTopStatusPill).className = 'ai-status-dot';
  const aiTopStatusText = element('span', '未配置', aiTopStatusPill);

  const aiPrivacyFold = element('details', '', aiGroup); aiPrivacyFold.className = 'ai-privacy-fold';
  const aiPrivacySummary = element('summary', '', aiPrivacyFold);
  element('span', 'API Key 仅本地隔离保存，直连您配置的接口', aiPrivacySummary);
  element('span', '详情', aiPrivacySummary);
  const aiPrivacy = element('p', kg.privacyNotice || WD_AI_PRIVACY_NOTICE, aiPrivacyFold); aiPrivacy.className = 'ai-privacy'; aiPrivacy.dataset.aiPrivacy = '';
  const aiStorageWarn = element('p', '', aiGroup); aiStorageWarn.className = 'ai-storage-warn'; aiStorageWarn.dataset.aiStorageWarn = ''; aiStorageWarn.hidden = true;
  const syncStorageWarning = () => {
    const st = kg.getStorageStatus ? kg.getStorageStatus() : getStorageStatus(win);
    const msgs = [];
    if (st?.degraded) msgs.push('当前非油猴环境（GM_setValue 不可用），API Key 与学习资产已降级存至 localStorage。');
    if (st?.migration?.status === 'failed' || st?.migration?.status === 'partial') {
      msgs.push(`旧数据迁移存在未完成项（已保留原始 localStorage 数据未丢弃）：${(st.migration.warnings || []).join('；')}`);
    }
    aiStorageWarn.textContent = msgs.join('\n');
    aiStorageWarn.hidden = msgs.length === 0;
  };
  syncStorageWarning();

  const aiFormStack = element('div', '', aiGroup); aiFormStack.className = 'ai-form-stack';

  // 1. Provider selector + CORS direct-connection card
  const aiProviderField = element('div', '', aiFormStack); aiProviderField.className = 'ai-field';
  const aiProviderHead = element('div', '', aiProviderField); aiProviderHead.className = 'ai-field-head';
  const aiProviderLabel = element('label', '服务商 (Provider)', aiProviderHead); aiProviderLabel.className = 'ai-field-label';
  const aiProtoChip = element('span', 'OpenAI 兼容', aiProviderHead); aiProtoChip.className = 'ai-proto-chip'; aiProtoChip.dataset.aiProtoChip = '';
  const aiProvider = element('select', '', aiProviderField); aiProvider.name = 'ai-provider'; aiProvider.id = 'wd-ai-provider'; aiProviderLabel.htmlFor = aiProvider.id;
  for (const preset of (kg.providers || WD_AI_PROVIDERS)) {
    const opt = element('option', preset.label, aiProvider); opt.value = preset.id;
  }
  const aiCorsCard = element('div', '', aiProviderField); aiCorsCard.className = 'ai-cors-card'; aiCorsCard.dataset.aiCorsCard = ''; aiCorsCard.dataset.cors = 'direct';
  const aiCorsHead = element('div', '', aiCorsCard); aiCorsHead.className = 'ai-cors-head';
  const aiCorsBadge = element('span', '', aiCorsHead); aiCorsBadge.className = 'ai-cors-badge'; aiCorsBadge.dataset.aiCorsBadge = '';
  const aiCorsEndpoint = element('span', '', aiCorsHead); aiCorsEndpoint.className = 'ai-cors-endpoint';
  const aiProviderNote = element('small', '', aiCorsCard); aiProviderNote.className = 'ai-note'; aiProviderNote.dataset.aiProviderNote = '';

  // 2. API Key (integrated password box + pure-CSS eye visibility toggle)
  const aiKeyField = element('div', '', aiFormStack); aiKeyField.className = 'ai-field';
  const aiKeyHead = element('div', '', aiKeyField); aiKeyHead.className = 'ai-field-head';
  const aiKeyLabel = element('label', 'API Key', aiKeyHead); aiKeyLabel.className = 'ai-field-label';
  const aiKeyBox = element('div', '', aiKeyField); aiKeyBox.className = 'ai-key-box';
  const aiApiKey = element('input', '', aiKeyBox); aiApiKey.type = 'password'; aiApiKey.name = 'ai-api-key'; aiApiKey.id = 'wd-ai-api-key'; aiKeyLabel.htmlFor = aiApiKey.id;
  aiApiKey.autocomplete = 'off'; aiApiKey.spellcheck = false; aiApiKey.placeholder = '输入对应服务商的 API Key（留空为零 AI 档）';
  const aiToggleKey = element('button', '', aiKeyBox);
  aiToggleKey.type = 'button';
  aiToggleKey.className = 'ai-icon-btn';
  aiToggleKey.dataset.action = 'ai-toggle-key';
  aiToggleKey.dataset.visible = 'false';
  aiToggleKey.setAttribute('aria-label', '显示 API Key');
  aiToggleKey.setAttribute('aria-pressed', 'false');
  aiToggleKey.title = '显示 API Key';
  const aiEyeGlyph = element('span', '', aiToggleKey); aiEyeGlyph.className = 'ai-eye-glyph'; aiEyeGlyph.setAttribute('aria-hidden', 'true');
  const setKeyVisible = visible => {
    aiApiKey.type = visible ? 'text' : 'password';
    aiToggleKey.dataset.visible = visible ? 'true' : 'false';
    aiToggleKey.setAttribute('aria-pressed', String(visible));
    aiToggleKey.setAttribute('aria-label', visible ? '隐藏 API Key' : '显示 API Key');
    aiToggleKey.title = visible ? '隐藏 API Key' : '显示 API Key';
  };
  aiToggleKey.addEventListener('click', () => setKeyVisible(aiApiKey.type === 'password'));

  // 3. Model Picker (Fetch Models + Searchable Dropdown + Manual Input Fallback)
  const aiModelField = element('div', '', aiFormStack); aiModelField.className = 'ai-field';
  const aiModelHead = element('div', '', aiModelField); aiModelHead.className = 'ai-field-head';
  const aiModelLabelWrap = element('div', '', aiModelHead); aiModelLabelWrap.className = 'ai-inline-actions';
  const aiModelLabel = element('label', '模型', aiModelLabelWrap); aiModelLabel.className = 'ai-field-label';
  const aiModelCurrentPill = element('span', '', aiModelLabelWrap); aiModelCurrentPill.className = 'ai-model-current-pill'; aiModelCurrentPill.dataset.aiModelCurrent = ''; aiModelCurrentPill.hidden = true;
  const aiModelActions = element('div', '', aiModelHead); aiModelActions.className = 'ai-inline-actions';
  const aiFetchModelsBtn = element('button', '获取模型', aiModelActions);
  aiFetchModelsBtn.type = 'button'; aiFetchModelsBtn.className = 'soft ai-compact-btn'; aiFetchModelsBtn.dataset.action = 'ai-fetch-models';
  const aiFetchModelsCancelBtn = element('button', '取消', aiModelActions);
  aiFetchModelsCancelBtn.type = 'button'; aiFetchModelsCancelBtn.className = 'ghost ai-compact-btn'; aiFetchModelsCancelBtn.dataset.action = 'ai-fetch-models-cancel'; aiFetchModelsCancelBtn.hidden = true;

  const aiModelCombo = element('div', '', aiModelField); aiModelCombo.className = 'ai-model-combo'; aiModelCombo.dataset.aiModelCombo = '';
  const aiModelInputWrap = element('div', '', aiModelCombo); aiModelInputWrap.className = 'ai-model-input-wrap';
  const aiModel = element('input', '', aiModelInputWrap); aiModel.type = 'text'; aiModel.name = 'ai-model'; aiModel.id = 'wd-ai-model'; aiModelLabel.htmlFor = aiModel.id;
  aiModel.autocomplete = 'off'; aiModel.spellcheck = false; aiModel.placeholder = '点击「获取模型」选取，或手动填写模型名';
  const aiModelDropdownToggle = element('button', '▾', aiModelInputWrap);
  aiModelDropdownToggle.type = 'button'; aiModelDropdownToggle.className = 'ai-model-toggle-btn'; aiModelDropdownToggle.dataset.action = 'ai-model-dropdown-toggle';
  aiModelDropdownToggle.setAttribute('aria-label', '展开或收起模型列表'); aiModelDropdownToggle.setAttribute('aria-expanded', 'false');

  const aiModelDropdown = element('div', '', aiModelCombo); aiModelDropdown.className = 'ai-model-dropdown'; aiModelDropdown.dataset.aiModelDropdown = ''; aiModelDropdown.hidden = true;
  const aiModelSearchBar = element('div', '', aiModelDropdown); aiModelSearchBar.className = 'ai-model-search-bar';
  const aiModelSearch = element('input', '', aiModelSearchBar); aiModelSearch.type = 'search'; aiModelSearch.name = 'ai-model-search'; aiModelSearch.dataset.aiModelSearch = '';
  aiModelSearch.placeholder = '搜索模型名称…'; aiModelSearch.setAttribute('aria-label', '搜索可用模型');
  const aiModelCount = element('span', '0 个', aiModelSearchBar); aiModelCount.className = 'ai-model-count'; aiModelCount.dataset.aiModelCount = '';
  const aiModelList = element('div', '', aiModelDropdown); aiModelList.className = 'ai-model-list'; aiModelList.setAttribute('role', 'listbox'); aiModelList.dataset.aiModelList = '';
  const aiModelDropFoot = element('div', '', aiModelDropdown); aiModelDropFoot.className = 'ai-model-drop-foot';
  const aiModelDropMeta = element('span', '点击选择模型', aiModelDropFoot); aiModelDropMeta.dataset.aiModelDropMeta = '';
  const aiModelManualBtn = element('button', '手动输入', aiModelDropFoot);
  aiModelManualBtn.type = 'button'; aiModelManualBtn.className = 'ghost ai-compact-btn'; aiModelManualBtn.dataset.action = 'ai-model-manual';

  const aiModelsFeedback = element('div', '', aiModelField); aiModelsFeedback.className = 'ai-inline-feedback'; aiModelsFeedback.dataset.aiModelsFeedback = ''; aiModelsFeedback.hidden = true;

  // 4. Test Connection Card (inline badge + latency + model + categorized feedback)
  const aiTestCard = element('div', '', aiFormStack); aiTestCard.className = 'ai-test-card'; aiTestCard.dataset.aiTestCard = '';
  const aiTestHead = element('div', '', aiTestCard); aiTestHead.className = 'ai-test-head';
  const aiTestActions = element('div', '', aiTestHead); aiTestActions.className = 'ai-inline-actions';
  const aiTestBtn = element('button', '测试连接', aiTestActions);
  aiTestBtn.type = 'button'; aiTestBtn.className = 'ai-compact-btn'; aiTestBtn.dataset.action = 'ai-test-connection';
  const aiTestCancelBtn = element('button', '取消', aiTestActions);
  aiTestCancelBtn.type = 'button'; aiTestCancelBtn.className = 'ghost ai-compact-btn'; aiTestCancelBtn.dataset.action = 'ai-test-cancel'; aiTestCancelBtn.hidden = true;
  const aiTestBadge = element('span', '', aiTestHead); aiTestBadge.className = 'ai-status-pill'; aiTestBadge.dataset.aiTestBadge = ''; aiTestBadge.dataset.status = 'unconfigured'; aiTestBadge.hidden = true;
  element('span', '', aiTestBadge).className = 'ai-status-dot';
  const aiTestBadgeText = element('span', '未配置', aiTestBadge);
  const aiTestResult = element('div', '', aiTestCard); aiTestResult.className = 'ai-test-result'; aiTestResult.dataset.aiTestResult = '';

  // 4b. Optional Auto-AI on course completion (default OFF -> zero-token silent capture)
  const aiAutoGenBox = element('div', '', aiFormStack); aiAutoGenBox.className = 'ai-autogen-box';
  const aiAutoGenLabel = element('label', '', aiAutoGenBox); aiAutoGenLabel.className = 'check-row';
  const aiAutoGen = element('input', '', aiAutoGenLabel); aiAutoGen.type = 'checkbox'; aiAutoGen.name = 'ai-auto-generate'; aiAutoGen.dataset.aiAutoGenerate = '';
  element('span', '学完课程后自动生成 AI 精读', aiAutoGenLabel);
  element('small', '默认关闭（学习时仅静默保存原字幕与本地讲义，0 token）；开启后消耗上方模型额度。', aiAutoGenBox).className = 'muted';

  // 5. Advanced Fold (Base URL + Transport — auto-opens on custom provider or URL error)
  const aiAdvanced = element('details', '', aiFormStack); aiAdvanced.className = 'ai-advanced'; aiAdvanced.dataset.aiAdvanced = '';
  element('summary', '高级选项 · Base URL 与请求通道', aiAdvanced);
  const aiAdvancedBody = element('div', '', aiAdvanced); aiAdvancedBody.className = 'ai-advanced-body';
  const aiBaseUrlField = element('div', '', aiAdvancedBody); aiBaseUrlField.className = 'ai-field';
  const aiBaseUrlHead = element('div', '', aiBaseUrlField); aiBaseUrlHead.className = 'ai-field-head';
  const aiBaseUrlLabel = element('label', 'Base URL', aiBaseUrlHead); aiBaseUrlLabel.className = 'ai-field-label';
  const aiBaseUrlTag = element('span', '可改填中转地址', aiBaseUrlHead); aiBaseUrlTag.className = 'muted'; aiBaseUrlTag.dataset.aiBaseUrlTag = '';
  const aiBaseUrl = element('input', '', aiBaseUrlField); aiBaseUrl.type = 'text'; aiBaseUrl.className = 'ai-url-input'; aiBaseUrl.name = 'ai-base-url'; aiBaseUrl.id = 'wd-ai-base-url'; aiBaseUrlLabel.htmlFor = aiBaseUrl.id;
  aiBaseUrl.spellcheck = false;
  aiBaseUrl.placeholder = 'https://api.deepseek.com/v1';
  const aiBaseUrlError = element('p', '', aiBaseUrlField); aiBaseUrlError.className = 'ai-field-error'; aiBaseUrlError.id = 'wd-ai-base-url-error'; aiBaseUrlError.dataset.aiBaseUrlError = ''; aiBaseUrlError.hidden = true;
  const aiTransportLabel = element('label', '请求通道', aiAdvancedBody); aiTransportLabel.className = 'ai-field-label';
  const aiTransport = element('select', '', aiAdvancedBody); aiTransport.name = 'ai-transport'; aiTransport.id = 'wd-ai-transport'; aiTransportLabel.htmlFor = aiTransport.id;
  for (const [val, txt] of [['auto', '自动 (优先 GM_xmlhttpRequest → 回退 fetch)'], ['gm', '仅 GM_xmlhttpRequest（绕过浏览器 CORS）'], ['fetch', '仅页面 fetch（需端点放行 CORS）']]) {
    const opt = element('option', txt, aiTransport); opt.value = val;
  }
  element('small', '默认优先走油猴 GM 通道以绕过页面 CORS 限制；非油猴环境自动回退页面 fetch。', aiAdvancedBody).className = 'muted';

  // 7. Footer Actions
  const aiActions = element('div', '', aiFormStack); aiActions.className = 'ai-footer-bar';
  const aiSaveStatus = element('small', '', aiFormStack); aiSaveStatus.className = 'ai-save-status'; aiSaveStatus.dataset.aiSaveStatus = ''; aiSaveStatus.setAttribute('role', 'status');

  // State for fetched model picker & connection status
  let aiFetchedModels = [];
  let aiFetchedMeta = '';
  let aiDropdownOpen = false;
  let aiDropdownFocusedIdx = -1;
  let aiFetchingModels = false;
  let aiTestingConnection = false;
  let aiLastProviderId = null;

  const readAiFormValues = () => ({
    provider: aiProvider.value,
    baseUrl: aiBaseUrl.value.trim(),
    model: aiModel.value.trim(),
    apiKey: aiApiKey.value.trim(),
    transport: aiTransport.value,
    autoGenerateOnLearn: aiAutoGen.checked,
  });

  const protoLabelOf = proto => (proto === 'gemini' ? 'Gemini 原生' : proto === 'anthropic' ? 'Anthropic 原生' : 'OpenAI 兼容');
  const channelLabelOf = ch => (ch === 'gm' ? 'GM' : ch === 'fetch' ? 'fetch' : '');

  const setAiConnBadge = (status, label) => {
    const map = { unconfigured: '未配置', idle: '待检测', testing: '检测中', ok: '可用', error: '不可用' };
    const safeStatus = map[status] ? status : 'idle';
    const text = label || map[safeStatus];
    aiTopStatusPill.dataset.status = safeStatus;
    aiTopStatusText.textContent = text;
    aiTestBadge.dataset.status = safeStatus;
    aiTestBadgeText.textContent = text;
  };

  const renderAiTestPlaceholder = () => {
    const vals = readAiFormValues();
    const preset = getAiProviderPreset(vals.provider);
    aiTestResult.replaceChildren();
    delete aiTestResult.dataset.tone;
    if (preset?.requiresApiKey && !vals.apiKey) {
      setAiConnBadge('unconfigured', '未配置');
      element('div', '未填写 API Key（当前为零 AI 本地摘要档）。填好 Key 后可点「获取模型」与「测试连接」。', aiTestResult).className = 'ai-test-detail';
    } else if (!vals.baseUrl) {
      setAiConnBadge('idle', '待配置');
      element('div', '请先填写 Base URL 后再测试连接。', aiTestResult).className = 'ai-test-detail';
    } else if (!vals.model) {
      setAiConnBadge('idle', '待检测');
      element('div', '尚未选择模型。点「测试连接」将先验证端点与 Key 连通性，建议先「获取模型」选取具体模型。', aiTestResult).className = 'ai-test-detail';
    } else {
      setAiConnBadge('idle', '待检测');
      element('div', `当前模型：${vals.model} · 点击「测试连接」验证 Key、端点与模型推理是否可用。`, aiTestResult).className = 'ai-test-detail';
    }
  };

  const syncAiCurrentModelPill = () => {
    const m = aiModel.value.trim();
    aiModelCurrentPill.textContent = m ? `当前：${m}` : '未选模型';
    aiModelCurrentPill.title = m || '尚未选择或填写模型';
  };

  const validateAiBaseUrlField = () => {
    const vals = readAiFormValues();
    const isCustom = vals.provider === 'custom';
    aiBaseUrlTag.textContent = isCustom ? '必填' : '可改填中转地址';
    aiBaseUrlTag.className = isCustom ? 'ai-req-tag' : 'muted';
    if (!vals.baseUrl) {
      if (isCustom) {
        aiBaseUrlError.textContent = '自定义模式必须填写 Base URL（如 https://your-relay.example/v1）';
        aiBaseUrlError.hidden = false;
        aiBaseUrl.setAttribute('aria-invalid', 'true');
        aiBaseUrl.setAttribute('aria-describedby', aiBaseUrlError.id);
      } else {
        aiBaseUrlError.hidden = true;
        aiBaseUrl.removeAttribute('aria-invalid');
        aiBaseUrl.removeAttribute('aria-describedby');
      }
      return false;
    }
    try {
      normalizeAiBaseUrl(vals.baseUrl);
      aiBaseUrlError.hidden = true;
      aiBaseUrl.removeAttribute('aria-invalid');
      aiBaseUrl.removeAttribute('aria-describedby');
      return true;
    } catch (err) {
      aiBaseUrlError.textContent = err?.message || 'Base URL 格式非法';
      aiBaseUrlError.hidden = false;
      aiBaseUrl.setAttribute('aria-invalid', 'true');
      aiBaseUrl.setAttribute('aria-describedby', aiBaseUrlError.id);
      return false;
    }
  };

  const syncProviderMetaUi = () => {
    const vals = readAiFormValues();
    const preset = getAiProviderPreset(vals.provider);
    const proto = resolveAiProtocol(vals);
    aiProtoChip.textContent = protoLabelOf(proto);
    aiCorsCard.dataset.cors = preset?.corsMode || 'custom';
    const prefix = preset?.corsMode === 'direct' ? '✓ ' : '';
    aiCorsBadge.textContent = `${prefix}${preset?.corsBadge || '自定义端点'}`;
    aiCorsEndpoint.textContent = preset?.modelsEndpointHint || '';
    aiProviderNote.textContent = preset?.note || '';
    aiBaseUrl.placeholder = preset?.baseUrl || 'https://your-openai-compatible-relay.example/v1';
    const urlValid = validateAiBaseUrlField();
    if (vals.provider === 'custom' || !urlValid) aiAdvanced.open = true;
  };

  const showAiModelsFeedback = ({ tone = 'info', title = '', hint = '', allowManualFocus = false } = {}) => {
    aiModelsFeedback.replaceChildren();
    if (!title && !hint) {
      aiModelsFeedback.hidden = true;
      return;
    }
    aiModelsFeedback.dataset.tone = tone;
    aiModelsFeedback.hidden = false;
    if (title) {
      const head = element('div', '', aiModelsFeedback); head.className = 'ai-fb-head';
      element('span', title, head);
    }
    if (hint) element('div', hint, aiModelsFeedback).className = 'ai-fb-hint';
    if (allowManualFocus) {
      const fallbackRow = element('div', '', aiModelsFeedback); fallbackRow.className = 'ai-inline-actions';
      const manualBtn = element('button', '改为手动填写模型名', fallbackRow);
      manualBtn.type = 'button'; manualBtn.className = 'ghost ai-compact-btn'; manualBtn.dataset.action = 'ai-manual-fallback';
      manualBtn.addEventListener('click', () => {
        setModelDropdownOpen(false);
        aiModel.focus();
        try { aiModel.select?.(); } catch { /* ignore */ }
      });
    }
  };

  const setModelDropdownOpen = open => {
    aiDropdownOpen = Boolean(open);
    aiModelDropdown.hidden = !aiDropdownOpen;
    aiModelDropdownToggle.setAttribute('aria-expanded', String(aiDropdownOpen));
    aiModelDropdownToggle.textContent = aiDropdownOpen ? '▴' : '▾';
    if (aiDropdownOpen) {
      renderAiModelOptions();
    }
  };

  const selectAiModelId = (modelId, { persist = true, closeDropdown = true } = {}) => {
    const clean = String(modelId || '').trim();
    if (!clean) return;
    const changed = aiModel.value.trim() !== clean;
    aiModel.value = clean;
    syncAiCurrentModelPill();
    if (closeDropdown) setModelDropdownOpen(false);
    showAiModelsFeedback({});
    if (persist) {
      persistAiSettings(changed ? `已选择模型 ${clean} 并保存` : `已保存模型 ${clean}`);
    }
    if (changed) renderAiTestPlaceholder();
  };

  const getFilteredModelItems = () => {
    const rawQuery = aiModelSearch.value.trim().toLowerCase();
    const tokens = rawQuery ? rawQuery.split(/\s+/u).filter(Boolean) : [];
    const currentVal = aiModel.value.trim();
    const list = [...aiFetchedModels];
    if (currentVal && !list.some(item => item.id === currentVal)) {
      list.unshift({ id: currentVal, label: '当前已填（手动/历史配置）', ownedBy: '', nonChat: false, isCurrentCustom: true });
    }
    if (!tokens.length) return list;
    return list.filter(item => {
      const hay = `${item.id} ${item.label || ''} ${item.ownedBy || ''}`.toLowerCase();
      return tokens.every(tok => hay.includes(tok));
    });
  };

  const renderAiModelOptions = () => {
    aiModelList.replaceChildren();
    const filtered = getFilteredModelItems();
    const total = aiFetchedModels.length;
    aiModelCount.textContent = total > 0
      ? (aiModelSearch.value.trim() ? `${filtered.length} / ${total}` : `共 ${total} 个`)
      : '未拉取';
    aiModelDropMeta.textContent = aiFetchedMeta || '点「获取模型」拉取远程列表';

    if (!filtered.length) {
      const emptyBox = element('div', '', aiModelList); emptyBox.className = 'ai-model-empty';
      const q = aiModelSearch.value.trim();
      if (q) {
        element('span', `未匹配到「${q}」`, emptyBox);
        const useManual = element('button', `直接使用「${q}」`, emptyBox);
        useManual.type = 'button'; useManual.className = 'soft ai-compact-btn'; useManual.dataset.action = 'ai-model-use-query';
        useManual.addEventListener('click', () => selectAiModelId(q));
      } else {
        element('span', '暂无已拉取的模型列表，请先点「获取模型」或在上方直接输入模型名。', emptyBox);
      }
      aiDropdownFocusedIdx = -1;
      return;
    }

    const currentVal = aiModel.value.trim();
    if (aiDropdownFocusedIdx >= filtered.length) aiDropdownFocusedIdx = filtered.length - 1;
    filtered.forEach((item, idx) => {
      const opt = element('button', '', aiModelList);
      opt.type = 'button';
      opt.className = 'ai-model-option';
      opt.setAttribute('role', 'option');
      opt.dataset.modelId = item.id;
      const isSelected = item.id === currentVal;
      opt.setAttribute('aria-selected', String(isSelected));
      if (idx === aiDropdownFocusedIdx) opt.dataset.focused = 'true';

      const main = element('span', '', opt); main.className = 'ai-model-opt-main';
      element('span', item.id, main).className = 'ai-model-opt-id';
      if (item.label) element('span', item.label, main).className = 'ai-model-opt-sub';
      if (item.isCurrentCustom) {
        element('span', '当前', opt).className = 'ai-model-opt-tag';
      } else if (item.nonChat) {
        element('span', '非对话', opt).className = 'ai-model-opt-tag';
      }
      if (isSelected) element('span', '✓', opt).className = 'ai-model-opt-check';

      opt.addEventListener('click', () => selectAiModelId(item.id));
    });
  };

  const persistAiSettings = (customOkText = '') => {
    const vals = readAiFormValues();
    const res = kg.saveSettings(vals);
    if (res.ok) {
      if (customOkText) {
        aiSaveStatus.textContent = customOkText;
      } else {
        aiSaveStatus.textContent = res.settings.apiKey
          ? (res.backend === 'gm' ? '已保存到 GM_setValue 隔离存储' : '已保存到本地 localStorage（非油猴降级模式）')
          : '已保存（零 AI 档）';
      }
    } else {
      aiSaveStatus.textContent = res.error || '保存失败';
    }
    syncStorageWarning();
    return res;
  };

  const setFetchModelsLoading = loading => {
    aiFetchingModels = loading;
    aiFetchModelsBtn.disabled = loading;
    aiFetchModelsCancelBtn.hidden = !loading;
    aiFetchModelsBtn.replaceChildren();
    if (loading) {
      element('span', '', aiFetchModelsBtn).className = 'ai-spinner';
      element('span', '获取中…', aiFetchModelsBtn);
    } else {
      aiFetchModelsBtn.textContent = '获取模型';
    }
  };

  const setTestConnLoading = loading => {
    aiTestingConnection = loading;
    aiTestBtn.disabled = loading;
    aiTestCancelBtn.hidden = !loading;
    aiTestBtn.replaceChildren();
    if (loading) {
      element('span', '', aiTestBtn).className = 'ai-spinner';
      element('span', '检测中…', aiTestBtn);
      setAiConnBadge('testing', '检测中');
    } else {
      aiTestBtn.textContent = '测试连接';
    }
  };

  let modelsRevision = 0;
  const invalidateModels = () => {
    modelsRevision += 1;
    aiFetchedModels = []; aiFetchedMeta = '';
    setModelDropdownOpen(false); showAiModelsFeedback({});
  };

  const handleFetchModels = async () => {
    if (aiFetchingModels) return;
    if (typeof kg.fetchModels !== 'function') {
      showAiModelsFeedback({ tone: 'error', title: '当前服务未启用模型拉取能力', hint: '请直接手动填写模型名。', allowManualFocus: true });
      return;
    }
    const vals = readAiFormValues();
    const revision = modelsRevision;
    setFetchModelsLoading(true);
    showAiModelsFeedback({ tone: 'info', title: '正在请求模型列表…', hint: '等待服务商返回，可随时点「取消」中断。' });
    try {
      const res = await kg.fetchModels(vals);
      const current = readAiFormValues();
      if (revision !== modelsRevision || ['provider', 'baseUrl', 'apiKey', 'transport'].some(key => vals[key] !== current[key])) return;
      if (res.aborted) {
        showAiModelsFeedback({ tone: 'warn', title: '已取消获取模型', hint: '可稍后重新获取或直接手动填写模型名。' });
        return;
      }
      if (!res.ok) {
        const statusPart = res.statusCode ? `（HTTP ${res.statusCode}）` : '';
        const title = `${res.label || '获取失败'}${statusPart}：${res.message || '无法拉取模型列表'}`;
        showAiModelsFeedback({
          tone: 'error',
          title,
          hint: `${res.hint || ''}（您仍可随时回退到手动填写模型名）`.trim(),
          allowManualFocus: true,
        });
        return;
      }
      aiFetchedModels = Array.isArray(res.models) ? res.models : [];
      const chText = channelLabelOf(res.channel);
      aiFetchedMeta = `${chText ? `${chText} · ` : ''}${res.latencyMs}ms · 共 ${aiFetchedModels.length} 个`;
      aiModelSearch.value = '';
      aiDropdownFocusedIdx = 0;
      setModelDropdownOpen(true);
      showAiModelsFeedback({
        tone: 'ok',
        title: `已获取 ${aiFetchedModels.length} 个模型（${res.latencyMs}ms）`,
      });
      try { aiModelSearch.focus(); } catch { /* ignore */ }
    } catch (err) {
      if (revision !== modelsRevision) return;
      showAiModelsFeedback({
        tone: 'error',
        title: `获取模型异常：${err?.message || err}`,
        hint: '请检查网络配置或直接手动填写模型名。',
        allowManualFocus: true,
      });
    } finally {
      setFetchModelsLoading(false);
    }
  };

  const renderAiTestResult = res => {
    aiTestResult.replaceChildren();
    if (!res) {
      renderAiTestPlaceholder();
      return;
    }
    if (res.aborted) {
      delete aiTestResult.dataset.tone;
      setAiConnBadge('idle', '已取消');
      element('div', '已取消本次连接测试。', aiTestResult).className = 'ai-test-detail';
      return;
    }
    const metaParts = [];
    if (res.model) metaParts.push(res.model);
    if (Number.isFinite(res.latencyMs) && res.latencyMs > 0) metaParts.push(`${res.latencyMs}ms`);

    if (res.ok) {
      const isDegraded = Boolean(res.degradedScope);
      aiTestResult.dataset.tone = isDegraded ? 'partial' : 'ok';
      setAiConnBadge('ok', isDegraded ? '端点可用' : '可用');
      const sum = element('div', '', aiTestResult); sum.className = 'ai-test-summary';
      element('span', isDegraded ? '✓ 端点可用（未测模型）' : '✓ 连接可用', sum);
      if (metaParts.length) element('span', metaParts.join(' · '), sum).className = 'ai-test-meta';
      if (res.testedWhat) element('div', res.testedWhat, aiTestResult).className = 'ai-test-detail';
      if (res.notTestedWhat) element('div', res.notTestedWhat, aiTestResult).className = 'ai-test-detail';
      if (res.hint) element('div', res.hint, aiTestResult).className = 'ai-test-detail';
      return;
    }

    aiTestResult.dataset.tone = 'error';
    setAiConnBadge(res.badgeStatus === 'unconfigured' ? 'unconfigured' : 'error', res.statusLabel || '不可用');
    const sum = element('div', '', aiTestResult); sum.className = 'ai-test-summary';
    element('span', `✕ ${res.statusLabel || '不可用'}`, sum);
    if (metaParts.length) element('span', metaParts.join(' · '), sum).className = 'ai-test-meta';
    if (res.message) element('div', res.message, aiTestResult).className = 'ai-test-detail';
    if (res.hint) element('div', res.hint, aiTestResult).className = 'ai-test-detail';
    if (res.testedWhat) element('div', `范围：${res.testedWhat}${res.notTestedWhat ? `；${res.notTestedWhat}` : ''}`, aiTestResult).className = 'ai-test-detail';
  };

  const handleTestConnection = async () => {
    if (aiTestingConnection) return;
    if (typeof kg.testConnection !== 'function') {
      renderAiTestResult({ ok: false, statusLabel: '不可用', message: '当前服务未启用连接测试能力' });
      return;
    }
    const vals = readAiFormValues();
    setTestConnLoading(true);
    aiTestResult.replaceChildren();
    aiTestResult.dataset.tone = 'info';
    element('div', vals.model ? `正在向模型「${vals.model}」发送极小测试请求…` : '尚未选择模型，正在探测端点与 Key 连通性…', aiTestResult).className = 'ai-test-detail';
    try {
      const res = await kg.testConnection(vals);
      renderAiTestResult(res);
      if (res.ok) {
        if (Array.isArray(res.models) && res.models.length && !aiFetchedModels.length) {
          aiFetchedModels = res.models;
          aiFetchedMeta = `${channelLabelOf(res.channel) ? `${channelLabelOf(res.channel)} · ` : ''}${res.latencyMs}ms · 共 ${res.models.length} 个`;
        }
        persistAiSettings(res.degradedScope ? '端点连通并已保存配置（建议再选定模型复测）' : '已自动保存当前配置');
      }
    } catch (err) {
      renderAiTestResult({ ok: false, category: 'network_error', statusLabel: '网络不通', message: err?.message || String(err) });
    } finally {
      setTestConnLoading(false);
    }
  };

  const syncAiForm = () => {
    const cfg = kg.getSettings();
    aiProvider.value = cfg.provider;
    aiLastProviderId = cfg.provider;
    aiBaseUrl.value = cfg.baseUrl;
    aiModel.value = cfg.model;
    aiApiKey.value = cfg.apiKey;
    aiTransport.value = cfg.transport;
    aiAutoGen.checked = cfg.autoGenerateOnLearn === true;
    syncProviderMetaUi();
    syncAiCurrentModelPill();
    renderAiTestPlaceholder();
  };

  let dismissUndoKeyToast = null;
  const clearUndoKeyToast = () => { dismissUndoKeyToast?.(); dismissUndoKeyToast = null; };

  aiProvider.addEventListener('change', () => {
    clearUndoKeyToast();
    const prevPreset = getAiProviderPreset(aiLastProviderId);
    const nextPreset = getAiProviderPreset(aiProvider.value);
    aiLastProviderId = aiProvider.value;
    if (nextPreset) {
      if (nextPreset.id === 'custom') {
        if (prevPreset && aiBaseUrl.value.trim() === prevPreset.baseUrl) aiBaseUrl.value = '';
      } else if (nextPreset.baseUrl) {
        aiBaseUrl.value = nextPreset.baseUrl;
      }
      if (nextPreset.id !== 'custom') {
        const curModel = aiModel.value.trim();
        if (!curModel || (prevPreset && curModel === prevPreset.model)) {
          aiModel.value = nextPreset.model || '';
        }
      }
    }
    invalidateModels();
    syncProviderMetaUi();
    syncAiCurrentModelPill();
    renderAiTestPlaceholder();
    persistAiSettings('已切换服务商并保存');
  });

  aiBaseUrl.addEventListener('input', () => {
    invalidateModels();
    syncProviderMetaUi();
  });
  aiBaseUrl.addEventListener('change', () => {
    syncProviderMetaUi();
    renderAiTestPlaceholder();
    persistAiSettings('已更新 Base URL 并保存');
  });

  aiApiKey.addEventListener('input', () => {
    clearUndoKeyToast();
    invalidateModels();
    if (!aiTestingConnection) renderAiTestPlaceholder();
  });
  aiApiKey.addEventListener('change', () => {
    renderAiTestPlaceholder();
    persistAiSettings();
  });

  aiModel.addEventListener('input', () => {
    syncAiCurrentModelPill();
    if (aiDropdownOpen) renderAiModelOptions();
  });
  aiModel.addEventListener('change', () => {
    syncAiCurrentModelPill();
    renderAiTestPlaceholder();
    persistAiSettings();
  });
  aiModel.addEventListener('keydown', ev => {
    if (isImeComposing(ev)) return;
    if (ev.key === 'ArrowDown' && !aiDropdownOpen && aiFetchedModels.length) {
      ev.preventDefault();
      setModelDropdownOpen(true);
      try { aiModelSearch.focus(); } catch { /* ignore */ }
    } else if (ev.key === 'Escape' && aiDropdownOpen) {
      ev.preventDefault();
      setModelDropdownOpen(false);
    }
  });

  aiModelDropdownToggle.addEventListener('click', () => {
    setModelDropdownOpen(!aiDropdownOpen);
    if (aiDropdownOpen) {
      try { aiModelSearch.focus(); } catch { /* ignore */ }
    }
  });
  shell.addEventListener('click', ev => {
    if (!aiDropdownOpen) return;
    if (aiModelCombo.contains(ev.target) || aiFetchModelsBtn.contains(ev.target)) return;
    setModelDropdownOpen(false);
  });
  aiModelManualBtn.addEventListener('click', () => {
    setModelDropdownOpen(false);
    aiModel.focus();
    try { aiModel.select?.(); } catch { /* ignore */ }
  });
  aiModelSearch.addEventListener('input', () => {
    aiDropdownFocusedIdx = 0;
    renderAiModelOptions();
  });
  aiModelSearch.addEventListener('keydown', ev => {
    if (isImeComposing(ev)) return;
    const items = getFilteredModelItems();
    if (ev.key === 'ArrowDown') {
      ev.preventDefault();
      if (items.length) {
        aiDropdownFocusedIdx = (aiDropdownFocusedIdx + 1) % items.length;
        renderAiModelOptions();
      }
    } else if (ev.key === 'ArrowUp') {
      ev.preventDefault();
      if (items.length) {
        aiDropdownFocusedIdx = aiDropdownFocusedIdx <= 0 ? items.length - 1 : aiDropdownFocusedIdx - 1;
        renderAiModelOptions();
      }
    } else if (ev.key === 'Enter') {
      ev.preventDefault();
      const targetItem = items[aiDropdownFocusedIdx] || items[0];
      if (targetItem) selectAiModelId(targetItem.id);
      else if (aiModelSearch.value.trim()) selectAiModelId(aiModelSearch.value.trim());
    } else if (ev.key === 'Escape') {
      ev.preventDefault();
      setModelDropdownOpen(false);
      aiModel.focus();
    }
  });

  aiTransport.addEventListener('change', () => {
    invalidateModels();
    persistAiSettings('已更新请求通道并保存');
  });
  aiAutoGen.addEventListener('change', () => {
    persistAiSettings(aiAutoGen.checked ? '已开启学完自动 AI 精读' : '已切换为静默本地留底（0 token）');
  });

  aiFetchModelsBtn.addEventListener('click', () => { void handleFetchModels(); });
  aiFetchModelsCancelBtn.addEventListener('click', () => { kg.abortFetchModels?.(); });
  aiTestBtn.addEventListener('click', () => { void handleTestConnection(); });
  aiTestCancelBtn.addEventListener('click', () => { kg.abortTestConnection?.(); });

  const aiSaveBtn = button('ai-save', '保存配置', aiActions, () => {
    persistAiSettings();
  }, false);
  aiSaveBtn.className = 'soft';
  const aiResetBtn = button('ai-reset', '恢复默认', aiActions, () => {
    clearUndoKeyToast();
    const def = getAiProviderPreset('deepseek');
    aiProvider.value = def.id;
    aiLastProviderId = def.id;
    aiBaseUrl.value = def.baseUrl;
    aiModel.value = def.model;
    aiTransport.value = 'auto';
    invalidateModels();
    syncProviderMetaUi();
    syncAiCurrentModelPill();
    const res = kg.saveSettings({
      provider: def.id,
      baseUrl: def.baseUrl,
      model: def.model,
      apiKey: aiApiKey.value,
      transport: 'auto',
    });
    aiSaveStatus.textContent = res.ok ? '已恢复默认模型配置（API Key 保留）' : (res.error || '恢复失败');
    renderAiTestPlaceholder();
  }, false);
  aiResetBtn.className = 'ghost';
  const aiClearBtn = button('ai-clear-key', '清空 Key', aiActions, () => {
    clearUndoKeyToast();
    const prevKey = aiApiKey.value.trim() || kg.getSettings?.()?.apiKey || '';
    const prevProvider = aiProvider.value;
    const res = kg.clearApiKey();
    aiApiKey.value = '';
    setKeyVisible(false);
    aiFetchedModels = [];
    aiFetchedMeta = '';
    setModelDropdownOpen(false);
    showAiModelsFeedback({});
    aiSaveStatus.textContent = res.ok ? '已清空本地 API Key' : (res.error || '清空失败');
    renderAiTestPlaceholder();
    if (res.ok && prevKey) {
      dismissUndoKeyToast = showToast({
        message: '已清空本地 API Key',
        duration: 6000,
        scope: 'panel',
        action: {
          label: '撤销',
          actionName: 'wd-undo-clear-key',
          onClick: () => {
            dismissUndoKeyToast = null;
            if (aiProvider.value !== prevProvider || aiApiKey.value.trim()) return;
            const restoreRes = kg.saveSettings({ ...readAiFormValues(), apiKey: prevKey });
            if (restoreRes.ok) {
              aiApiKey.value = prevKey;
              aiSaveStatus.textContent = '已恢复本地 API Key';
              renderAiTestPlaceholder();
            }
          },
        },
      });
    }
  }, false);
  aiClearBtn.className = 'danger';
  syncAiForm();

  const unsubscribeAiSettings = kg.onSettingsChange ? kg.onSettingsChange(() => {
    if (kgModal) {
      syncSubtitleControls();
      renderQaDock();
      renderQuizPane();
    }
  }) : () => {};

  // Group 4: 诊断与版本（收在设置页最底，工具项默认折叠）
  const diagGroup = element('div', '', settingsSheet); diagGroup.className = 'settings-group'; diagGroup.dataset.settingsGroup = 'diagnostics';
  const versionRow = element('div', '', diagGroup); versionRow.className = 'version-meta'; versionRow.dataset.versionInfo = '';
  element('span', `网大助手 ${version}`, versionRow);
  element('span', '本地隔离存储', versionRow);
  const diagFold = element('details', '', diagGroup); diagFold.className = 'diag-fold'; diagFold.dataset.diagFold = '';
  element('summary', '诊断工具（页面快照 · 播放日志）', diagFold);
  const diagFoldBody = element('div', '', diagFold); diagFoldBody.className = 'diag-fold-body';
  const diagBar = element('div', '', diagFoldBody); diagBar.className = 'diag-bar';
  const diagTrigger = button('diagnose', '页面诊断', diagBar, () => {
    const baseDiag = controller.diagnose();
    const subDiag = kg.getLastDiagnostics?.() || null;
    const payload = subDiag && baseDiag && typeof baseDiag === 'object' ? { ...baseDiag, subtitleDiagnostics: subDiag } : baseDiag;
    diagnostic.textContent = JSON.stringify(payload, null, 2);
    diagnosticBox.hidden = false;
  }, false);
  diagTrigger.className = 'soft';
  const diagnosticBox = element('div', '', diagFoldBody); diagnosticBox.dataset.diagnosticBox = ''; diagnosticBox.hidden = true;
  const diagControls = element('div', '', diagnosticBox); diagControls.className = 'diag-bar';
  element('small', '诊断快照', diagControls);
  const diagActions = element('div', '', diagControls); diagActions.className = 'diag-actions';
  const copyDiagButton = button('copy-diagnose', '复制', diagActions, async () => {
    if (!diagnostic.textContent) return;
    if (win.navigator?.clipboard?.writeText) {
      await win.navigator.clipboard.writeText(diagnostic.textContent);
      copyDiagButton.textContent = '已复制';
      if (copyDiagTimer !== null) win.clearTimeout(copyDiagTimer);
      copyDiagTimer = win.setTimeout(() => { copyDiagTimer = null; copyDiagButton.textContent = '复制'; }, 2000);
    }
  }, false);
  copyDiagButton.className = 'ghost';
  const closeDiagButton = button('close-diagnose', '收起', diagActions, () => { diagnosticBox.hidden = true; }, false);
  closeDiagButton.className = 'ghost';
  const diagnostic = element('pre', '', diagnosticBox);
  const playbackDiagnostics = element('details', '', diagFoldBody); playbackDiagnostics.className = 'separator';
  element('summary', '播放诊断日志', playbackDiagnostics);
  const recordingLabel = element('label', '', playbackDiagnostics); recordingLabel.className = 'check-row';
  const recording = element('input', '', recordingLabel); recording.type = 'checkbox'; recording.name = 'playback-log';
  element('span', '记录播放诊断', recordingLabel);
  const logActions = element('div', '', playbackDiagnostics); logActions.className = 'buttons';
  let logText = null;
  const copyPlaybackLogBtn = button('copy-playback-log', '复制诊断日志', logActions, async () => {
    const text = controller.getPlaybackLogText();
    logText?.remove();
    logText = null;
    if (!text) { logFeedback.textContent = '暂无日志，请先开启记录并复现问题。'; return; }
    try {
      await win.navigator.clipboard.writeText(text);
      logFeedback.textContent = '诊断日志已复制。';
    } catch {
      logText = element('textarea', '', playbackDiagnostics);
      logText.style.cssText = 'width:100%;font:inherit;'; logText.rows = 6; logText.readOnly = true;
      logText.setAttribute('aria-label', '播放诊断日志文本');
      logText.value = text;
      logText.focus();
      logText.select();
      logFeedback.textContent = '浏览器未允许直接复制，日志已选中，可按 Ctrl+C 或 ⌘C 复制。';
    }
  }, false);
  copyPlaybackLogBtn.className = 'ghost';
  const logFeedback = element('p', '默认关闭。日志保留在当前标签页，刷新前请先复制。', playbackDiagnostics);
  logFeedback.className = 'muted'; logFeedback.setAttribute('role', 'status');
  recording.addEventListener('change', () => {
    controller.setPlaybackLogging(recording.checked);
    logFeedback.textContent = recording.checked ? '正在记录。复现后可复制诊断日志。' : '已停止记录，仍可复制已有日志。';
  });

  let kgModal = null;
  let kgMapHandle = null;
  let kgLastResult = null;
  let kgViewingCourseId = null;
  let kgActiveTab = 'quick';
  let kgRunning = false;
  let kgLastScope = 'course';
  let kgLastUsedAi = false;
  let kgMapRenderedFor = null;
  let silentCaptureTimer = null;
  let lastSeenDoneKey = '';

  const getLiveCourseId = () => kg.getCurrentRouteCourseId?.() || null;

  const resolveCourseGuideBadgeState = (courseId, { isLive = false } = {}) => {
    const cid = courseId ? String(courseId) : '';
    const summary = cid ? (kg.getCourseArchiveSummary?.(cid) || null) : null;
    if (summary?.status === 'no-subtitle') {
      return { state: 'no-subtitle', enabled: false, label: 'AI 导览', tooltip: WD_NO_SUBTITLE_TOOLTIP, summary };
    }
    if (summary?.status === 'ai') {
      return { state: 'ai', enabled: true, label: 'AI 导览', tooltip: '', title: '已有 AI 精读导览，点击直接回溯', summary };
    }
    if (summary?.status === 'local') {
      return { state: 'local', enabled: true, label: 'AI 导览', tooltip: '', title: '已有本地讲义留底，点击直接回溯', summary };
    }
    if (isLive) {
      return { state: 'live', enabled: true, label: 'AI 导览', tooltip: '', title: '打开当前课程 AI 导览', summary: null };
    }
    return { state: 'pending', enabled: false, label: 'AI 导览', tooltip: WD_PENDING_GUIDE_TOOLTIP, summary: null };
  };

  const createCourseGuideBadge = parent => {
    const wrap = element('span', '', parent);
    wrap.className = 'course-guide-wrap';
    wrap.dataset.courseGuideWrap = '';
    const stopEv = ev => { ev.preventDefault(); ev.stopPropagation(); };
    wrap.addEventListener('click', stopEv);
    const btn = element('button', 'AI 导览', wrap);
    btn.type = 'button';
    btn.className = 'course-guide-btn';
    btn.dataset.courseGuideBtn = '';
    btn.addEventListener('click', ev => {
      ev.preventDefault();
      ev.stopPropagation();
      if (btn.disabled) return;
      const cid = btn.dataset.guideCourseId || null;
      if (cid) void openKnowledgeModal({ courseId: cid, scope: 'course', initialTab: 'quick' });
    });
    const tip = element('span', '', wrap);
    tip.className = 'course-guide-tip';
    tip.setAttribute('role', 'tooltip');
    tip.dataset.guideTooltip = '';
    tip.hidden = true;
    return { wrap, btn, tip };
  };

  const updateCourseGuideBadge = (badge, courseId, { isLive = false } = {}) => {
    if (!badge) return;
    const info = resolveCourseGuideBadgeState(courseId, { isLive });
    const cidStr = courseId ? String(courseId) : '';
    badge.btn.dataset.courseGuideBtn = cidStr;
    badge.btn.dataset.guideCourseId = cidStr;
    badge.btn.dataset.guideState = info.state;
    badge.btn.textContent = info.label;
    badge.btn.disabled = !info.enabled;
    badge.btn.setAttribute('aria-disabled', String(!info.enabled));
    badge.btn.setAttribute('aria-label', info.enabled ? (info.title || '打开课程 AI 导览') : info.tooltip);
    badge.btn.title = info.enabled ? (info.title || '') : '';
    badge.tip.textContent = info.tooltip || '';
    badge.tip.hidden = info.enabled || !info.tooltip;
  };

  const formatArchiveTime = ts => {
    if (!ts) return '';
    try {
      const d = new Date(ts);
      const now = new Date();
      const clockText = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
      if (d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate()) {
        return `今天 ${clockText}`;
      }
      return `${d.getMonth() + 1}/${d.getDate()} ${clockText}`;
    } catch { return ''; }
  };

  const renderGuidesPane = () => {
    const liveCid = getLiveCourseId();
    const activeTask = latest.tasks.find(t => t.id === latest.activeTaskId);
    const liveCourseObj = liveCid
      ? latest.tasks.flatMap(t => t.courses || []).find(c => String(c.id) === String(liveCid))
      : (activeTask?.courses.find(c => c.id === latest.currentCourseId) || null);
    const liveTitle = liveCourseObj?.title || (liveCid ? '当前打开的课程' : '打开当前页面课程导览');
    guidesLiveLabel.textContent = liveCid ? '当前页面课程' : '当前课程';
    guidesLiveTitle.textContent = liveTitle;
    guidesLiveTitle.title = liveTitle;
    guidesLiveCard.hidden = false;

    const allArchives = typeof kg.listArchives === 'function' ? (kg.listArchives() || []) : [];
    const q = guidesFilter.value.trim().toLocaleLowerCase();
    const filtered = q
      ? allArchives.filter(a => `${a.title || ''} ${a.subjectTitle || ''}`.toLocaleLowerCase().includes(q))
      : allArchives;
    guidesCountTag.textContent = allArchives.length ? `共 ${allArchives.length} 门` : '';
    guidesFilter.hidden = allArchives.length < 2;
    guidesList.replaceChildren();
    if (!allArchives.length) {
      element('p', '尚未沉淀历史讲义。学习任意课程时，助手将自动留底原字幕与本地讲义（0 token），方便随时回看。', guidesList).className = 'muted';
      return;
    }
    if (!filtered.length) {
      element('p', '没有匹配的课程讲义。', guidesList).className = 'muted';
      return;
    }
    for (const item of filtered) {
      const row = element('div', '', guidesList);
      row.className = 'guide-archive-item';
      row.dataset.guideArchiveCourse = item.courseId;
      const main = element('div', '', row);
      main.className = 'guide-archive-main';
      const titleEl = element('div', item.title || '未命名课程', main);
      titleEl.className = 'guide-archive-title';
      titleEl.title = item.title || '';
      const meta = element('div', '', main);
      meta.className = 'guide-archive-meta';
      const statusText = item.status === 'ai' ? 'AI 精读' : item.status === 'no-subtitle' ? '无字幕' : '本地讲义';
      const stTag = element('span', statusText, meta);
      stTag.className = 'guide-status-tag';
      stTag.dataset.status = item.status;
      if (item.subjectTitle) element('span', item.subjectTitle, meta);
      const timeStr = formatArchiveTime(item.updatedAt);
      if (timeStr) element('span', timeStr, meta);
      if (item.wrongCount > 0) {
        element('span', `错题 ${item.wrongCount}`, meta).className = 'guide-wrong-tag';
      }
      const badge = createCourseGuideBadge(row);
      updateCourseGuideBadge(badge, item.courseId, { isLive: Boolean(liveCid && String(liveCid) === String(item.courseId)) });
    }
  };
  let kgPendingQuestion = null;
  let kgProgressTimer = null;
  let kgElapsedTimer = null;
  let kgProgressDeterminate = false;
  let kgStartedAt = 0;
  let kgBannerBaseText = '';
  let kgEscHandler = null;
  let kgModalSessionId = 0;
  let kgAnalyzeSeq = 0;
  let kgQaSeq = 0;
  let kgQuizSeq = 0;
  let kgMapRenderSeq = 0;
  let kgMapFitTimer = null;
  let dismissUndoQaToast = null;
  let dismissRetryQaToast = null;
  let dismissRetryQuizToast = null;
  const clearQaToasts = () => {
    dismissUndoQaToast?.(); dismissUndoQaToast = null;
    dismissRetryQaToast?.(); dismissRetryQaToast = null;
  };
  const clearQuizToasts = () => {
    dismissRetryQuizToast?.(); dismissRetryQuizToast = null;
  };
  const syncKgAbortControls = () => {
    if (!kgModal) return;
    const anyBusy = Boolean(kgRunning || kgQaBusy || kgQuizBusy);
    kgModal.abortBtn.hidden = !anyBusy;
    if (kgModal.secPicker) kgModal.secPicker.disabled = anyBusy;
  };
  const stopKgProgress = () => {
    if (kgProgressTimer !== null) { win.clearTimeout(kgProgressTimer); kgProgressTimer = null; }
    if (kgElapsedTimer !== null) { win.clearInterval(kgElapsedTimer); kgElapsedTimer = null; }
    kgProgressDeterminate = false;
    kgStartedAt = 0;
    kgBannerBaseText = '';
    if (kgModal?.progressTrack) {
      kgModal.progressTrack.hidden = true;
      delete kgModal.progressTrack.dataset.indeterminate;
      kgModal.progressFill.style.transform = 'scaleX(0)';
    }
  };
  const updateKgProgress = (ratio = null, baseText = null) => {
    if (typeof baseText === 'string') kgBannerBaseText = baseText;
    if (!kgModal?.progressTrack) return;
    if (Number.isFinite(ratio)) {
      kgProgressDeterminate = true;
      delete kgModal.progressTrack.dataset.indeterminate;
      const clamped = Math.max(0.08, Math.min(0.96, ratio));
      kgModal.progressFill.style.transform = `scaleX(${clamped.toFixed(3)})`;
    } else {
      kgProgressDeterminate = false;
      kgModal.progressTrack.dataset.indeterminate = 'true';
      kgModal.progressFill.style.transform = '';
    }
  };
  const formatProgressBanner = baseText => {
    if (!baseText) return '';
    if (!kgStartedAt) return baseText;
    const secs = Math.floor((Date.now() - kgStartedAt) / 1000);
    return secs >= 1 ? `${baseText} · 已耗时 ${secs}s` : baseText;
  };
  const startKgProgress = (baseText = '') => {
    stopKgProgress();
    kgStartedAt = Date.now();
    kgBannerBaseText = baseText;
    kgProgressTimer = win.setTimeout(() => {
      kgProgressTimer = null;
      if (!kgModal?.progressTrack || !kgRunning) return;
      kgModal.progressTrack.hidden = false;
      if (!kgProgressDeterminate) {
        kgModal.progressTrack.dataset.indeterminate = 'true';
      }
    }, 500);
    kgElapsedTimer = win.setInterval(() => {
      if (!kgModal || !kgRunning || !kgStartedAt) return;
      if (kgBannerBaseText) {
        setKgBanner(formatProgressBanner(kgBannerBaseText), 'info');
      }
    }, 1000);
  };
  const renderSkeletonCards = (container, count = 2) => {
    if (!container) return;
    const wrap = element('div', '', container);
    wrap.className = 'kg-skeleton-wrap';
    wrap.dataset.kgSkeleton = '';
    wrap.setAttribute('aria-busy', 'true');
    for (let i = 0; i < count; i += 1) {
      const card = element('div', '', wrap); card.className = 'kg-skel-card';
      element('div', '', card).className = 'kg-skel-line is-title';
      element('div', '', card).className = 'kg-skel-line is-wide';
      element('div', '', card).className = 'kg-skel-line is-mid';
      element('div', '', card).className = 'kg-skel-line is-short';
    }
  };
  const destroyKgMap = () => {
    kgMapRenderSeq += 1;
    if (kgMapFitTimer !== null) { win.clearTimeout(kgMapFitTimer); kgMapFitTimer = null; }
    try { kgMapHandle?.destroy?.(); } catch { /* ignore */ }
    kgMapHandle = null;
    kgMapRenderedFor = null;
  };
  const closeKnowledgeModal = () => {
    kgModalSessionId += 1;
    kg.abort();
    try { kgQaAbort?.abort?.(); } catch { /* ignore */ }
    try { kgQuizAbort?.abort?.(); } catch { /* ignore */ }
    stopKgProgress();
    clearQaToasts();
    clearQuizToasts();
    dismissToastsByScope('modal');
    if (kgEscHandler) {
      try { win.removeEventListener('keydown', kgEscHandler); } catch { /* ignore */ }
      kgEscHandler = null;
    }
    kgRunning = false;
    kgQaBusy = false;
    kgQuizBusy = false;
    kgPendingQuestion = null;
    destroyKgMap();
    if (kgModal) { kgModal.backdrop.remove(); kgModal = null; }
  };
  const getSectionSegmentIndex = sectionId => {
    const list = getAllCourseSections();
    const target = list.find(s => String(s.sectionId || 'current') === String(sectionId || 'current'))
      || resolveFocusedSection()
      || list[0]
      || null;
    if (!target) return null;
    return buildSegmentIndex(target, { sectionId: target.sectionId || sectionId || 'current', durationSec: target.durationSec });
  };

  const appendHighlightedExcerpt = (container, sourceText, quoteText = '') => {
    const src = String(sourceText || '');
    const rawQuote = String(quoteText || '').trim();
    if (!src) return;
    const cleanQuote = normalizeCitationCompareText(rawQuote);
    // Find best matching substring in sourceText (verbatim or 3+ char keyword chunks) safely using text nodes
    const ranges = [];
    if (rawQuote.length >= 2) {
      const exactIdx = src.toLowerCase().indexOf(rawQuote.toLowerCase());
      if (exactIdx >= 0) {
        ranges.push([exactIdx, exactIdx + rawQuote.length]);
      } else if (cleanQuote.length >= 3) {
        const keywords = rawQuote.split(/[\s，,。！？!?；;：:、（）()《》「」“”"'\[\]【】]+/u).filter(w => w.length >= 2);
        for (const kw of keywords.slice(0, 6)) {
          const idx = src.toLowerCase().indexOf(kw.toLowerCase());
          if (idx >= 0) ranges.push([idx, idx + kw.length]);
        }
      }
    }
    if (!ranges.length) {
      container.append(document.createTextNode(src));
      return;
    }
    ranges.sort((a, b) => a[0] - b[0]);
    const merged = [];
    for (const [s, e] of ranges) {
      const prev = merged.at(-1);
      if (prev && s <= prev[1]) prev[1] = Math.max(prev[1], e);
      else merged.push([s, e]);
    }
    let pos = 0;
    for (const [s, e] of merged) {
      if (s > pos) container.append(document.createTextNode(src.slice(pos, s)));
      const mark = document.createElement('mark');
      mark.textContent = src.slice(s, e);
      container.append(mark);
      pos = e;
    }
    if (pos < src.length) container.append(document.createTextNode(src.slice(pos)));
  };

  const shortUnverifiedTag = reasonCode => {
    if (reasonCode === 'id_not_found') return 'ID不存在';
    if (reasonCode === 'time_out_of_bounds') return '时间越界';
    if (reasonCode === 'text_mismatch') return '原文不符';
    if (reasonCode === 'missing_source') return '无原字幕';
    return '待核实';
  };

  const focusDetailTimelineRow = refKey => {
    if (!kgModal || !refKey) return;
    switchKgTab('detail');
    const prevActive = kgModal.detailPane.querySelectorAll('[data-cite-highlighted="true"]');
    for (const node of prevActive) delete node.dataset.citeHighlighted;
    const row = [...kgModal.detailPane.querySelectorAll('[data-timeline-ref-key]')].find(el => el.dataset.timelineRefKey === refKey);
    if (row) {
      row.dataset.citeHighlighted = 'true';
      try { row.scrollIntoView?.({ block: 'center', behavior: 'smooth' }); } catch { /* ignore */ }
    }
  };

  const formatUnverifiedLabel = reasonCode => {
    const tag = shortUnverifiedTag(reasonCode);
    return tag === '待核实' ? '待核实' : `待核实 · ${tag}`;
  };

  const resetMarginEvidence = () => {
    if (!kgModal) return;
    for (const node of kgModal.dialog.querySelectorAll('[data-cite-highlighted="true"]')) delete node.dataset.citeHighlighted;
    for (const btn of kgModal.dialog.querySelectorAll('[data-cite-active="true"]')) delete btn.dataset.citeActive;
    kgModal.evidenceSlot.replaceChildren();
    kgModal.evidenceEmpty.hidden = false;
    delete kgModal.evidenceSlot.dataset.autoPreview;
  };

  const toggleInlineEvidence = ({ hostEl, triggerBtn, citation, sectionId, segIdx, onSeek, autoPreview = false }) => {
    if (!hostEl || !citation) return;
    const useMargin = Boolean(kgModal?.evidenceSlot);
    const wasAutoPreview = Boolean(useMargin && kgModal.evidenceSlot.dataset.autoPreview === 'true');
    const sameTrigger = Boolean(triggerBtn?.dataset?.citeActive === 'true');
    if (sameTrigger && !autoPreview && !wasAutoPreview) {
      if (useMargin) resetMarginEvidence();
      else {
        const existingSlot = hostEl.querySelector(':scope > .kg-evidence-slot');
        if (existingSlot) existingSlot.remove();
        delete hostEl.dataset.citeHighlighted;
        if (triggerBtn) delete triggerBtn.dataset.citeActive;
      }
      return;
    }

    if (useMargin) {
      resetMarginEvidence();
      kgModal.evidenceEmpty.hidden = true;
      if (autoPreview) kgModal.evidenceSlot.dataset.autoPreview = 'true';
    } else {
      const existingSlot = hostEl.querySelector(':scope > .kg-evidence-slot');
      for (const btn of hostEl.querySelectorAll('[data-cite-active="true"]')) delete btn.dataset.citeActive;
      if (existingSlot) existingSlot.remove();
      delete hostEl.dataset.citeHighlighted;
    }

    hostEl.dataset.citeHighlighted = 'true';
    if (triggerBtn) triggerBtn.dataset.citeActive = 'true';

    const targetHost = useMargin ? kgModal.evidenceSlot : hostEl;
    const slot = element('div', '', targetHost);
    slot.className = 'kg-evidence-slot';

    const closeSelf = () => {
      if (useMargin) {
        resetMarginEvidence();
      } else {
        slot.remove();
        delete hostEl.dataset.citeHighlighted;
        if (triggerBtn) delete triggerBtn.dataset.citeActive;
      }
    };

    if (citation.verified) {
      const resolvedSecId = citation.sectionId || sectionId || 'current';
      const resolvedIdx = segIdx || getSectionSegmentIndex(resolvedSecId);
      const neighbors = citation.segId && resolvedIdx ? resolvedIdx.getNeighbors(citation.segId) : { prev: citation.prevSegment || null, current: null, next: citation.nextSegment || null };
      const prevSeg = neighbors.prev || citation.prevSegment || null;
      const nextSeg = neighbors.next || citation.nextSegment || null;
      const curText = neighbors.current?.text || citation.excerpt || '';
      const displayId = citation.displayId || (citation.segId ? `[${citation.segId}]` : '');
      const timeRange = citation.endTimestamp && citation.endTimestamp !== citation.timestamp
        ? `${citation.timestamp} ~ ${citation.endTimestamp}`
        : (citation.timestamp || formatTimestamp(citation.seconds || 0));

      const card = element('div', '', slot);
      card.className = 'kg-evidence-card';
      card.dataset.kgEvidenceCard = '';
      card.dataset.citeStatus = 'verified';
      if (citation.segId) card.dataset.segId = citation.segId;
      if (citation.refKey) card.dataset.refKey = citation.refKey;

      const head = element('div', '', card); head.className = 'kg-ev-head';
      element('span', `${displayId ? `${displayId} · ` : ''}${timeRange}`, head);
      element('span', '✓ 已核对原文', head).className = 'kg-ev-verified-tag';

      if (prevSeg && prevSeg.text) {
        const prevBox = element('div', '', card); prevBox.className = 'kg-ev-neighbor'; prevBox.dataset.evNeighbor = 'prev';
        element('span', `上一段 ${prevSeg.displayId || `[${prevSeg.segId}]`} · ${prevSeg.timestamp || formatTimestamp(prevSeg.startSec || 0)}`, prevBox);
        element('div', prevSeg.text, prevBox);
      }

      const curBox = element('div', '', card); curBox.className = 'kg-ev-current'; curBox.dataset.evCurrent = '';
      element('span', `命中原字幕 ${displayId} · ${timeRange}`, curBox);
      const curBody = element('div', '', curBox);
      appendHighlightedExcerpt(curBody, curText || '（原字幕片段已匹配）', citation.rawQuote || citation.rawNote || '');

      if (nextSeg && nextSeg.text) {
        const nextBox = element('div', '', card); nextBox.className = 'kg-ev-neighbor'; nextBox.dataset.evNeighbor = 'next';
        element('span', `下一段 ${nextSeg.displayId || `[${nextSeg.segId}]`} · ${nextSeg.timestamp || formatTimestamp(nextSeg.startSec || 0)}`, nextBox);
        element('div', nextSeg.text, nextBox);
      }

      const actions = element('div', '', card); actions.className = 'kg-ev-actions';
      const seekUnmuteBtn = element('button', '▶ 跳播并开声', actions);
      seekUnmuteBtn.type = 'button'; seekUnmuteBtn.className = 'kg-mini-btn';
      seekUnmuteBtn.dataset.action = 'kg-evidence-seek-unmute';
      seekUnmuteBtn.dataset.seekSeconds = String(Math.floor(citation.seconds || 0));
      seekUnmuteBtn.addEventListener('click', ev => {
        ev.stopPropagation();
        (onSeek || handleKgSeek)({ sectionId: resolvedSecId, seconds: Math.floor(citation.seconds || 0), unmute: true });
      });

      const seekMutedBtn = element('button', '仅跳播', actions);
      seekMutedBtn.type = 'button'; seekMutedBtn.className = 'kg-mini-btn ghost';
      seekMutedBtn.dataset.action = 'kg-evidence-seek-only';
      seekMutedBtn.dataset.seekSeconds = String(Math.floor(citation.seconds || 0));
      seekMutedBtn.addEventListener('click', ev => {
        ev.stopPropagation();
        (onSeek || handleKgSeek)({ sectionId: resolvedSecId, seconds: Math.floor(citation.seconds || 0), unmute: false });
      });

      if (citation.refKey) {
        const gotoDetailBtn = element('button', '定位细读', actions);
        gotoDetailBtn.type = 'button'; gotoDetailBtn.className = 'kg-mini-btn ghost';
        gotoDetailBtn.dataset.action = 'kg-evidence-goto-detail';
        gotoDetailBtn.addEventListener('click', ev => {
          ev.stopPropagation();
          focusDetailTimelineRow(citation.refKey);
        });
      }
      if (useMargin && !autoPreview && kgModal.marginEvidence) {
        kgModal.marginEvidence.scrollTop = 0;
      }
      return;
    }

    // Unverified / untrusted citation inspection panel (NEVER shown as verified evidence!)
    const card = element('div', '', slot);
    card.className = 'kg-evidence-card kg-evidence-unverified';
    card.dataset.kgUnverifiedCard = '';
    card.dataset.citeStatus = 'unverified';
    if (citation.reasonCode) card.dataset.reasonCode = citation.reasonCode;

    const head = element('div', '', card); head.className = 'kg-ev-head';
    const unvTag = shortUnverifiedTag(citation.reasonCode);
    element('span', unvTag === '待核实' ? '未核实引用' : `未核实引用 · ${unvTag}`, head);
    const closeBtn = element('button', '收起', head);
    closeBtn.type = 'button'; closeBtn.className = 'kg-mini-btn ghost'; closeBtn.dataset.action = 'kg-evidence-close';
    closeBtn.addEventListener('click', ev => { ev.stopPropagation(); closeSelf(); });

    element('div', `核验失败原因：${citation.reason || '该引用未能与本课节原字幕核对一致，请勿当作已核实依据。'}`, card);

    const detailBox = element('div', '', card); detailBox.className = 'kg-ev-unverified-detail';
    element('div', `AI 原始引用：${citation.rawRef || citation.displayId || '（未提供有效编号）'}`, detailBox);
    if (citation.rawQuote) element('div', `AI 引述内容：「${citation.rawQuote}」`, detailBox);
    if (citation.rawNote && citation.rawNote !== citation.rawQuote) element('div', `AI 依据说明：${citation.rawNote}`, detailBox);
    if (citation.excerpt) {
      element('div', `该编号 ${citation.displayId || ''} 对应的实际原字幕：「${citation.excerpt}」`, detailBox);
    }
    if (useMargin && !autoPreview && kgModal.marginEvidence) {
      kgModal.marginEvidence.scrollTop = 0;
    }
  };

  const resolveCitationForItem = (item, sectionId) => {
    if (!item || typeof item !== 'object') return null;
    if (item.citation && typeof item.citation === 'object') return item.citation;
    const segIdx = getSectionSegmentIndex(sectionId);
    const hasRef = Boolean(item.segId || (Number.isFinite(item.seconds) && item.seconds >= 0));
    if (!hasRef) return null;
    if (segIdx && segIdx.segments.length) {
      return verifyCitation({
        segId: item.segId,
        seconds: item.seconds,
        quote: item.quote,
        sectionId,
      }, segIdx, { claimText: item.text || item.question || item.definition || '', minClaimCheckChars: 9999 });
    }
    if (Number.isFinite(item.seconds) && item.seconds >= 0) {
      const floorSec = Math.floor(item.seconds);
      return {
        status: 'verified',
        verified: true,
        segId: item.segId || null,
        displayId: item.segId ? `[${item.segId}]` : formatTimestamp(floorSec),
        refKey: item.refKey || null,
        sectionId: sectionId || 'current',
        seconds: floorSec,
        timestamp: formatTimestamp(floorSec),
        endTimestamp: formatTimestamp(floorSec),
        minuteLabel: `约第 ${Math.floor(floorSec / 60) + 1} 分钟`,
        excerpt: item.excerpt || item.text || '',
        rawQuote: '',
      };
    }
    return null;
  };

  const createCitationBtn = (parent, { item, sectionId, hostEl, onSeek, labelPrefix = '' } = {}) => {
    const citation = resolveCitationForItem(item, sectionId);
    if (!citation) return null;
    const btn = element('button', '', parent);
    btn.type = 'button';
    btn.dataset.citeStatus = citation.verified ? 'verified' : 'unverified';
    if (citation.verified) {
      const idPart = citation.segId ? `[${citation.segId}] ` : '';
      const tsPart = citation.timestamp || formatTimestamp(citation.seconds || 0);
      btn.textContent = `${labelPrefix}${idPart}${tsPart}`;
      btn.className = 'kg-cite-btn';
      if (citation.segId) btn.dataset.segId = citation.segId;
      if (citation.refKey) btn.dataset.refKey = citation.refKey;
      btn.dataset.seekSeconds = String(Math.floor(citation.seconds || 0));
      btn.title = '点击原地标黄并展开原字幕证据（再决定是否跳播开声）';
    } else {
      btn.textContent = formatUnverifiedLabel(citation.reasonCode);
      btn.className = 'kg-cite-btn kg-cite-unverified';
      if (citation.reasonCode) btn.dataset.reasonCode = citation.reasonCode;
      btn.title = '该引用未通过原字幕核验，点击在右侧边注查看详情与 AI 原始表述';
    }
    btn.addEventListener('click', ev => {
      ev.stopPropagation();
      const segIdx = getSectionSegmentIndex(citation.sectionId || sectionId);
      toggleInlineEvidence({
        hostEl: hostEl || parent,
        triggerBtn: btn,
        citation,
        sectionId: citation.sectionId || sectionId || 'current',
        segIdx,
        onSeek,
      });
    });
    return btn;
  };
  const cleanDisplayText = (text, maxLen = 140) => sanitizeCompleteText(text, { maxLen, allowShort: true, stripPrefixes: true });

  const resolveSectionSourceBadge = (sec, resultMeta = {}) => {
    if (sec?.hasSubtitle === false) {
      return sec.mode === 'highlight'
        ? { text: '本地摘要（平台看点）', tone: 'local', source: 'local' }
        : { text: '无字幕', tone: 'nosub', source: 'nosub' };
    }
    if (sec?.mode === 'ai') return { text: 'AI 生成', tone: 'ai', source: 'ai' };
    if (sec?.mode === 'highlight') return { text: '本地摘要（平台看点）', tone: 'local', source: 'local' };
    if (sec?.mode === 'placeholder') return { text: '目录占位', tone: 'local', source: 'local' };
    if (sec?.fallbackReason || resultMeta?.fallback) {
      return { text: '本地摘要（降级）', tone: 'fallback', source: 'fallback' };
    }
    return { text: '本地摘要', tone: 'local', source: 'local' };
  };

  const renderSourceCallout = (container, tree, resultMeta = {}) => {
    if (!tree || tree.noSubtitle || resultMeta.noSubtitle) return;
    const usedAi = Boolean(resultMeta.usedAi ?? (tree.mode === 'ai' || tree.mode === 'ai-partial'));
    const failedList = Array.isArray(resultMeta.failedSections) && resultMeta.failedSections.length
      ? resultMeta.failedSections
      : (Array.isArray(tree.failedSections) ? tree.failedSections : []);
    const isFallback = Boolean(resultMeta.fallback || failedList.length > 0 || tree.mode === 'ai-partial');
    // Pure AI mode: keep existing clean AI reading experience completely untouched!
    if (usedAi && !isFallback) return;

    const hasKey = Boolean(kg.getSettings()?.apiKey?.trim());
    const isPartial = usedAi && isFallback;
    const callout = element('div', '', container);
    callout.className = 'kg-source-callout';
    callout.dataset.kgSourceCallout = '';
    callout.dataset.tone = isFallback ? 'fallback' : 'local';
    callout.dataset.sourceState = isPartial
      ? 'partial-fallback'
      : isFallback
        ? 'fallback-error'
        : hasKey
          ? 'local-ready'
          : 'local-no-key';

    const bodyBox = element('div', '', callout); bodyBox.className = 'kg-source-callout-body';
    const titleText = isPartial
      ? '部分课节已降级为本地摘要'
      : '当前为本地摘要（未使用 AI），开启/修复 AI 解读可获得完整讲解';
    const titleEl = element('div', titleText, bodyBox);
    titleEl.className = 'kg-source-callout-title';
    titleEl.dataset.kgSourceCalloutTitle = '';

    const captionedSecs = (Array.isArray(tree?.sections) ? tree.sections : []).filter(s => s && s.hasSubtitle !== false);
    const focusSec = captionedSecs.find(s => String(s.sectionId) === String(kgFocusSectionId || tree?.activeSectionId || '')) || captionedSecs[0] || null;
    const preferSectionCallout = Boolean(!isFallback && hasKey && kgLastScope === 'course' && captionedSecs.length > 1 && focusSec);

    let descText = '';
    if (isPartial) {
      const detail = failedList.slice(0, 2).map(f => `《${f.title || '课节'}》（${f.reason || '调用失败'}）`).join('、');
      descText = detail
        ? `${detail}${failedList.length > 2 ? ` 等 ${failedList.length} 节` : ''}已改用本地摘要，其余课节为 AI 生成。`
        : (tree.fallbackReason || '部分课节 AI 解读失败，已局部改用本地摘要。');
    } else if (isFallback) {
      const rawReason = String(failedList[0]?.reason || tree.fallbackReason || 'AI 调用失败').trim();
      descText = rawReason.startsWith('降级原因') ? rawReason : `降级原因：${rawReason}`;
    } else if (!hasKey) {
      descText = '当前尚未配置 API Key，下方内容由本地字幕规则提炼（不消耗 token）；配置后即可使用 AI 解读。';
    } else if (preferSectionCallout) {
      descText = `已检测到本地 AI 配置，当前展示为默认本地摘要（0 token）；点「AI 解读本节」可快速解读当前节，或「解读全课」并行分析全部 ${captionedSecs.length} 节。`;
    } else {
      descText = '已检测到本地 AI 配置，当前展示为默认本地摘要（0 token）；点击「立即 AI 解读」即可生成完整讲解。';
    }
    const descEl = element('div', descText, bodyBox);
    descEl.className = 'kg-source-callout-desc';
    descEl.dataset.kgSourceCalloutDesc = '';

    const actions = element('div', '', callout); actions.className = 'kg-source-callout-actions';
    if (!isFallback && hasKey) {
      if (preferSectionCallout) {
        const runSecBtn = element('button', 'AI 解读本节', actions);
        runSecBtn.type = 'button'; runSecBtn.className = 'kg-mini-btn primary';
        runSecBtn.dataset.action = 'kg-callout-run-ai';
        runSecBtn.addEventListener('click', () => runKnowledge({ scope: 'section', sectionId: focusSec.sectionId, useAi: true, forceRefresh: false }));
        const runCourseBtn = element('button', `解读全课（${captionedSecs.length}节）`, actions);
        runCourseBtn.type = 'button'; runCourseBtn.className = 'kg-mini-btn ghost';
        runCourseBtn.dataset.action = 'kg-callout-run-course';
        runCourseBtn.addEventListener('click', () => runKnowledge({ scope: 'course', sectionId: focusSec.sectionId, useAi: true, forceRefresh: false }));
      } else {
        const runAiBtn = element('button', '立即 AI 解读', actions);
        runAiBtn.type = 'button'; runAiBtn.className = 'kg-mini-btn primary';
        runAiBtn.dataset.action = 'kg-callout-run-ai';
        runAiBtn.addEventListener('click', () => runKnowledge({ scope: kgLastScope, sectionId: kgFocusSectionId, useAi: true, forceRefresh: false }));
      }
      const cfgBtn = element('button', '前往 AI 设置', actions);
      cfgBtn.type = 'button'; cfgBtn.className = 'kg-mini-btn ghost';
      cfgBtn.dataset.action = 'kg-callout-settings';
      cfgBtn.addEventListener('click', openAiSettingsFromModal);
    } else {
      const cfgBtn = element('button', isFallback ? '修复 AI 设置' : '前往 AI 设置', actions);
      cfgBtn.type = 'button'; cfgBtn.className = 'kg-mini-btn primary';
      cfgBtn.dataset.action = 'kg-callout-settings';
      cfgBtn.addEventListener('click', openAiSettingsFromModal);
      if (isFallback && hasKey) {
        const retryBtn = element('button', '重试 AI 解读', actions);
        retryBtn.type = 'button'; retryBtn.className = 'kg-mini-btn ghost';
        retryBtn.dataset.action = 'kg-callout-retry-ai';
        retryBtn.addEventListener('click', () => runKnowledge({ scope: kgLastScope, sectionId: kgFocusSectionId, useAi: true, forceRefresh: true }));
      }
    }
  };

  const renderKnowledgeQuick = (container, tree, onSeek, onSwitchTab, resultMeta = {}) => {
    container.replaceChildren();
    const sections = Array.isArray(tree?.sections) ? tree.sections : [];
    if (!sections.length) { element('p', '暂无可展示的课节或字幕内容。', container).className = 'muted'; return; }

    renderSourceCallout(container, tree, resultMeta);

    const usedAi = Boolean(resultMeta.usedAi ?? (tree.mode === 'ai' || tree.mode === 'ai-partial'));
    const isFallback = Boolean(resultMeta.fallback || tree.mode === 'ai-partial');

    // Course-level overview card when multiple sections are present
    if (sections.length > 1) {
      const courseCard = element('div', '', container); courseCard.className = 'kg-card kg-card-course'; courseCard.dataset.kgCourseOverview = '';
      const head = element('div', '', courseCard); head.className = 'kg-card-head';
      element('h3', '整门课总览', head);
      const headRight = element('div', '', head); headRight.className = 'kg-card-head-right';
      const cleanScopeSub = String(tree.scopeLabel || `共 ${sections.length} 节`).replace(/^整门课[（(]?(.*)[）)]?$/u, '$1').trim() || `共 ${sections.length} 节`;
      element('span', cleanScopeSub, headRight);
      const courseSource = tree.noSubtitle
        ? { text: '无字幕', tone: 'nosub', source: 'nosub' }
        : (usedAi && !isFallback)
          ? { text: 'AI 生成', tone: 'ai', source: 'ai' }
          : (usedAi && isFallback)
            ? { text: 'AI 生成 · 局部降级', tone: 'fallback', source: 'fallback' }
            : isFallback
              ? { text: '本地摘要（降级）', tone: 'fallback', source: 'fallback' }
              : { text: '本地摘要', tone: 'local', source: 'local' };
      const courseSourceBadge = element('span', courseSource.text, headRight);
      courseSourceBadge.className = 'kg-badge';
      courseSourceBadge.dataset.tone = courseSource.tone;
      courseSourceBadge.dataset.kgSourceBadge = courseSource.source;
      // Avoid 3x repetition when header badge + partial fallback callout already announce partial fallback
      if (usedAi && isFallback) courseSourceBadge.hidden = true;
      const themes = Array.isArray(tree.courseThemes) ? tree.courseThemes.map(t => cleanDisplayText(t, 24)).filter(Boolean) : [];
      if (themes.length) {
        const themeBar = element('div', '', courseCard); themeBar.className = 'kg-theme-bar'; themeBar.dataset.kgCourseThemes = '';
        element('span', '核心主题', themeBar).className = 'kg-theme-label';
        for (const t of themes.slice(0, 5)) {
          element('span', t, themeBar).className = 'kg-theme-chip';
        }
      }
      const cleanOverview = cleanDisplayText(tree.overview || '', 160);
      if (cleanOverview) {
        const lead = element('p', cleanOverview, courseCard); lead.className = 'kg-one-line'; lead.dataset.kgOverview = '';
      }
      const cleanCourseKps = (Array.isArray(tree.courseKeyPoints) ? tree.courseKeyPoints : [])
        .map(kp => ({ ...kp, text: cleanDisplayText(kp?.text || '', 80) }))
        .filter(kp => kp.text);
      if (cleanCourseKps.length) {
        element('div', `全课核心要点 · ${cleanCourseKps.length}`, courseCard).className = 'kg-subhead';
        const ol = element('ol', '', courseCard); ol.className = 'kg-kp-list'; ol.dataset.kgCourseKeypoints = '';
        cleanCourseKps.forEach((kp, idx) => {
          const li = element('li', '', ol); li.className = 'kg-kp-item';
          element('span', String(idx + 1).padStart(2, '0'), li).className = 'kg-kp-num';
          const textWrap = element('span', kp.text, li); textWrap.className = 'kg-kp-text';
          const meta = element('span', '', li); meta.className = 'kg-kp-meta';
          const secIdx = Number.isFinite(kp.sectionIndex) ? kp.sectionIndex
            : (sections.findIndex(s => String(s.sectionId) === String(kp.sectionId)) + 1 || null);
          if (Array.isArray(kp.coveredSections) && kp.coveredSections.length > 1) {
            const tag = element('span', `跨 ${kp.coveredSections.length} 节`, meta);
            tag.className = 'kg-kp-sec-tag';
            tag.title = `覆盖第 ${kp.coveredSections.join('、')} 节`;
          } else if (secIdx) {
            const tag = element('span', `第 ${secIdx} 节`, meta);
            tag.className = 'kg-kp-sec-tag';
            if (kp.sectionTitle) tag.title = kp.sectionTitle;
          }
          createCitationBtn(meta, { item: kp, sectionId: kp.sectionId || 'current', hostEl: li, onSeek });
        });
      }
      if (Array.isArray(tree.skippedNoSubtitleSections) && tree.skippedNoSubtitleSections.length) {
        const skipBox = element('div', '', courseCard); skipBox.className = 'kg-skipped-box'; skipBox.dataset.kgSkippedList = '';
        const names = tree.skippedNoSubtitleSections.map(s => `《${s.title}》`).join('、');
        skipBox.textContent = `已静默跳过 ${tree.skippedNoSubtitleSections.length} 个无字幕课节：${names}`;
      }
    }

    const silentSkipMixed = sections.length > 1 && tree?.hasAnySubtitle === true;
    for (const sec of sections) {
      const isNoSub = sec.hasSubtitle === false;
      if (isNoSub && silentSkipMixed && sec.mode !== 'highlight') continue;
      const card = element('div', '', container); card.className = 'kg-card'; card.dataset.kgSectionCard = sec.sectionId || '';
      const head = element('div', '', card); head.className = 'kg-card-head';
      const titleText = `${sec.chapterTitle ? `${sec.chapterTitle} · ` : ''}${sec.title || '课节'}`;
      element('h3', titleText, head);
      const srcInfo = resolveSectionSourceBadge(sec, resultMeta);
      const secBadge = element('span', srcInfo.text, head);
      secBadge.className = 'kg-badge';
      secBadge.dataset.tone = srcInfo.tone;
      secBadge.dataset.kgSourceBadge = srcInfo.source;
      if (isNoSub && sections.length === 1 && resultMeta.noSubtitle) secBadge.hidden = true;

      if (isNoSub) {
        const noSubBox = element('div', '', card); noSubBox.className = 'kg-nosub-box'; noSubBox.dataset.kgNoSubtitle = sec.sectionId || 'current';
        element('strong', '本课无字幕', noSubBox);
        const detailReason = String(sec.subtitleReason || '该课节没有可用的 AI 字幕，因此无法生成时间轴导览、AI 问答与出题。').replace(/^本课无字幕[：:]\s*/u, '');
        element('div', detailReason, noSubBox);
        if (sec.mode !== 'highlight') continue;
      }

      if (usedAi && sec.mode !== 'ai' && sec.fallbackReason) {
        const secNote = element('div', '', card); secNote.className = 'kg-sec-fallback-note'; secNote.dataset.kgSecFallbackNote = sec.sectionId || '';
        element('span', `本节 AI 解读失败（${sec.fallbackReason}），已降级为本地摘要。`, secNote);
        const fixBtn = element('button', 'AI 设置', secNote); fixBtn.type = 'button'; fixBtn.className = 'kg-mini-btn ghost';
        fixBtn.addEventListener('click', openAiSettingsFromModal);
      }

      // 1. Section summary (guarded against truncated ellipsis fragments)
      const cleanSecSummary = cleanDisplayText(sec.summary || '', 140);
      if (cleanSecSummary) {
        const sum = element('p', cleanSecSummary, card); sum.className = 'kg-one-line'; sum.dataset.kgSectionSummary = '';
      }

      // 2. Core Key Points Card (drop truncated fragments cleanly)
      const cleanSecKps = (Array.isArray(sec.keyPoints) ? sec.keyPoints : [])
        .map(kp => ({ ...kp, text: cleanDisplayText(kp?.text || '', 80) }))
        .filter(kp => kp.text);
      if (cleanSecKps.length) {
        element('div', `核心要点 · ${cleanSecKps.length}`, card).className = 'kg-subhead';
        const ol = element('ol', '', card); ol.className = 'kg-kp-list'; ol.dataset.kgKeypoints = '';
        cleanSecKps.forEach((kp, idx) => {
          const li = element('li', '', ol); li.className = 'kg-kp-item';
          element('span', String(idx + 1).padStart(2, '0'), li).className = 'kg-kp-num';
          element('span', kp.text, li).className = 'kg-kp-text';
          createCitationBtn(li, { item: kp, sectionId: sec.sectionId || 'current', hostEl: li, onSeek });
        });
      }

      // Chunk summaries shown when long-section aggregation degraded
      if (Array.isArray(sec.chunkSummaries) && sec.chunkSummaries.length > 1) {
        const cleanChunks = sec.chunkSummaries
          .map(cs => ({ ...cs, summary: cleanDisplayText(cs?.summary || '', 120) }))
          .filter(cs => cs.summary);
        if (cleanChunks.length > 1) {
          element('div', `分段摘要 · ${cleanChunks.length}`, card).className = 'kg-subhead';
          const ul = element('ul', '', card); ul.className = 'kg-points'; ul.dataset.kgChunkSummaries = '';
          for (const cs of cleanChunks) {
            const li = element('li', '', ul);
            element('span', `第 ${cs.chunkIndex} 段：${cs.summary}`, li);
            createCitationBtn(li, { item: cs, sectionId: sec.sectionId || 'current', hostEl: li, onSeek });
          }
        }
      }

      // 3. 3-level Hierarchical Outline (default collapsed at 3rd level)
      const outline = Array.isArray(sec.outline) && sec.outline.length ? sec.outline : (Array.isArray(sec.topics) ? sec.topics : []);
      const cleanOutline = outline
        .map(topic => ({
          name: cleanDisplayText(topic?.name || '主题', 40) || '主题',
          points: (Array.isArray(topic?.points) ? topic.points : [])
            .map(pt => ({ ...pt, text: cleanDisplayText(pt?.text || '', 80) }))
            .filter(pt => pt.text),
        }))
        .filter(topic => topic.points.length > 0);
      if (cleanOutline.length) {
        element('div', '知识大纲', card).className = 'kg-subhead';
        const foldList = element('div', '', card); foldList.className = 'kg-fold-list'; foldList.dataset.kgOutline = '';
        for (const topic of cleanOutline) {
          const details = element('details', '', foldList); details.className = 'kg-topic-fold'; details.open = false;
          const summary = element('summary', '', details);
          element('span', topic.name, summary);
          element('span', `${topic.points.length}`, summary).className = 'kg-topic-count';
          const ul = element('ul', '', details); ul.className = 'kg-points';
          for (const pt of topic.points) {
            const li = element('li', '', ul);
            element('span', pt.text, li);
            createCitationBtn(li, { item: pt, sectionId: sec.sectionId || 'current', hostEl: li, onSeek });
          }
        }
      }

      // 4. Q&A Self-Check
      const cleanQuiz = (Array.isArray(sec.quiz) ? sec.quiz : [])
        .map(item => ({
          ...item,
          question: cleanDisplayText(item?.question || '', 120),
          answer: cleanDisplayText(item?.answer || '', 220),
        }))
        .filter(item => item.question && item.answer);
      if (cleanQuiz.length) {
        element('div', `自测 · ${cleanQuiz.length}`, card).className = 'kg-subhead';
        const qList = element('div', '', card); qList.className = 'kg-quiz-list'; qList.dataset.kgQuiz = '';
        cleanQuiz.forEach((item, idx) => {
          const qCard = element('div', '', qList); qCard.className = 'kg-quiz-item';
          const qTop = element('div', '', qCard); qTop.className = 'kg-quiz-q';
          element('span', `Q${idx + 1}. ${item.question}`, qTop);
          const qActions = element('div', '', qTop); qActions.className = 'kg-quiz-actions';
          createCitationBtn(qActions, { item, sectionId: sec.sectionId || 'current', hostEl: qCard, onSeek });
          const ansBox = element('div', item.answer, qCard); ansBox.className = 'kg-quiz-ans'; ansBox.dataset.kgQuizAnswer = ''; ansBox.hidden = true;
          const revealBtn = element('button', '答案', qActions); revealBtn.type = 'button'; revealBtn.className = 'kg-mini-btn ghost'; revealBtn.dataset.action = `kg-quiz-toggle-${sec.sectionIndex || 1}-${idx}`;
          revealBtn.addEventListener('click', () => {
            ansBox.hidden = !ansBox.hidden;
            revealBtn.textContent = ansBox.hidden ? '答案' : '收起';
          });
        });
      }

      // 5. Glossary / Term Cards (complete plain-language definitions + importance tag, never truncated)
      const cleanGlossary = (Array.isArray(sec.glossary) ? sec.glossary : [])
        .map(g => ({
          ...g,
          term: cleanDisplayText(g?.term || '', 32),
          definition: cleanDisplayText(g?.definition || '', 90),
        }))
        .filter(g => g.term && g.definition);
      if (cleanGlossary.length) {
        element('div', `术语 · ${cleanGlossary.length}`, card).className = 'kg-subhead';
        const grid = element('div', '', card); grid.className = 'kg-glossary-grid'; grid.dataset.kgGlossary = '';
        for (const g of cleanGlossary) {
          const tCard = element('div', '', grid); tCard.className = 'kg-term-item';
          const tHead = element('div', '', tCard); tHead.className = 'kg-term-head';
          const tTitleWrap = element('span', '', tHead); tTitleWrap.className = 'kg-term-title-wrap';
          element('strong', g.term, tTitleWrap);
          if (g.importance) {
            const tag = element('span', g.importance, tTitleWrap);
            tag.className = 'kg-term-tag';
            tag.dataset.core = String(g.isCore === true || g.importance === '本课重点');
          }
          createCitationBtn(tHead, { item: g, sectionId: sec.sectionId || 'current', hostEl: tCard, onSeek });
          element('p', g.definition, tCard).className = 'kg-term-def';
        }
      }
    }
  };

  const renderKnowledgeDetail = (container, tree, onSeek, resultMeta = {}) => {
    container.replaceChildren();
    const sections = Array.isArray(tree?.sections) ? tree.sections : [];
    if (!sections.length) { element('p', '暂无课节内容。', container).className = 'muted'; return; }
    renderSourceCallout(container, tree, resultMeta);
    const silentSkipMixed = sections.length > 1 && tree?.hasAnySubtitle === true;
    for (const sec of sections) {
      if (sec.hasSubtitle === false && silentSkipMixed && sec.mode !== 'highlight') continue;
      const card = element('div', '', container); card.className = 'kg-card';
      const head = element('div', '', card); head.className = 'kg-card-head';
      element('h3', `${sec.chapterTitle ? `${sec.chapterTitle} · ` : ''}${sec.title || '课节'}`, head);
      const srcInfo = resolveSectionSourceBadge(sec, resultMeta);
      const badge = element('span', srcInfo.text, head);
      badge.className = 'kg-badge';
      badge.dataset.tone = srcInfo.tone;
      badge.dataset.kgSourceBadge = srcInfo.source;
      if (sec.hasSubtitle === false) {
        const noSubBox = element('div', '', card); noSubBox.className = 'kg-nosub-box'; noSubBox.dataset.kgNoSubtitleDetail = sec.sectionId || 'current';
        element('strong', '本课无字幕', noSubBox);
        const detailReason = String(sec.subtitleReason || '该课节没有可用的 AI 字幕，因此无法生成时间轴导览、AI 问答与出题。').replace(/^本课无字幕[：:]\s*/u, '');
        element('div', detailReason, noSubBox);
        if (sec.mode !== 'highlight') continue;
      }
      const cleanSecSummary = cleanDisplayText(sec.summary || '', 140);
      if (cleanSecSummary) element('p', cleanSecSummary, card).className = 'kg-one-line';

      const outline = Array.isArray(sec.outline) && sec.outline.length ? sec.outline : (Array.isArray(sec.topics) ? sec.topics : []);
      const cleanOutline = outline
        .map(topic => ({
          name: cleanDisplayText(topic?.name || '主题', 40) || '主题',
          points: (Array.isArray(topic?.points) ? topic.points : [])
            .map(pt => ({ ...pt, text: cleanDisplayText(pt?.text || '', 80) }))
            .filter(pt => pt.text),
        }))
        .filter(topic => topic.points.length > 0);
      if (cleanOutline.length) {
        element('div', '完整知识点', card).className = 'kg-subhead';
        for (const topic of cleanOutline) {
          const tHead = element('div', topic.name, card); tHead.className = 'settings-title';
          const ul = element('ul', '', card); ul.className = 'kg-points';
          for (const pt of topic.points) {
            const li = element('li', '', ul);
            element('span', pt.text, li);
            createCitationBtn(li, { item: pt, sectionId: sec.sectionId || 'current', hostEl: li, onSeek });
          }
        }
      }

      if (Array.isArray(sec.timeline) && sec.timeline.length) {
        element('div', `字幕时间轴 · ${sec.timeline.length}`, card).className = 'kg-subhead';
        const tlBox = element('div', '', card); tlBox.dataset.kgTimeline = '';
        sec.timeline.forEach((item, idx) => {
          const segId = item.segId || `S${String(item.index || idx + 1).padStart(2, '0')}`;
          const secId = sec.sectionId || 'current';
          const refKey = item.refKey || `${secId}#${segId}`;
          const row = element('div', '', tlBox);
          row.className = 'kg-timeline-item';
          row.dataset.timelineSegId = segId;
          row.dataset.timelineRefKey = refKey;
          const secNum = Number.isFinite(item.startSec) ? Math.floor(item.startSec) : 0;
          const badgeBtn = element('span', `[${segId}] ${item.timestamp || formatTimestamp(secNum)}`, row);
          badgeBtn.className = 'kg-timeline-seg-badge';
          element('div', item.text || item.headline || '', row).className = 'kg-timeline-text';
          const playBtn = element('button', '▶ 跳播并开声', row);
          playBtn.type = 'button'; playBtn.className = 'kg-mini-btn ghost';
          playBtn.dataset.action = 'kg-timeline-seek-unmute';
          playBtn.dataset.seekSeconds = String(secNum);
          playBtn.addEventListener('click', ev => {
            ev.stopPropagation();
            onSeek({ sectionId: secId, seconds: secNum, unmute: true });
          });
        });
      }
    }
  };

  const ensureKgMapRendered = async () => {
    if (!kgModal || !kgLastResult?.markdown) return;
    const sid = kgModalSessionId;
    const targetSvg = kgModal.svg;
    const token = `${kgLastResult.tree?.generatedAt || ''}:${kgLastResult.markdown.length}`;
    const fitSoon = () => {
      if (typeof win.requestAnimationFrame === 'function') {
        win.requestAnimationFrame(() => { if (sid === kgModalSessionId) kgMapHandle?.fit?.(); });
      } else {
        kgMapHandle?.fit?.();
      }
      if (typeof win.setTimeout === 'function') {
        if (kgMapFitTimer !== null) win.clearTimeout(kgMapFitTimer);
        kgMapFitTimer = win.setTimeout(() => {
          kgMapFitTimer = null;
          if (sid === kgModalSessionId) kgMapHandle?.fit?.();
        }, 120);
      }
    };
    if (kgMapRenderedFor === token && kgMapHandle) {
      if (kgActiveTab === 'map') fitSoon();
      return;
    }
    destroyKgMap();
    const renderSeq = ++kgMapRenderSeq;
    kgModal.engineFoot.textContent = '正在渲染交互导图…';
    const nextHandle = await renderKnowledgeMindmap({
      svg: targetSvg,
      markdown: kgLastResult.markdown,
      onSeek: handleKgSeek,
      ...(kg.mapOptions || {}),
    });
    if (sid !== kgModalSessionId || renderSeq !== kgMapRenderSeq || !kgModal || kgModal.svg !== targetSvg) {
      try { nextHandle?.destroy?.(); } catch { /* ignore */ }
      return;
    }
    kgMapHandle = nextHandle;
    kgMapRenderedFor = token;
    kgModal.engineFoot.textContent = '滚轮缩放，拖拽画布，点击节点折叠或点击时间跳播';
    if (kgActiveTab === 'map') fitSoon();
  };

  let kgFocusSectionId = null;
  let kgActiveChatSessionId = null;
  let kgQaExpanded = true;
  let kgQaBusy = false;
  let kgQuizBusy = false;
  let kgQaAbort = null;
  let kgQuizAbort = null;

  const getAllCourseSections = () => {
    const raw = Array.isArray(kgLastResult?.courseData?.sections) ? kgLastResult.courseData.sections : [];
    const treeSecs = Array.isArray(kgLastResult?.tree?.sections) ? kgLastResult.tree.sections : [];
    const merged = [];
    const byId = new Map();
    for (const s of raw) {
      const id = String(s.sectionId || 'current');
      const copySec = { ...s };
      byId.set(id, copySec);
      merged.push(copySec);
    }
    for (const t of treeSecs) {
      const id = String(t.sectionId || 'current');
      const hit = byId.get(id);
      if (hit) {
        Object.assign(hit, {
          hasSubtitle: typeof hit.hasSubtitle === 'boolean' ? hit.hasSubtitle : t.hasSubtitle,
          subtitleStatus: hit.subtitleStatus && hit.subtitleStatus !== 'pending' ? hit.subtitleStatus : t.subtitleStatus,
          subtitleReason: hit.subtitleReason || t.subtitleReason || '',
          subtitleLogs: hit.subtitleLogs?.length ? hit.subtitleLogs : (t.subtitleLogs || []),
          summary: t.summary || hit.summary || '',
          keyPoints: t.keyPoints || hit.keyPoints || [],
          outline: t.outline || t.topics || hit.outline || [],
          topics: t.topics || t.outline || hit.topics || [],
          timeline: t.timeline?.length ? t.timeline : hit.timeline,
        });
      } else {
        const copyTree = { ...t };
        byId.set(id, copyTree);
        merged.push(copyTree);
      }
    }
    return merged;
  };

  const resolveFocusedSection = () => {
    const list = getAllCourseSections();
    if (!list.length) return null;
    if (kgFocusSectionId) {
      const match = list.find(s => String(s.sectionId) === String(kgFocusSectionId));
      if (match) return match;
    }
    return list.find(s => s.active) || list[0];
  };

  const getCurrentCourseId = () => kgLastResult?.courseData?.courseId || kgLastResult?.tree?.courseId || 'unknown';

  const openAiSettingsFromModal = () => {
    closeKnowledgeModal();
    adding = false;
    setOpen(true);
    setPanelTab('ai');
    if (aiApiKey.value.trim()) aiModel.focus();
    else aiApiKey.focus();
  };

  const renderTextWithCitations = (container, text, sectionId, hostEl, onSeek, knownCitations = []) => {
    container.replaceChildren();
    const tokens = tokenizeTextWithCitations(text);
    const segIdx = getSectionSegmentIndex(sectionId);
    const knownBySeg = new Map();
    for (const c of (Array.isArray(knownCitations) ? knownCitations : [])) {
      if (c?.segId && !knownBySeg.has(c.segId)) knownBySeg.set(c.segId, c);
    }

    const mountInlineCite = cite => {
      const btn = element('button', '', container);
      btn.type = 'button';
      btn.dataset.citeStatus = cite.verified ? 'verified' : 'unverified';
      if (cite.verified) {
        btn.className = 'kg-inline-cite';
        btn.textContent = cite.displayId || `[${cite.segId}]`;
        if (cite.segId) btn.dataset.segId = cite.segId;
        if (cite.refKey) btn.dataset.refKey = cite.refKey;
        btn.dataset.seekSeconds = String(Math.floor(cite.seconds || 0));
        btn.title = `点击原地标黄并展开原字幕 ${cite.displayId || ''}（${cite.timestamp}）`;
      } else {
        btn.className = 'kg-inline-cite kg-cite-unverified';
        btn.textContent = `待核实(${cite.rawRef || cite.displayId || '?'})`;
        if (cite.reasonCode) btn.dataset.reasonCode = cite.reasonCode;
        btn.title = '该引用未通过原字幕核验，点击查看核验详情';
      }
      btn.addEventListener('click', ev => {
        ev.stopPropagation();
        toggleInlineEvidence({
          hostEl: hostEl || container,
          triggerBtn: btn,
          citation: cite,
          sectionId: cite.sectionId || sectionId || 'current',
          segIdx,
          onSeek,
        });
      });
    };

    for (const tok of tokens) {
      if (tok.type === 'text') {
        container.append(document.createTextNode(tok.text));
      } else if (tok.type === 'segRef') {
        for (const ref of tok.refs) {
          const matchedKnown = knownBySeg.get(ref.segId);
          const verified = matchedKnown || verifyCitation({ segId: ref.raw, sectionId: ref.sectionId || sectionId }, segIdx);
          mountInlineCite(verified);
        }
      } else if (tok.type === 'timeRef') {
        const verified = verifyCitation({ time: tok.raw, sectionId }, segIdx);
        mountInlineCite(verified);
      }
    }
  };

  const hasAnyCourseSubtitleCandidate = () => {
    const raw = Array.isArray(kgLastResult?.courseData?.sections) ? kgLastResult.courseData.sections : [];
    if (!raw.length) return false;
    if ((kgLastResult?.courseData?.captionedSections || 0) > 0) return true;
    return raw.some(s => s.hasSubtitle === true || (!s.subtitleChecked && s.hasSubtitle !== false));
  };

  const syncSectionPicker = () => {
    if (!kgModal) return;
    const list = getAllCourseSections();
    const focused = resolveFocusedSection();
    kgModal.secPicker.replaceChildren();
    for (const sec of list) {
      const noSubTag = sec.hasSubtitle === false ? ' [无字幕]' : '';
      const opt = element('option', `${sec.sectionIndex || ''}${sec.sectionIndex ? '. ' : ''}${sec.title || '课节'}${noSubTag}`, kgModal.secPicker);
      opt.value = String(sec.sectionId || 'current');
    }
    if (focused) {
      kgFocusSectionId = String(focused.sectionId || 'current');
      kgModal.secPicker.value = kgFocusSectionId;
    }
    kgModal.secPickerWrap.hidden = list.length === 0;
  };

  const syncSubtitleDiagnosticsView = () => {
    if (!kgModal) return;
    const logs = kgLastResult?.courseData?.subtitleDiagnostics || kgLastResult?.tree?.subtitleDiagnostics || [];
    const hasLogs = logs.length > 0;
    const failCount = logs.filter(item => !item.ok).length;
    const okCount = logs.length - failCount;
    kgModal.subDiagWrap.hidden = !hasLogs;
    kgModal.subDiagPre.textContent = hasLogs ? formatSubtitleDiagnosticsText(logs) : '';
    kgModal.metaSummary.textContent = hasLogs
      ? (okCount === 0
        ? `字幕 ${logs.length} 路未命中 ⓘ`
        : `用量 · 诊断 ${logs.length} 条 ⓘ`)
      : '用量 ⓘ';
  };

  const syncSubtitleControls = () => {
    if (!kgModal) return;
    const focused = resolveFocusedSection();
    const focusedHasSub = sectionHasSubtitle(focused);
    const courseCanAnalyze = hasAnyCourseSubtitleCandidate();
    const noSubTip = '本课无字幕：该课节没有 AI 字幕，无法生成时间轴导览/问答/出题';
    const courseNoSubTip = '本课无字幕：整门课未检测到可用 AI 字幕';

    kgModal.secAiBtn.disabled = kgRunning || !focusedHasSub;
    kgModal.secAiBtn.title = !focusedHasSub ? noSubTip : '仅使用 AI 分析当前选中的课节';
    kgModal.quizAiBtn.disabled = kgRunning || kgQuizBusy || !focusedHasSub;
    kgModal.quizAiBtn.title = !focusedHasSub ? noSubTip : '依据当前课节字幕用 AI 出题';
    kgModal.courseAiBtn.disabled = kgRunning || !courseCanAnalyze;
    kgModal.courseAiBtn.title = !courseCanAnalyze ? courseNoSubTip : '按课节分段分析整门课（自动跳过无字幕课节）';
    const canRegen = kgLastScope === 'section' ? focusedHasSub : courseCanAnalyze;
    kgModal.regenBtn.disabled = kgRunning || !canRegen;
    const hasKey = Boolean(kg.getSettings()?.apiKey?.trim());
    kgModal.qaInput.disabled = kgQaBusy || !focusedHasSub;
    kgModal.qaSendBtn.disabled = kgQaBusy || !hasKey || !focusedHasSub;
  };

  const renderQaDock = () => {
    if (!kgModal) return;
    const focused = resolveFocusedSection();
    const focusedHasSub = sectionHasSubtitle(focused);
    const courseId = getCurrentCourseId();
    const sectionId = focused?.sectionId || 'current';
    const sectionTitle = focused?.title || '当前课节';
    const hasKey = Boolean(kg.getSettings()?.apiKey?.trim());
    const stored = loadSectionChat(win, courseId, sectionId, kgActiveChatSessionId);
    kgActiveChatSessionId = stored.activeSessionId;
    const messages = stored.messages || [];
    const sessions = stored.sessions || [];
    const curSession = stored.session || null;

    kgModal.qaTitle.textContent = `课节问答 · ${sectionTitle}`;
    kgModal.qaTitle.title = kgModal.qaTitle.textContent;
    if (kgModal.qaSessionSelect) {
      kgModal.qaSessionSelect.replaceChildren();
      for (const s of sessions) {
        const prefix = s.kind === 'deepdive' ? '[深挖] ' : '';
        const opt = element('option', `${prefix}${s.title} (${s.messages?.length || 0})`, kgModal.qaSessionSelect);
        opt.value = s.id;
      }
      kgModal.qaSessionSelect.value = kgActiveChatSessionId;
      kgModal.qaSessionSelect.hidden = sessions.length <= 1 && curSession?.kind !== 'deepdive';
      kgModal.qaSessionSelect.disabled = kgQaBusy;
    }
    if (kgModal.qaNewSessionBtn) kgModal.qaNewSessionBtn.disabled = kgQaBusy;
    kgModal.qaToggleBtn.textContent = kgQaExpanded ? '收起 ▾' : `展开 (${messages.length}) ▴`;
    kgModal.qaClearBtn.hidden = messages.length === 0;
    kgModal.qaClearBtn.disabled = kgQaBusy;
    kgModal.qaNoSub.hidden = focusedHasSub;
    if (!focusedHasSub) {
      kgModal.qaNoSub.textContent = '本课无字幕，暂不可提问';
    }
    kgModal.qaNoAi.hidden = !focusedHasSub || hasKey;
    kgModal.qaInput.placeholder = !focusedHasSub
      ? '本课无字幕，暂不可提问'
      : hasKey
        ? (curSession?.kind === 'deepdive'
          ? '独立错题深挖会话（确认后回车发送）'
          : '针对本节继续追问…')
        : '需先配置 AI';
    kgModal.qaSendBtn.disabled = kgQaBusy || !hasKey || !focusedHasSub;
    kgModal.qaSendBtn.title = !focusedHasSub ? '本课无字幕，无法基于字幕提问' : '';
    kgModal.qaInput.disabled = kgQaBusy || !focusedHasSub;

    const showPendingQa = Boolean(
      kgQaBusy
      && kgPendingQuestion
      && kgPendingQuestion.courseId === courseId
      && String(kgPendingQuestion.sectionId) === String(sectionId)
      && (!kgPendingQuestion.sessionId || kgPendingQuestion.sessionId === kgActiveChatSessionId)
    );
    kgModal.qaThread.hidden = !kgQaExpanded || (!focusedHasSub && !messages.length);
    kgModal.qaThread.replaceChildren();
    if (kgQaExpanded && (focusedHasSub || messages.length)) {
      const segIdx = getSectionSegmentIndex(sectionId);
      if (!messages.length && !showPendingQa) {
        const emptyHint = hasKey
          ? (curSession?.kind === 'deepdive'
            ? `当前为全新独立错题深挖会话「${curSession.title}」（不会混入历史对话），确认下方预填提问后点击「发送」。`
            : '暂无对话，输入问题后 AI 将只引用本节字幕编号 [Sxx] 并支持原地展开核验。')
          : '需先配置 AI 后方可提问。';
        element('p', emptyHint, kgModal.qaThread).className = 'muted';
      } else {
        for (const msg of messages) {
          const bubble = element('div', '', kgModal.qaThread);
          bubble.className = 'kg-qa-msg';
          bubble.dataset.role = msg.role;
          if (msg.role === 'assistant') {
            const textDiv = element('div', '', bubble);
            renderTextWithCitations(textDiv, msg.content, sectionId, bubble, handleKgSeek, msg.citations || []);
            if (Array.isArray(msg.citations) && msg.citations.length) {
              const citeWrap = element('div', '', bubble); citeWrap.className = 'kg-qa-cites';
              for (const rawC of msg.citations) {
                const c = typeof rawC?.verified === 'boolean'
                  ? rawC
                  : verifyCitation(rawC, segIdx, { claimText: rawC?.note || '' });
                const chip = element('button', '', citeWrap);
                chip.type = 'button';
                chip.dataset.citeStatus = c.verified ? 'verified' : 'unverified';
                if (c.verified) {
                  const idLabel = c.segId ? `[${c.segId}]` : '';
                  chip.textContent = `依据 ${idLabel} ${c.timestamp}${c.note ? ` · ${c.note}` : ''}`.trim();
                  chip.className = 'kg-qa-cite';
                  if (c.segId) chip.dataset.segId = c.segId;
                  if (c.refKey) chip.dataset.refKey = c.refKey;
                  chip.dataset.seekSeconds = String(Math.floor(c.seconds || 0));
                  chip.title = '点击原地标黄并展开原字幕证据';
                } else {
                  chip.textContent = `${formatUnverifiedLabel(c.reasonCode)} (${c.rawRef || '?'})`;
                  chip.className = 'kg-qa-cite kg-cite-unverified';
                  if (c.reasonCode) chip.dataset.reasonCode = c.reasonCode;
                  chip.title = '该引用未通过原字幕查表校验，点击查看详情';
                }
                chip.addEventListener('click', ev => {
                  ev.stopPropagation();
                  toggleInlineEvidence({
                    hostEl: bubble,
                    triggerBtn: chip,
                    citation: c,
                    sectionId: c.sectionId || sectionId,
                    segIdx,
                    onSeek: handleKgSeek,
                  });
                });
              }
            }
            if (msg.contextMeta?.truncated) {
              element('div', `上下文：超长课节已按相关性精选 ${msg.contextMeta.selectedSegments}/${msg.contextMeta.totalSegments} 段字幕`, bubble).className = 'kg-qa-meta';
            }
          } else {
            bubble.textContent = msg.content;
          }
        }
        if (showPendingQa) {
          const optBubble = element('div', kgPendingQuestion.text, kgModal.qaThread);
          optBubble.className = 'kg-qa-msg';
          optBubble.dataset.role = 'user';
          optBubble.dataset.optimistic = 'true';
          const pendBox = element('div', '', kgModal.qaThread);
          pendBox.className = 'kg-qa-msg';
          pendBox.dataset.role = 'pending';
          pendBox.dataset.kgQaPending = '';
          const pendLeft = element('span', '', pendBox);
          pendLeft.className = 'kg-qa-pending-left';
          element('span', '', pendLeft).className = 'ai-spinner';
          element('span', '正在查阅本节字幕整理回答…', pendLeft);
          const stopQaBtn = element('button', '停止', pendBox);
          stopQaBtn.type = 'button';
          stopQaBtn.className = 'danger kg-mini-btn';
          stopQaBtn.dataset.action = 'kg-qa-stop';
          stopQaBtn.addEventListener('click', () => { kgQaAbort?.abort?.(); });
        }
        kgModal.qaThread.scrollTop = kgModal.qaThread.scrollHeight;
      }
    }
  };

  const handleQaSend = async (retryQuestion = null) => {
    if (!kgModal || kgQaBusy) return;
    const focused = resolveFocusedSection();
    if (!focused) {
      setKgBanner('当前未识别到课节上下文，无法提问。', 'warn');
      return;
    }
    if (!sectionHasSubtitle(focused)) {
      setKgBanner(focused.subtitleReason || '本课无字幕：该课节没有 AI 字幕，因此无法基于字幕进行 AI 问答。', 'warn');
      renderQaDock();
      return;
    }
    const question = typeof retryQuestion === 'string' ? retryQuestion.trim() : kgModal.qaInput.value.trim();
    if (!question) {
      try { kgModal.qaInput.focus(); } catch { /* ignore */ }
      return;
    }
    const hasKey = Boolean(kg.getSettings()?.apiKey?.trim());
    if (!hasKey) {
      setKgBanner('需先配置 AI：请先点击「AI 设置」填写 Provider、Base URL 与 API Key 后再向 AI 提问。', 'warn');
      renderQaDock();
      return;
    }
    const reqModalSid = kgModalSessionId;
    const reqSeq = ++kgQaSeq;
    const reqCourseId = getCurrentCourseId();
    const reqSectionId = focused.sectionId || 'current';
    const reqSessionId = kgActiveChatSessionId;
    clearQaToasts();
    kgPendingQuestion = {
      courseId: reqCourseId,
      sectionId: reqSectionId,
      sessionId: reqSessionId,
      text: question,
    };
    kgModal.qaInput.value = '';
    kgQaBusy = true;
    kgQaExpanded = true;
    syncKgAbortControls();
    renderQaDock();
    setKgBanner(`正在结合《${focused.title}》带编号字幕向 AI 提问…`, 'info');
    try {
      kgQaAbort?.abort?.();
      kgQaAbort = typeof AbortController === 'function' ? new AbortController() : null;
      const deps = kg.getTransportDeps ? kg.getTransportDeps() : {};
      const res = await askSectionQuestion({
        win,
        courseTitle: kgLastResult?.tree?.courseTitle || '当前课程',
        courseId: reqCourseId,
        section: focused,
        question,
        sessionId: kgActiveChatSessionId,
        settings: kg.getSettings(),
        gmRequest: deps.gmRequest,
        fetchFn: deps.fetchFn,
        signal: kgQaAbort?.signal,
      });
      if (reqModalSid !== kgModalSessionId || reqSeq !== kgQaSeq || !kgModal) return;
      kgPendingQuestion = null;
      if (res.ok) {
        if (res.sessionId) kgActiveChatSessionId = res.sessionId;
        const unverifiedCount = (res.message?.citations || []).filter(c => c && !c.verified).length;
        setKgBanner(unverifiedCount > 0
          ? `已回答，检测到 ${unverifiedCount} 条未通过原字幕核验的引用（已标为「未核实」，点击可查看核验详情）。`
          : (res.contextMeta?.truncated
            ? `已回答（超长课节按相关性选取 ${res.contextMeta.selectedSegments}/${res.contextMeta.totalSegments} 段字幕，点击引用可先原地核对原字幕再决定跳播）。`
            : '已回答，点击引用编号可先原地标黄展开原字幕，再决定是否跳播并开声。'), unverifiedCount > 0 ? 'warn' : 'info');
      } else {
        kgModal.qaInput.value = question;
        const errMsg = res.error || 'AI 提问失败。';
        setKgBanner(errMsg, 'warn');
        if (!res.aborted) {
          dismissRetryQaToast = showToast({
            message: errMsg,
            tone: 'error',
            duration: 0,
            scope: 'modal',
            action: {
              label: '重试',
              actionName: 'wd-retry-qa',
              onClick: () => {
                dismissRetryQaToast = null;
                if (reqModalSid !== kgModalSessionId || !kgModal || kgQaBusy) return;
                if (getCurrentCourseId() !== reqCourseId || String(resolveFocusedSection()?.sectionId || 'current') !== String(reqSectionId)) return;
                if (kgActiveChatSessionId !== reqSessionId) return;
                void handleQaSend(question);
              },
            },
          });
        }
      }
    } finally {
      if (reqModalSid === kgModalSessionId && reqSeq === kgQaSeq) {
        kgPendingQuestion = null;
        kgQaBusy = false;
        syncKgAbortControls();
        renderQaDock();
      }
    }
  };

  const startWrongQuestionDeepDive = (question, chosenIndex, focusedSection) => {
    if (!kgModal || !question || kgQaBusy) return;
    clearQaToasts();
    const courseId = getCurrentCourseId();
    const sectionId = focusedSection?.sectionId || 'current';
    const segIdx = getSectionSegmentIndex(sectionId);
    const shortLabel = String(question.question || '').slice(0, 16);
    const created = createSectionChatSession(win, courseId, sectionId, {
      kind: 'deepdive',
      title: `深挖：${shortLabel}`,
      quizQuestionId: question.id || null,
    });
    kgActiveChatSessionId = created.sessionId;
    const prefill = buildWrongQuestionDeepDivePrompt({
      question,
      chosenIndex,
      section: focusedSection,
      segmentIndex: segIdx,
    });
    kgQaExpanded = true;
    renderQaDock();
    kgModal.qaInput.value = prefill;
    try { kgModal.qaInput.focus(); } catch { /* ignore */ }
    setKgBanner('已创建独立错题深挖会话（不复用旧对话）并预填题干、选项、正确答案、解析与原字幕依据，确认后按回车或点击「发送」开始深挖。', 'info');
  };

  const renderQuizPane = () => {
    if (!kgModal) return;
    const container = kgModal.quizPane;
    container.replaceChildren();
    const focused = resolveFocusedSection();
    const focusedHasSub = sectionHasSubtitle(focused);
    const courseId = getCurrentCourseId();
    const sectionId = focused?.sectionId || 'current';
    const sectionTitle = focused?.title || '当前课节';
    const hasKey = Boolean(kg.getSettings()?.apiKey?.trim());
    const stored = loadSectionQuiz(win, courseId, sectionId);

    const headCard = element('div', '', container); headCard.className = 'kg-card';
    const headRow = element('div', '', headCard); headRow.className = 'kg-card-head';
    element('h3', `课节出题自测 · 《${sectionTitle}》`, headRow);
    const actions = element('div', '', headRow); actions.className = 'diag-actions';
    const genBtn = element('button', '', actions);
    genBtn.type = 'button'; genBtn.className = stored ? 'ghost' : 'primary';
    genBtn.dataset.action = stored ? 'kg-quiz-regenerate' : 'kg-quiz-generate';
    genBtn.disabled = kgQuizBusy || !focusedHasSub;
    if (kgQuizBusy) {
      element('span', '', genBtn).className = 'ai-spinner';
      element('span', '出题中…', genBtn);
      const stopQuizBtn = element('button', '停止', actions);
      stopQuizBtn.type = 'button'; stopQuizBtn.className = 'danger';
      stopQuizBtn.dataset.action = 'kg-quiz-stop';
      stopQuizBtn.addEventListener('click', () => { kgQuizAbort?.abort?.(); });
    } else {
      genBtn.textContent = stored ? '重新出题' : '用 AI 出题';
    }
    if (!focusedHasSub) genBtn.title = '本课无字幕，无法基于字幕出题';
    genBtn.addEventListener('click', () => runSectionQuiz({ forceRefresh: Boolean(stored) }));

    if (!focusedHasSub) {
      const noSubBox = element('div', '', headCard); noSubBox.className = 'kg-nosub-box'; noSubBox.dataset.kgQuizNosub = '';
      element('strong', '本课无字幕', noSubBox);
      const detailReason = String(focused?.subtitleReason || '该课节没有可用的 AI 字幕，因此无法生成时间轴导览、AI 问答与出题。').replace(/^本课无字幕[：:]\s*/u, '');
      element('div', detailReason, noSubBox);
      if (!stored) return;
    }

    if (stored) {
      const tm = formatCacheClock(stored.cachedAt);
      const badge = element('span', `本地缓存试题${tm ? ` · ${tm}` : ''}`, headCard);
      badge.className = 'kg-badge'; badge.dataset.tone = 'cache'; badge.dataset.kgQuizCache = '';
    }

    if (!hasKey && !stored) {
      const noAi = element('div', '', headCard); noAi.className = 'kg-qa-noai'; noAi.dataset.kgQuizNoai = '';
      element('span', '需先配置 AI 才可出题', noAi);
      const goCfg = element('button', '去设置', noAi); goCfg.type = 'button'; goCfg.className = 'kg-mini-btn primary';
      goCfg.addEventListener('click', openAiSettingsFromModal);
      return;
    }

    if (!stored) {
      if (kgQuizBusy) {
        renderSkeletonCards(container, 2);
      } else {
        element('p', '点击右上角「用 AI 出题」，依据本节字幕生成 3–5 道自测题并缓存。', headCard).className = 'muted';
      }
      return;
    }

    const attempt = stored.attempt || { answers: {}, submitted: false };
    const answers = { ...(attempt.answers || {}) };
    const persistAttempt = nextAttempt => {
      stored.attempt = nextAttempt;
      saveSectionQuiz(win, courseId, sectionId, stored);
    };

    if (attempt.submitted) {
      const graded = gradeSectionQuiz(stored.questions, answers);
      const scoreBar = element('div', '', container); scoreBar.className = 'kg-score-bar'; scoreBar.dataset.kgQuizScore = '';
      scoreBar.dataset.tone = graded.choiceTotal > 0
        ? (graded.percent >= 80 ? 'pass' : graded.percent >= 60 ? 'mid' : 'low')
        : 'mid';
      const scoreText = graded.choiceTotal > 0
        ? `选择题得分：${graded.choiceCorrect} / ${graded.choiceTotal}（${graded.percent}%）${graded.shortTotal ? ` · 另含 ${graded.shortTotal} 道简答题` : ''}`
        : `共 ${graded.shortTotal} 道简答题（对照参考答案自评）`;
      element('span', scoreText, scoreBar);
      const resetAns = element('button', '重做本题组', scoreBar); resetAns.type = 'button'; resetAns.className = 'kg-mini-btn ghost';
      resetAns.addEventListener('click', () => {
        persistAttempt({ answers: {}, submitted: false, submittedAt: null });
        renderQuizPane();
      });
    }

    const gradedMap = attempt.submitted ? gradeSectionQuiz(stored.questions, answers).details : {};
    let firstQuizCitePreview = null;
    stored.questions.forEach((q, idx) => {
      const qCard = element('div', '', container); qCard.className = 'kg-card'; qCard.dataset.kgQuizItem = q.id;
      const qHead = element('div', '', qCard); qHead.className = 'kg-card-head';
      const typeLabel = q.type === 'choice' ? '选择题' : '简答题';
      element('h3', `${idx + 1}. [${typeLabel}] ${q.question}`, qHead);
      const qCiteBtn = createCitationBtn(qHead, { item: q, sectionId, hostEl: qCard, onSeek: handleKgSeek });
      if (!firstQuizCitePreview && qCiteBtn && qCiteBtn.dataset.citeStatus === 'verified') {
        const citeObj = resolveCitationForItem(q, sectionId);
        if (citeObj?.verified) firstQuizCitePreview = { hostEl: qCard, triggerBtn: qCiteBtn, citation: citeObj, sectionId };
      }

      if (q.type === 'choice') {
        const optList = element('div', '', qCard); optList.className = 'kg-opt-list';
        const gInfo = gradedMap[q.id];
        q.options.forEach((optText, optIdx) => {
          const label = element('label', '', optList); label.className = 'kg-opt-row';
          const radio = element('input', '', label);
          radio.type = 'radio'; radio.name = `wd-quiz-${sectionId}-${q.id}`; radio.value = String(optIdx);
          radio.checked = answers[q.id] === optIdx;
          radio.disabled = Boolean(attempt.submitted);
          radio.addEventListener('change', () => {
            answers[q.id] = optIdx;
            persistAttempt({ ...attempt, answers });
          });
          element('span', optText, label);
          if (gInfo) {
            if (optIdx === q.correctIndex) label.dataset.grade = 'correct';
            else if (optIdx === gInfo.chosen && !gInfo.correct) label.dataset.grade = 'wrong';
          }
        });
        if (gInfo) {
          const fbRow = element('div', '', qCard); fbRow.className = 'kg-wrong-bar';
          const fb = element('p', gInfo.correct ? '✓ 回答正确' : `✕ 回答有误（正确答案：${q.answerLetter}）`, fbRow);
          fb.className = 'kg-grade-msg';
          fb.dataset.grade = gInfo.correct ? 'correct' : 'wrong';
          if (!gInfo.correct) {
            const deepBtn = element('button', '深挖这道题', fbRow);
            deepBtn.type = 'button';
            deepBtn.className = 'kg-mini-btn soft';
            deepBtn.dataset.action = 'kg-quiz-deepdive';
            deepBtn.dataset.questionId = q.id;
            deepBtn.title = '新建独立深挖会话并预填本题题干、选项、解析与原字幕依据';
            deepBtn.addEventListener('click', () => startWrongQuestionDeepDive(q, gInfo.chosen, focused));
          }
        }
      } else {
        const shortInput = element('input', '', qCard);
        shortInput.type = 'text'; shortInput.className = 'kg-short-input';
        shortInput.name = `wd-short-${q.id}`;
        shortInput.placeholder = '在此记录你的简答思路（自动保存，提交后对照参考答案自评）';
        shortInput.value = String(answers[q.id] ?? '');
        shortInput.addEventListener('input', () => {
          answers[q.id] = shortInput.value;
          persistAttempt({ ...attempt, answers });
        });
        element('small', '简答题不做自动判分，展开下方参考答案与解析自行核对。', qCard).className = 'muted';
      }

      const expFold = element('details', '', qCard); expFold.className = 'kg-explain-fold'; expFold.open = Boolean(attempt.submitted);
      element('summary', q.type === 'choice' ? '查看答案与解析' : '查看参考答案与解析', expFold);
      const expBody = element('div', '', expFold); expBody.className = 'kg-explain-body';
      if (q.type === 'choice') {
        element('div', `正确答案：${q.options[q.correctIndex] || q.answerLetter}`, expBody);
      } else {
        element('div', `参考答案：${q.referenceAnswer}`, expBody);
      }
      if (q.explanation) {
        const expText = element('div', '', expBody);
        renderTextWithCitations(expText, `解析：${q.explanation}`, sectionId, expBody, handleKgSeek, q.citation ? [q.citation] : []);
      } else if (q.citation || (Number.isFinite(q.seconds) && q.seconds >= 0)) {
        const jumpRow = element('div', '', expBody); jumpRow.className = 'row';
        const isVerified = q.citation ? q.citation.verified : true;
        element('small', isVerified ? '原字幕依据' : '原字幕依据：未通过核验', jumpRow).className = 'muted';
        createCitationBtn(jumpRow, { item: q, sectionId, hostEl: expBody, onSeek: handleKgSeek });
      }
    });

    if (kgActiveTab === 'quiz' && firstQuizCitePreview) {
      toggleInlineEvidence({
        ...firstQuizCitePreview,
        segIdx: getSectionSegmentIndex(firstQuizCitePreview.citation.sectionId || sectionId),
        onSeek: handleKgSeek,
        autoPreview: true,
      });
    }

    if (!attempt.submitted) {
      const footer = element('div', '', container); footer.className = 'buttons';
      const submitBtn = element('button', '提交作答并判分', footer);
      submitBtn.type = 'button'; submitBtn.className = 'primary'; submitBtn.dataset.action = 'kg-quiz-submit';
      submitBtn.addEventListener('click', () => {
        const res = submitSectionQuizAttempt(win, courseId, sectionId, stored, answers);
        stored.attempt = res.attempt;
        renderQuizPane();
      });
    }
  };

  const runSectionQuiz = async ({ forceRefresh = false } = {}) => {
    if (!kgModal || kgQuizBusy) return;
    const focused = resolveFocusedSection();
    if (!focused) { setKgBanner('当前未识别到课节，无法出题。', 'warn'); return; }
    if (!sectionHasSubtitle(focused)) {
      switchKgTab('quiz');
      setKgBanner(focused.subtitleReason || '本课无字幕：该课节没有 AI 字幕，因此无法基于字幕出题。', 'warn');
      return;
    }
    const reqModalSid = kgModalSessionId;
    const reqSeq = ++kgQuizSeq;
    const reqCourseId = getCurrentCourseId();
    const reqSectionId = focused.sectionId || 'current';
    clearQuizToasts();
    switchKgTab('quiz');
    kgQuizBusy = true;
    syncKgAbortControls();
    renderQuizPane();
    setKgBanner(forceRefresh ? `正在为《${focused.title}》重新生成题目…` : `正在加载或生成《${focused.title}》自测题…`, 'info');
    try {
      kgQuizAbort?.abort?.();
      kgQuizAbort = typeof AbortController === 'function' ? new AbortController() : null;
      const deps = kg.getTransportDeps ? kg.getTransportDeps() : {};
      const res = await generateSectionQuiz({
        win,
        courseTitle: kgLastResult?.tree?.courseTitle || '当前课程',
        courseId: reqCourseId,
        section: focused,
        settings: kg.getSettings(),
        forceRefresh,
        gmRequest: deps.gmRequest,
        fetchFn: deps.fetchFn,
        signal: kgQuizAbort?.signal,
      });
      if (reqModalSid !== kgModalSessionId || reqSeq !== kgQuizSeq || !kgModal) return;
      if (res.ok) {
        setKgBanner(res.fromCache
          ? `已加载《${focused.title}》本地缓存试题（0 token）；可继续作答或点「重新出题」。`
          : `已为《${focused.title}》生成 ${res.quiz.questions.length} 道自测题并缓存到本地。`, 'info');
      } else {
        const errMsg = res.error || 'AI 出题失败。';
        setKgBanner(errMsg, 'warn');
        if (!res.aborted) {
          dismissRetryQuizToast = showToast({
            message: errMsg,
            tone: 'error',
            duration: 0,
            scope: 'modal',
            action: {
              label: '重试',
              actionName: 'wd-retry-quiz',
              onClick: () => {
                dismissRetryQuizToast = null;
                if (reqModalSid !== kgModalSessionId || !kgModal || kgQuizBusy) return;
                if (getCurrentCourseId() !== reqCourseId || String(resolveFocusedSection()?.sectionId || 'current') !== String(reqSectionId)) return;
                void runSectionQuiz({ forceRefresh });
              },
            },
          });
        }
      }
    } finally {
      if (reqModalSid === kgModalSessionId && reqSeq === kgQuizSeq) {
        kgQuizBusy = false;
        syncKgAbortControls();
        renderQuizPane();
      }
    }
  };

  const openKnowledgeModal = async ({ courseId = null, targetSectionId = null, scope = null, initialTab = 'quick' } = {}) => {
    if (!kgModal) {
      kgModalSessionId += 1;
      const backdrop = document.createElement('div');
      backdrop.className = 'kg-backdrop';
      backdrop.dataset.knowledgeModal = '';
      root.insertBefore(backdrop, toastStack);
      const dialog = element('div', '', backdrop); dialog.className = 'kg-dialog'; dialog.setAttribute('role', 'dialog'); dialog.setAttribute('aria-label', '课程知识点导览与导图');
      const head = element('div', '', dialog); head.className = 'kg-head';
      const headTop = element('div', '', head); headTop.className = 'kg-head-top';
      const titleWrap = element('div', '', headTop); titleWrap.className = 'kg-title-wrap';
      const kgTitle = element('h2', 'AI 导览', titleWrap); kgTitle.dataset.kgTitle = '';
      const kgBadge = element('span', '本地摘要（未使用 AI）', titleWrap); kgBadge.className = 'kg-badge'; kgBadge.dataset.tone = 'local'; kgBadge.dataset.kgMode = '';
      const kgScopeBadge = element('span', '', titleWrap); kgScopeBadge.className = 'kg-badge'; kgScopeBadge.dataset.tone = 'scope'; kgScopeBadge.dataset.kgScope = ''; kgScopeBadge.hidden = true;
      const kgCacheBadge = element('span', '', titleWrap); kgCacheBadge.className = 'kg-badge'; kgCacheBadge.dataset.tone = 'cache'; kgCacheBadge.dataset.kgCache = ''; kgCacheBadge.hidden = true;

      const headControls = element('div', '', headTop); headControls.className = 'kg-head-controls';
      const metaFold = element('details', '', headControls); metaFold.className = 'kg-meta-fold'; metaFold.dataset.kgMetaFold = ''; metaFold.open = false;
      const metaSummary = element('summary', '0 tokens ⓘ', metaFold); metaSummary.dataset.kgMetaSummary = '';
      const metaBody = element('div', '', metaFold); metaBody.className = 'kg-meta-body';
      const estimateBar = element('div', '', metaBody); estimateBar.className = 'kg-estimate'; estimateBar.dataset.kgEstimate = '';
      const subDiagWrap = element('div', '', metaBody); subDiagWrap.dataset.kgSubDiag = ''; subDiagWrap.hidden = true;
      const subDiagHead = element('div', '', subDiagWrap); subDiagHead.className = 'kg-diag-head';
      element('small', '字幕诊断（captionVtt → Video.js → 课程接口）', subDiagHead).className = 'muted';
      const copySubDiagBtn = button('kg-copy-sub-diag', '复制诊断', subDiagHead, async () => {
        const text = subDiagPre.textContent;
        if (!text) return;
        if (win.navigator?.clipboard?.writeText) {
          await win.navigator.clipboard.writeText(text);
          copySubDiagBtn.textContent = '已复制';
          if (copySubDiagTimer !== null) win.clearTimeout(copySubDiagTimer);
          copySubDiagTimer = win.setTimeout(() => { copySubDiagTimer = null; copySubDiagBtn.textContent = '复制诊断'; }, 2500);
        }
      }, false); copySubDiagBtn.className = 'kg-mini-btn ghost';
      const subDiagPre = element('pre', '', subDiagWrap); subDiagPre.className = 'kg-diag-pre'; subDiagPre.dataset.kgSubDiagLog = '';

      const cfgBtn = button('kg-open-settings', '设置', headControls, openAiSettingsFromModal, false); cfgBtn.className = 'ghost kg-mini-btn'; cfgBtn.title = 'AI 设置';
      const closeBtn = button('kg-close', '✕', headControls, () => closeKnowledgeModal(), false); closeBtn.className = 'ghost kg-mini-btn'; closeBtn.setAttribute('aria-label', '关闭');

      const headRow2 = element('div', '', head); headRow2.className = 'kg-head-row2';
      const tabs = element('div', '', headRow2); tabs.className = 'kg-tabs';
      const tabButtons = {};
      for (const [id, label] of [['quick', '速览'], ['detail', '细读'], ['quiz', '自测'], ['map', '导图'], ['md', 'Markdown']]) {
        const tb = button(`kg-tab-${id}`, label, tabs, () => switchKgTab(id), false);
        tb.setAttribute('aria-selected', String(id === kgActiveTab));
        tabButtons[id] = tb;
      }

      const row2Right = element('div', '', headRow2); row2Right.className = 'kg-row2-right';
      const mapControls = element('div', '', row2Right); mapControls.className = 'kg-map-controls'; mapControls.hidden = true;
      const mapZoomOutBtn = button('kg-map-zoom-out', '−', mapControls, () => kgMapHandle?.zoomOut?.(), false); mapZoomOutBtn.title = '缩小画布';
      const mapFitTopBtn = button('kg-map-fit', '适应画布', mapControls, () => kgMapHandle?.fit?.(), false); mapFitTopBtn.className = 'soft';
      const mapZoomInBtn = button('kg-map-zoom-in', '+', mapControls, () => kgMapHandle?.zoomIn?.(), false); mapZoomInBtn.title = '放大画布';
      const secPickerWrap = element('div', '', row2Right); secPickerWrap.className = 'kg-sec-picker-wrap'; secPickerWrap.hidden = true;
      const secPicker = element('select', '', secPickerWrap); secPicker.className = 'kg-sec-picker'; secPicker.dataset.kgSectionPicker = ''; secPicker.setAttribute('aria-label', '选择当前查看与问答的课节');
      secPicker.addEventListener('change', async () => {
        if (kgRunning || kgQaBusy || kgQuizBusy) {
          syncSectionPicker();
          return;
        }
        clearQaToasts();
        clearQuizToasts();
        kgFocusSectionId = secPicker.value || null;
        kgActiveChatSessionId = null;
        await runKnowledge({ scope: 'section', sectionId: kgFocusSectionId, useAi: false, preferCacheOnOpen: true });
      });
      const secAiBtn = button('kg-ai-section', 'AI 解读本节', row2Right, () => runKnowledge({ scope: 'section', sectionId: kgFocusSectionId, useAi: true, forceRefresh: false }), false); secAiBtn.className = 'primary';
      const abortBtn = button('kg-abort', '停止', row2Right, () => { kg.abort(); kgQaAbort?.abort?.(); kgQuizAbort?.abort?.(); }, false); abortBtn.className = 'danger'; abortBtn.hidden = true;

      const moreMenu = element('details', '', row2Right); moreMenu.className = 'kg-more-menu'; moreMenu.dataset.kgMoreMenu = '';
      element('summary', '更多 ▾', moreMenu);
      const morePanel = element('div', '', moreMenu); morePanel.className = 'kg-more-panel';
      const closeMore = () => { moreMenu.open = false; };
      const courseAiBtn = button('kg-ai-course', 'AI 解读全课', morePanel, () => { closeMore(); return runKnowledge({ scope: 'course', sectionId: kgFocusSectionId, useAi: true, forceRefresh: false }); }, false);
      const quizAiBtn = button('kg-ai-quiz', '生成自测题', morePanel, () => { closeMore(); return runSectionQuiz({ forceRefresh: false }); }, false);
      const zeroBtn = button('kg-zero-ai', '切换本地摘要', morePanel, () => { closeMore(); return runKnowledge({ scope: kgLastScope, sectionId: kgFocusSectionId, useAi: false, forceRefresh: false }); }, false); zeroBtn.title = '切换为本地字幕规则摘要（不消耗 AI token）';
      const regenBtn = button('kg-regenerate', '重新生成', morePanel, () => { closeMore(); return runKnowledge({ scope: kgLastScope, sectionId: kgFocusSectionId, useAi: true, forceRefresh: true }); }, false); regenBtn.hidden = true;
      element('div', '', morePanel).className = 'kg-more-sep';
      const fitBtn = button('kg-fit', '导图自适应', morePanel, () => { closeMore(); kgMapHandle?.fit?.(); }, false);
      const copyMdBtn = button('kg-copy-md', '复制 Markdown', morePanel, async () => {
        closeMore();
        const fullMd = kgLastResult?.tree ? buildKnowledgeMarkdown(kgLastResult.tree, { includeExtras: true }) : kgLastResult?.markdown;
        if (!fullMd) return;
        if (win.navigator?.clipboard?.writeText) {
          await win.navigator.clipboard.writeText(fullMd);
          showToast({ message: '已复制 Markdown 讲义', duration: 2400, scope: 'modal' });
        } else {
          showToast({ message: '请切至 Markdown 标签手动复制', duration: 3000, scope: 'modal' });
        }
      }, false);
      const dlMdBtn = button('kg-download-md', '导出 .md 文件', morePanel, () => {
        closeMore();
        const fullMd = kgLastResult?.tree ? buildKnowledgeMarkdown(kgLastResult.tree, { includeExtras: true }) : kgLastResult?.markdown;
        if (!fullMd || typeof win.Blob !== 'function' || typeof win.URL?.createObjectURL !== 'function') return;
        const blob = new win.Blob([fullMd], { type: 'text/markdown;charset=utf-8' });
        const url = win.URL.createObjectURL(blob);
        const a = document.createElement('a');
        const safeName = String(kgLastResult.tree?.courseTitle || '课程导览').replace(/[\\/:*?"<>|\x00-\x1f]+/gu, '_').slice(0, 60);
        a.href = url; a.download = `${safeName}-知识点导览.md`; a.click();
        win.URL.revokeObjectURL(url);
        showToast({ message: `已导出 ${safeName}-知识点导览.md`, duration: 2600, scope: 'modal' });
      }, false);

      dialog.addEventListener('click', ev => {
        if (moreMenu.open && !moreMenu.contains(ev.target)) moreMenu.open = false;
        if (metaFold.open && !metaFold.contains(ev.target)) metaFold.open = false;
      });

      const progressTrack = element('div', '', dialog); progressTrack.className = 'kg-progress-track'; progressTrack.dataset.kgProgress = ''; progressTrack.hidden = true;
      const progressFill = element('div', '', progressTrack); progressFill.className = 'kg-progress-fill';

      const banner = element('div', '', dialog); banner.className = 'kg-banner'; banner.dataset.kgBanner = ''; banner.hidden = true;

      // Two-Column Editorial Workspace: Left Main Reading Paper + Right Marginia & Q&A
      const workspace = element('div', '', dialog); workspace.className = 'kg-workspace'; workspace.dataset.tab = kgActiveTab;
      const kgBody = element('div', '', workspace); kgBody.className = 'kg-body';
      const quickPane = element('div', '', kgBody); quickPane.className = 'kg-scroll'; quickPane.dataset.kgPane = 'quick';
      const detailPane = element('div', '', kgBody); detailPane.className = 'kg-scroll'; detailPane.dataset.kgPane = 'detail'; detailPane.hidden = true;
      const quizPane = element('div', '', kgBody); quizPane.className = 'kg-scroll'; quizPane.dataset.kgPane = 'quiz'; quizPane.hidden = true;
      const mapPane = element('div', '', kgBody); mapPane.className = 'kg-pane'; mapPane.dataset.kgPane = 'map'; mapPane.hidden = true;
      const svgWrap = element('div', '', mapPane); svgWrap.className = 'kg-svg-wrap';
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.dataset.kgSvg = ''; svgWrap.append(svg);
      const engineFoot = element('div', '滚轮缩放，拖拽画布，点击节点折叠或点击时间跳播', mapPane); engineFoot.className = 'kg-engine-foot'; engineFoot.dataset.kgEngine = '';
      const mdPane = element('div', '', kgBody); mdPane.className = 'kg-md-pane'; mdPane.dataset.kgPane = 'md'; mdPane.hidden = true;
      const mdPre = element('pre', '', mdPane); mdPre.dataset.kgMd = '';

      const marginCol = element('aside', '', workspace); marginCol.className = 'kg-margin-col'; marginCol.dataset.kgMargin = '';
      const marginEvidence = element('div', '', marginCol); marginEvidence.className = 'kg-margin-evidence';
      const marginHead = element('div', '', marginEvidence); marginHead.className = 'kg-margin-label-row';
      element('strong', '原字幕边注', marginHead);
      element('span', '点击左侧角标对照原话', marginHead);
      const evidenceEmpty = element('div', '点击左侧任意要点或时间角标，在此对照原字幕前后文并一键跳播开声。', marginEvidence); evidenceEmpty.className = 'kg-margin-empty';
      const evidenceSlot = element('div', '', marginEvidence); evidenceSlot.dataset.kgMarginEvidence = '';

      // Section-level AI Q&A integrated into lower half of right margin
      const qaDock = element('div', '', marginCol); qaDock.className = 'kg-qa-dock'; qaDock.dataset.kgQaDock = '';
      const qaBar = element('div', '', qaDock); qaBar.className = 'kg-qa-bar';
      const qaTitle = element('strong', '课节问答', qaBar); qaTitle.dataset.kgQaTitle = '';
      const qaBarSub = element('div', '', qaBar); qaBarSub.className = 'kg-qa-bar-sub';
      const qaSessionSelect = element('select', '', qaBarSub); qaSessionSelect.className = 'kg-qa-session-select'; qaSessionSelect.dataset.kgQaSession = ''; qaSessionSelect.setAttribute('aria-label', '选择问答会话'); qaSessionSelect.hidden = true;
      qaSessionSelect.addEventListener('change', () => {
        if (kgQaBusy) {
          qaSessionSelect.value = kgActiveChatSessionId || '';
          return;
        }
        clearQaToasts();
        const sec = resolveFocusedSection();
        kgActiveChatSessionId = qaSessionSelect.value || null;
        switchSectionChatSession(win, getCurrentCourseId(), sec?.sectionId || 'current', kgActiveChatSessionId);
        renderQaDock();
      });
      const qaBarActions = element('div', '', qaBarSub); qaBarActions.className = 'diag-actions';
      const qaNewSessionBtn = button('kg-qa-new-session', '+ 新会话', qaBarActions, () => {
        if (kgQaBusy) return;
        clearQaToasts();
        const sec = resolveFocusedSection();
        const created = createSectionChatSession(win, getCurrentCourseId(), sec?.sectionId || 'current', { kind: 'general' });
        kgActiveChatSessionId = created.sessionId;
        kgQaExpanded = true;
        renderQaDock();
      }, false); qaNewSessionBtn.className = 'ghost';
      const qaToggleBtn = button('kg-qa-toggle', '收起 ▾', qaBarActions, () => { kgQaExpanded = !kgQaExpanded; renderQaDock(); }, false); qaToggleBtn.className = 'ghost';
      const qaClearBtn = button('kg-qa-clear', '清空', qaBarActions, () => {
        if (kgQaBusy) return;
        clearQaToasts();
        const sec = resolveFocusedSection();
        const cid = getCurrentCourseId();
        const sid = sec?.sectionId || 'current';
        const reqModalSid = kgModalSessionId;
        const prevSessionId = kgActiveChatSessionId;
        const prevMessages = [...(loadSectionChat(win, cid, sid, prevSessionId).messages || [])];
        clearSectionChat(win, cid, sid, prevSessionId);
        renderQaDock();
        if (prevMessages.length) {
          dismissUndoQaToast = showToast({
            message: `已清空 ${prevMessages.length} 条问答记录`,
            duration: 6000,
            scope: 'modal',
            action: {
              label: '撤销',
              actionName: 'wd-undo-clear-qa',
              onClick: () => {
                dismissUndoQaToast = null;
                if (reqModalSid !== kgModalSessionId || !kgModal || kgQaBusy) return;
                const currentMsgs = loadSectionChat(win, cid, sid, prevSessionId).messages || [];
                if (currentMsgs.length > 0) return;
                saveSectionChat(win, cid, sid, prevMessages, prevSessionId);
                if (getCurrentCourseId() === cid && String(resolveFocusedSection()?.sectionId || 'current') === String(sid)) {
                  kgActiveChatSessionId = prevSessionId;
                  renderQaDock();
                }
              },
            },
          });
        }
      }, false); qaClearBtn.className = 'ghost'; qaClearBtn.hidden = true;
      const qaNoSub = element('div', '', qaDock); qaNoSub.className = 'kg-qa-nosub'; qaNoSub.dataset.kgQaNosub = ''; qaNoSub.hidden = true;
      const qaNoAi = element('div', '', qaDock); qaNoAi.className = 'kg-qa-noai'; qaNoAi.dataset.kgQaNoai = ''; qaNoAi.hidden = true;
      element('span', '需先配置 AI 才可提问', qaNoAi);
      const qaGoCfg = button('kg-qa-go-settings', '去设置', qaNoAi, openAiSettingsFromModal, false); qaGoCfg.className = 'kg-mini-btn ghost';
      const qaThread = element('div', '', qaDock); qaThread.className = 'kg-qa-thread'; qaThread.dataset.kgQaThread = ''; qaThread.hidden = true;
      const qaInputRow = element('div', '', qaDock); qaInputRow.className = 'kg-qa-input-row';
      const qaInput = element('input', '', qaInputRow); qaInput.type = 'text'; qaInput.name = 'kg-qa-input'; qaInput.dataset.kgQaInput = ''; qaInput.setAttribute('aria-label', '向 AI 提问');
      qaInput.addEventListener('keydown', ev => { if (isImeComposing(ev)) return; if (ev.key === 'Enter') { ev.preventDefault(); void handleQaSend(); } });
      const qaSendBtn = button('kg-qa-send', '发送', qaInputRow, () => handleQaSend(), false); qaSendBtn.className = 'soft';

      kgEscHandler = ev => {
        if (isImeComposing(ev) || ev.key !== 'Escape' || !kgModal) return;
        if (moreMenu.open) { moreMenu.open = false; ev.preventDefault(); return; }
        if (metaFold.open) { metaFold.open = false; ev.preventDefault(); return; }
        const activeEl = root.activeElement;
        if (activeEl && (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA' || activeEl.tagName === 'SELECT')) {
          activeEl.blur();
          ev.preventDefault();
          return;
        }
        if (!kgRunning && !kgQaBusy && !kgQuizBusy) {
          ev.preventDefault();
          closeKnowledgeModal();
        }
      };
      win.addEventListener('keydown', kgEscHandler);

      kgModal = { backdrop, dialog, workspace, kgTitle, kgBadge, kgScopeBadge, kgCacheBadge, zeroBtn, secAiBtn, courseAiBtn, quizAiBtn, regenBtn, abortBtn, mapControls, secPickerWrap, secPicker, metaFold, metaSummary, estimateBar, progressTrack, progressFill, banner, subDiagWrap, subDiagPre, tabButtons, fitBtn, quickPane, detailPane, quizPane, mapPane, svg, engineFoot, mdPane, mdPre, marginEvidence, evidenceEmpty, evidenceSlot, qaDock, qaTitle, qaSessionSelect, qaNewSessionBtn, qaToggleBtn, qaClearBtn, qaNoSub, qaNoAi, qaThread, qaInput, qaSendBtn };
    } else {
      kgModalSessionId += 1;
      kg.abort();
      try { kgQaAbort?.abort?.(); } catch { /* ignore */ }
      try { kgQuizAbort?.abort?.(); } catch { /* ignore */ }
      stopKgProgress();
      clearQaToasts();
      clearQuizToasts();
      dismissToastsByScope('modal');
      destroyKgMap();
      kgRunning = false;
      kgQaBusy = false;
      kgQuizBusy = false;
      kgPendingQuestion = null;
      syncKgAbortControls();
    }
    kgViewingCourseId = courseId ? String(courseId) : (getLiveCourseId() || null);
    kgFocusSectionId = targetSectionId || null;
    kgActiveChatSessionId = null;
    kgActiveTab = initialTab || 'quick';
    const openScope = scope || (targetSectionId ? 'section' : 'course');
    await runKnowledge({ courseId: kgViewingCourseId, scope: openScope, sectionId: targetSectionId, useAi: false, preferCacheOnOpen: true });
  };
  const setKgBanner = (text, tone = 'warn') => {
    if (!kgModal) return;
    kgModal.banner.textContent = text || '';
    kgModal.banner.dataset.tone = tone;
    kgModal.banner.hidden = !text;
  };
  const switchKgTab = id => {
    kgActiveTab = id;
    if (!kgModal) return;
    kgModal.workspace.dataset.tab = id;
    for (const [k, btn] of Object.entries(kgModal.tabButtons)) btn.setAttribute('aria-selected', String(k === id));
    kgModal.quickPane.hidden = id !== 'quick';
    kgModal.detailPane.hidden = id !== 'detail';
    kgModal.quizPane.hidden = id !== 'quiz';
    kgModal.mapPane.hidden = id !== 'map';
    kgModal.mdPane.hidden = id !== 'md';
    kgModal.fitBtn.hidden = id !== 'map';
    kgModal.mapControls.hidden = id !== 'map';
    kgModal.secAiBtn.hidden = id === 'map';
    kgModal.secPickerWrap.hidden = id === 'map' || getAllCourseSections().length === 0;
    if (id === 'quiz') renderQuizPane();
    if (id === 'map') void ensureKgMapRendered();
  };
  const handleKgSeek = targetSeek => {
    const res = kg.seek({ ...(targetSeek || {}), expectedCourseId: kgViewingCourseId || getCurrentCourseId() });
    setKgBanner(res.message, res.ok && !res.degraded ? 'info' : 'warn');
  };
  const setKgBusy = active => {
    kgRunning = active;
    if (!kgModal) return;
    kgModal.zeroBtn.disabled = active;
    kgModal.secAiBtn.disabled = active;
    kgModal.courseAiBtn.disabled = active;
    kgModal.quizAiBtn.disabled = active;
    kgModal.regenBtn.disabled = active;
    syncKgAbortControls();
    if (!active) {
      stopKgProgress();
      syncSubtitleControls();
    }
  };
  const formatCacheClock = ts => {
    if (!ts) return '';
    try {
      const d = new Date(ts);
      return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    } catch { return ''; }
  };
  const runKnowledge = async ({ courseId = kgViewingCourseId, scope, sectionId = null, useAi, forceRefresh = false, preferCacheOnOpen = false }) => {
    if (!kgModal || kgRunning) return;
    const reqModalSid = kgModalSessionId;
    const reqSeq = ++kgAnalyzeSeq;
    if (courseId) kgViewingCourseId = String(courseId);
    setKgBusy(true);
    const startBanner = useAi ? (forceRefresh ? '正在重新请求 AI 生成结构化学习卡片…' : '正在读取课程字幕并生成 AI 学习卡片…') : '正在读取课程字幕并加载速览…';
    setKgBanner(startBanner, 'info');
    startKgProgress(startBanner);
    if (!kgModal.quickPane.children.length) {
      renderSkeletonCards(kgModal.quickPane, 2);
    }
    try {
      const result = await kg.analyze({
        courseId: kgViewingCourseId,
        scope,
        sectionId,
        useAi,
        forceRefresh,
        preferCacheOnOpen,
        onProgress: p => {
          if (reqModalSid !== kgModalSessionId || reqSeq !== kgAnalyzeSeq || !kgModal) return;
          const streamSuffix = p.thinking
            ? '（思考中）'
            : (p.receivedChars > 0 ? `（已接收 ${p.receivedChars} 字）` : '');
          if (p.stage === 'section') {
            let msg = '';
            let ratio = null;
            if (p.total > 1) {
              const activeHint = p.activeCount > 1
                ? `（${p.activeCount} 节并行）`
                : (p.title ? ` ${p.title}` : '');
              msg = `AI 并行解读 ${p.done}/${p.total}${activeHint}${streamSuffix}`.trim();
              ratio = Math.min(0.88, (p.done + Math.min(0.85, (p.activeCount || 1) * 0.35)) / p.total);
            } else {
              msg = `AI 解读本节：${p.title || '当前课节'}${streamSuffix}`.trim();
              ratio = p.receivedChars > 0 ? Math.min(0.85, 0.2 + p.receivedChars / 1800) : null;
            }
            updateKgProgress(ratio, msg);
            setKgBanner(formatProgressBanner(msg), 'info');
          } else if (p.stage === 'section-aggregate') {
            const msg = `${p.title || '正在收敛长课节要点…'}${streamSuffix}`;
            updateKgProgress(p.total > 1 ? Math.min(0.88, (p.done + 0.5) / p.total) : 0.84, msg);
            setKgBanner(formatProgressBanner(msg), 'info');
          } else if (p.stage === 'aggregate') {
            const msg = `${p.title || '正在聚合整门课知识地图与总览…'}${streamSuffix}`;
            updateKgProgress(0.92, msg);
            setKgBanner(formatProgressBanner(msg), 'info');
          }
        },
      });
      if (reqModalSid !== kgModalSessionId || reqSeq !== kgAnalyzeSeq || !kgModal) return;
      kgLastResult = result;
      if (result.courseData?.courseId) kgViewingCourseId = String(result.courseData.courseId);
      kgLastScope = result.tree?.scope || scope;
      kgLastUsedAi = Boolean(result.usedAi);
      if (sectionId) kgFocusSectionId = String(sectionId);
      else if (!kgFocusSectionId && result.tree?.activeSectionId) kgFocusSectionId = String(result.tree.activeSectionId);

      kgModal.kgTitle.textContent = result.tree?.courseTitle || '课程知识点导览';
      const isViewNoSubtitle = Boolean(result.noSubtitle || result.tree?.noSubtitle);
      if (isViewNoSubtitle) {
        kgModal.kgBadge.textContent = '本课无字幕';
        kgModal.kgBadge.dataset.tone = 'nosub';
      } else if (result.usedAi && !result.fallback) {
        kgModal.kgBadge.textContent = 'AI 生成';
        kgModal.kgBadge.dataset.tone = 'ai';
      } else if (result.fallback) {
        kgModal.kgBadge.textContent = result.usedAi ? 'AI 生成 · 局部降级本地摘要' : '本地摘要 · AI 失败已回退';
        kgModal.kgBadge.dataset.tone = 'fallback';
      } else {
        kgModal.kgBadge.textContent = '本地摘要（未使用 AI）';
        kgModal.kgBadge.dataset.tone = 'local';
      }
      const scopeText = result.tree?.scopeLabel || '';
      kgModal.kgScopeBadge.textContent = result.isArchivedView ? '历史归档' : scopeText;
      kgModal.kgScopeBadge.hidden = !result.isArchivedView && (!scopeText || kgLastScope === 'course');
      const cacheClock = result.fromCache ? formatCacheClock(result.cachedAt) : '';
      kgModal.kgCacheBadge.hidden = !result.fromCache;
      kgModal.kgCacheBadge.textContent = result.fromCache ? `本地缓存${cacheClock ? ` · ${cacheClock}` : ''}` : '';
      kgModal.regenBtn.hidden = !(result.fromCache || result.usedAi);

      kgModal.estimateBar.replaceChildren();
      if (result.estimates?.section) element('div', `当前课节预估：${result.estimates.section.summaryText}`, kgModal.estimateBar);
      if (result.estimates?.course) element('div', `整门课程预估：${result.estimates.course.summaryText}`, kgModal.estimateBar);
      const notices = [];
      if (isViewNoSubtitle) {
        notices.push('本课无字幕 · 已禁用 AI 分析、问答与出题');
      }
      if (result.tree?.skippedSummary && !notices.includes(result.tree.skippedSummary)) notices.push(result.tree.skippedSummary);
      if (result.tree?.warnings?.length) {
        for (const w of result.tree.warnings.slice(0, 2)) {
          if (!notices.includes(w)) notices.push(w);
        }
      }
      setKgBanner(notices.join('\n'), isViewNoSubtitle ? 'warn' : 'info');

      // Sync confirmed subtitle availability back to section-list "AI 导览" gate
      const statusMap = {};
      for (const sec of (result.courseData?.sections || [])) {
        if (sec.sectionId && (sec.subtitleChecked || sec.hasSubtitle === false)) {
          statusMap[sec.sectionId] = { hasSubtitle: Boolean(sec.hasSubtitle), status: sec.subtitleStatus, reason: sec.subtitleReason };
        }
      }
      sectionGuideEntries.setSubtitleStatuses(statusMap, result.courseData?.courseId || null);

      syncSectionPicker();
      syncSubtitleDiagnosticsView();
      kgModal.mdPre.textContent = result.tree ? buildKnowledgeMarkdown(result.tree, { includeExtras: true }) : (result.markdown || '');
      const renderMeta = {
        usedAi: Boolean(result.usedAi),
        fallback: Boolean(result.fallback),
        noSubtitle: isViewNoSubtitle,
        failedSections: result.failedSections || result.tree?.failedSections || [],
      };
      resetMarginEvidence();
      renderKnowledgeQuick(kgModal.quickPane, result.tree, handleKgSeek, switchKgTab, renderMeta);
      renderKnowledgeDetail(kgModal.detailPane, result.tree, handleKgSeek, renderMeta);
      renderQuizPane();
      renderQaDock();
      switchKgTab(kgActiveTab);
      // Auto-preview first verified citation in right margin for immediate editorial reading flow (never seeks)
      const firstVerifiedBtn = kgModal.quickPane.querySelector('.kg-kp-item [data-cite-status="verified"]');
      if (firstVerifiedBtn) {
        const hostLi = firstVerifiedBtn.closest('.kg-kp-item');
        const firstKp = (result.tree?.courseKeyPoints || []).find(kp => kp?.citation?.verified)
          || (result.tree?.sections || []).flatMap(s => s.keyPoints || []).find(kp => kp && (kp.citation?.verified || kp.segId || Number.isFinite(kp.seconds)));
        const previewSecId = firstKp?.sectionId || result.tree?.activeSectionId || result.tree?.sections?.[0]?.sectionId || 'current';
        const previewCite = firstKp ? resolveCitationForItem(firstKp, previewSecId) : null;
        if (hostLi && previewCite?.verified) {
          toggleInlineEvidence({
            hostEl: hostLi,
            triggerBtn: firstVerifiedBtn,
            citation: previewCite,
            sectionId: previewCite.sectionId || previewSecId,
            segIdx: getSectionSegmentIndex(previewCite.sectionId || previewSecId),
            onSeek: handleKgSeek,
            autoPreview: true,
          });
        }
      }
      setKgBusy(false);
      void ensureKgMapRendered();
    } catch (err) {
      if (reqModalSid !== kgModalSessionId || reqSeq !== kgAnalyzeSeq || !kgModal) return;
      if (kgModal.quickPane.querySelector('[data-kg-skeleton]')) {
        kgModal.quickPane.replaceChildren();
        element('p', '导览加载失败，请重试或查看上方提示。', kgModal.quickPane).className = 'muted';
      }
      setKgBanner(`导览生成异常：${err?.message || err}`, 'warn');
    } finally {
      if (reqModalSid === kgModalSessionId && reqSeq === kgAnalyzeSeq) {
        setKgBusy(false);
      }
    }
  };
  const taskNodes = new Map(); let candidateSignature = ''; let draftSubjectId = null;
  const setOpen = open => {
    body.hidden = !open;
    panelNav.hidden = !open || adding;
    shell.dataset.collapsed = String(!open);
    toggle.textContent = open ? '收起' : '展开';
    toggle.setAttribute('aria-expanded', String(open));
    render(controller.getState());
  };
  const eligible = task => task.courses.filter(course => course.selected && (task.scope === 'all' || course.required));
  const isDone = (task, id) => Boolean(task?.done.includes(id) && !task.recheck?.includes(id));
  const counts = task => { const selected = eligible(task); return { selected: selected.length, done: selected.filter(course => isDone(task, course.id)).length, skipped: selected.filter(course => task.skipped.includes(course.id)).length }; };
  const completeTask = isTaskComplete;
  const currentTask = (task, state = latest) => {
    if (!task?.subject || task.id !== state.activeTaskId || completeTask(task) || ['complete', 'preparing'].includes(state.status)) return false;
    const selected = eligible(task);
    return Boolean(selected.length && (state.currentCourseId ? selected.some(course => course.id === state.currentCourseId && (state.status === 'running' || !isDone(task, course.id)) && !task.skipped.includes(course.id)) : state.status === 'running'));
  };
  const sortableTasks = () => latest.tasks.filter(task => !completeTask(task));
  const phaseLabels = { paused: '已暂停', preparing: '正在准备', running: '学习中', complete: '已完成', confirming: '等待平台确认' };
  const phaseLabel = state => phaseLabels[state.phase || state.status] || '等待确认';
  const playbackFor = (item, courseId) => {
    const value = latest.currentPlayback;
    return currentTask(item) && latest.status === 'running' && value?.taskId === item.id && value.courseId === courseId ? value : null;
  };
  const executionLabel = (item, courseId = latest.currentCourseId) => {
    if (latest.status !== 'running') return latest.status === 'paused' ? '当前' : phaseLabel(latest);
    if (isDone(item, courseId)) return '正在切换课程';
    const playback = playbackFor(item, courseId);
    if (playback) return playback.ended ? '等待平台确认完成' : playback.paused ? '正在准备播放' : '正在播放';
    return latest.currentSectionTitle ? '学习中' : '正在进入课程';
  };
  const clock = value => { const seconds = Math.floor(value); const minutes = Math.floor(seconds / 60); return minutes >= 60 ? `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}` : `${String(minutes).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`; };
  const playbackText = value => Number.isFinite(value?.currentTime) && Number.isFinite(value?.duration) && value.currentTime >= 0 && value.duration > 0 ? `${clock(Math.min(value.currentTime, value.duration))} / ${clock(value.duration)}` : '';
  const quietMessages = new Set([
    '已暂停', '已完成', '执行中', '学习中',
    '已暂停，确认课程后点击开始。', '已暂停，确认配置和课程后点击开始。', '已暂停，继续学习需手动点击开始。',
    '正在按平台课节状态连续学习。', '等待平台确认当前课节完成。',
    '所选课程已全部完成。',
    '已读取待添加清单，请核对课程勾选后添加。',
    '请点击确认要学习的专题。', '请点击确认要学习的专区。',
    '有待学课程，请手动点击开始继续。',
  ]);
  const hasRunHistory = state => Boolean(state.currentCourseId) || state.tasks.some(item => item.current || item.done.length || item.skipped.length);
  const startQueue = async () => {
    if (starting) return;
    starting = true; render(controller.getState());
    const continuing = hasRunHistory(controller.getState());
    try {
      if (continuing) await controller.start(null, 'panel-continue');
      else await controller.start();
    }
    finally { starting = false; render(controller.getState()); }
  };
  const canSort = () => !reordering && !starting && !latest.unavailable && latest.status !== 'preparing';
  const moveDisplayedTask = async (id, index) => {
    if (!canSort()) return;
    reordering = true; render(controller.getState());
    try { if (!await controller.moveTask(id, index)) showUiError('顺序未保存，请查看当前提示后重试。'); }
    finally { reordering = false; render(controller.getState()); }
  };
  const movePriority = (id, offset) => {
    const ordered = sortableTasks(); const index = ordered.findIndex(task => task.id === id); const neighbor = ordered[index + offset];
    if (index < 0 || !neighbor) return;
    return moveDisplayedTask(id, latest.tasks.findIndex(task => task.id === neighbor.id));
  };
  const clearDrag = () => {
    draggedTaskId = null;
    for (const node of taskList.children) { delete node.dataset.drop; delete node.dataset.dragging; }
  };
  function createCourseList(parent, taskId = null) {
    const scopeId = taskId || 'draft';
    const toolbar = element('div', '', parent); toolbar.className = 'course-toolbar';
    const mode = element('select', '', toolbar); mode.name = `course-mode-${scopeId}`; mode.setAttribute('aria-label', '学习范围'); mode.title = '切换范围将重设当前勾选'; editors.add(mode);
    for (const [value, text] of [['all-pending', '全部待学'], ['specific', '仅学指定课程']]) { const option = element('option', text, mode); option.value = value; }
    mode.addEventListener('change', async () => {
      if (mode.disabled) return; busy.add(mode); mode.disabled = true;
      try { await controller.setTaskMode(taskId, mode.value); } catch { showUiError('学习范围未保存，请重试。'); }
      finally { busy.delete(mode); render(controller.getState()); }
    });
    const filter = element('input', '', toolbar); filter.type = 'search'; filter.className = 'filter-input'; filter.name = `course-filter-${scopeId}`; filter.setAttribute('aria-label', '筛选课程名称'); filter.placeholder = '筛选课程名称';
    filter.addEventListener('input', () => render(controller.getState()));
    const batchRow = element('div', '', parent); batchRow.className = 'course-batch-row';
    const selection = element('p', '', batchRow); selection.className = 'muted';
    const controls = element('div', '', batchRow); controls.className = 'buttons';
    const selectionNotice = element('small', '', parent); selectionNotice.className = 'muted'; selectionNotice.dataset.selectionNotice = ''; selectionNotice.setAttribute('role', 'status'); selectionNotice.hidden = true;
    const runBatchSelect = async modeName => {
      const before = controller.getState();
      const subjectId = taskId === null ? before.draft?.subject?.id : null;
      const changed = await controller.selectCourses(taskId, modeName);
      const state = controller.getState();
      const target = taskId === null ? state.draft : state.tasks.find(entry => entry.id === taskId);
      if (!changed || !target || (taskId === null && target.subject?.id !== subjectId)) return;
      const selectedNow = (target.courses || []).filter(course => course.selected && (target.scope !== 'required' || course.required) && (modeName !== 'completed' || course.status === 'completed' || target.done?.includes(course.id))).length;
      if (modeName !== 'none' && selectedNow === 0) {
        selectionNotice.textContent = state.message || '当前没有符合条件的可选课程。';
        selectionNotice.hidden = false;
      } else {
        selectionNotice.textContent = '';
        selectionNotice.hidden = true;
      }
    };
    for (const [modeName, caption] of [['unfinished', '全选待学'], ['required', '仅选必修'], ['none', '清空']]) {
      const btn = button(`select-${modeName}-${scopeId}`, caption, controls, () => runBatchSelect(modeName));
      if (modeName === 'none') btn.className = 'ghost';
    }
    const pending = element('div', '', parent); const completed = element('details', '', parent); completed.dataset.completed = '';
    const summary = element('summary', '已完成课程', completed);
    const completedActions = element('div', '', completed); completedActions.className = 'buttons completed-actions';
    button(`select-completed-${scopeId}`, '全选已完成', completedActions, () => runBatchSelect('completed'));
    if (taskId !== null) button(`recheck-${taskId}`, '复查已选', completedActions, () => controller.recheckCompleted(taskId));
    const completeList = element('div', '', completed);
    const noMatches = element('p', '没有匹配的课程。', parent); noMatches.dataset.noMatches = ''; noMatches.className = 'muted';
    return { pending, completed, summary, completeList, nodes: new Map(), mode, filter, selection, selectionNotice, noMatches };
  }
  function updateCourses(view, courses, item = null) {
    const ids = new Set(courses.map(course => course.id));
    for (const [id, row] of view.nodes) if (!ids.has(id)) { editors.delete(row.input); if (row.retry) editors.delete(row.retry); row.label.remove(); view.nodes.delete(id); }
    let completedCount = 0, visibleCount = 0, matchedCompleted = 0, selectedCount = 0, hiddenSelectedCount = 0;
    const query = view.filter.value.trim().toLocaleLowerCase();
    view.mode.value = (item || latest.draft)?.selectionMode || 'all-pending';
    for (const course of courses) {
      let row = view.nodes.get(course.id);
      if (!row) {
        const label = element('label', '', view.pending); label.className = 'course';
        const input = element('input', '', label); input.type = 'checkbox'; input.dataset.course = course.id; editors.add(input);
        const text = element('span', '', label); const caption = element('span', '', text); caption.className = 'course-caption'; const meta = element('small', '', text);
        const section = element('small', '', text); section.className = 'one-line';
        const time = element('small', '', text); time.className = 'playback-time'; const playback = element('progress', '', text); playback.setAttribute('aria-label', '当前课节播放进度');
        input.addEventListener('change', async () => {
          if (input.disabled) return;
          busy.add(input); input.disabled = true;
          try { if (item) await controller.setSelection(item.id, course.id, input.checked); else controller.draftSetSelection(course.id, input.checked); }
          catch { showUiError('勾选未能保存，请重试。'); }
          finally { busy.delete(input); render(controller.getState()); }
        });
        const rightBox = element('span', '', label); rightBox.className = 'course-actions-right';
        const retry = item ? button(`retry-${item.id}-${course.id}`, '重试', rightBox, () => controller.retry(item.id, course.id, 'panel-retry')) : null;
        const guideBadge = item ? createCourseGuideBadge(rightBox) : null;
        row = { label, input, caption, meta, section, retry, guideBadge, time, playback }; view.nodes.set(course.id, row);
      }
      const recheck = item?.recheck?.includes(course.id);
      const current = item && currentTask(item) && latest.currentCourseId === course.id && !isDone(item, course.id);
      const done = !current && !recheck && (isDone(item, course.id) || course.status === 'completed'); const skipped = item?.skipped.includes(course.id);
      const status = skipped ? '已跳过' : current ? (latest.status === 'paused' ? '当前课程' : executionLabel(item, course.id)) : recheck ? '待复查课节' : isDone(item, course.id) ? '已完成' : ({ completed: '已完成', learning: '学习中', 'not-started': '未开始', unknown: '待确认' }[course.status] || '待确认');
      row.label.dataset.state = current ? 'active' : skipped ? 'attention' : done ? 'completed' : 'pending';
      const playback = current ? playbackFor(item, course.id) : null; const timeText = playbackText(playback);
      row.time.textContent = timeText; row.time.hidden = !timeText; row.playback.hidden = !timeText;
      row.playback.max = timeText ? playback.duration : 1; row.playback.value = timeText ? Math.min(playback.currentTime, playback.duration) : 0;
      row.caption.textContent = course.title; row.caption.title = course.title;
      const reqTag = course.required ? '必修' : '选修';
      row.meta.textContent = `${status} · ${reqTag}`; row.input.checked = course.selected;
      row.section.textContent = current && latest.currentSectionTitle ? `课节 · ${latest.currentSectionTitle}` : ''; row.section.title = latest.currentSectionTitle || ''; row.section.hidden = !row.section.textContent;
      row.input.disabled = latest.unavailable || ['running', 'preparing'].includes(latest.status) || Boolean(item?.scope === 'required' && !course.required);
      row.input.dataset.legacyDisabled = String(Boolean(item?.scope === 'required' && !course.required));
      if (row.retry) row.retry.hidden = !skipped;
      if (row.guideBadge) {
        const liveCid = getLiveCourseId();
        updateCourseGuideBadge(row.guideBadge, course.id, { isLive: Boolean((liveCid && String(liveCid) === String(course.id)) || current) });
      }
      const container = done && !skipped ? view.completeList : view.pending;
      if (row.label.parentNode !== container) container.append(row.label);
      if (done && !skipped) completedCount += 1;
      row.label.hidden = Boolean(query && !course.title.toLocaleLowerCase().includes(query));
      const isSelected = Boolean(course.selected && (item?.scope !== 'required' || course.required));
      if (isSelected) { selectedCount += 1; if (row.label.hidden) hiddenSelectedCount += 1; }
      if (!row.label.hidden) { visibleCount += 1; if (container === view.completeList) matchedCompleted += 1; }
    }
    view.selection.textContent = query && hiddenSelectedCount
      ? `已选 ${selectedCount}/${courses.length} 门（含 ${hiddenSelectedCount} 门未显示）`
      : `已选 ${selectedCount}/${courses.length} 门`;
    if (selectedCount > 0 && view.selectionNotice) { view.selectionNotice.textContent = ''; view.selectionNotice.hidden = true; }
    view.completed.hidden = completedCount === 0; view.summary.textContent = `已完成课程（${completedCount}）`;
    if (query && matchedCompleted) view.completed.open = true;
    view.noMatches.hidden = visibleCount > 0;
  }
  function updateTasks(state) {
    const ids = new Set(state.tasks.map(task => task.id));
    for (const [id, view] of taskNodes) if (!ids.has(id)) { for (const control of view.article.querySelectorAll('button,input,select')) editors.delete(control); view.article.remove(); taskNodes.delete(id); }
    for (const item of state.tasks) {
      let view = taskNodes.get(item.id);
      if (!view) {
        const article = element('article', '', taskList); article.dataset.taskId = item.id;
        const heading = element('div', '', article); heading.className = 'task-head'; const title = element('h3', '', heading);
        const sorting = element('div', '', heading); sorting.className = 'sort-actions';
        const handle = element('button', '↕', sorting); handle.type = 'button'; handle.className = 'sort-handle'; handle.dataset.dragTask = item.id; handle.title = '拖动调整专区顺序';
        const up = button(`move-up-${item.id}`, '↑', sorting, () => movePriority(item.id, -1), false);
        const down = button(`move-down-${item.id}`, '↓', sorting, () => movePriority(item.id, 1), false);
        handle.addEventListener('dragstart', event => {
          if (!canSort() || handle.disabled || completeTask(latest.tasks.find(task => task.id === item.id))) { event.preventDefault(); return; }
          clearDrag(); draggedTaskId = item.id; article.dataset.dragging = '';
          if (event.dataTransfer) { event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('text/plain', item.id); }
        });
        handle.addEventListener('dragend', clearDrag);
        const after = event => { const box = article.getBoundingClientRect(); return event.clientY >= box.top + box.height / 2; };
        article.addEventListener('dragover', event => {
          if (!draggedTaskId || !canSort() || completeTask(latest.tasks.find(task => task.id === item.id))) return;
          event.preventDefault(); for (const node of taskList.children) delete node.dataset.drop;
          if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
          if (draggedTaskId !== item.id) article.dataset.drop = after(event) ? 'after' : 'before';
        });
        article.addEventListener('dragleave', event => { if (!article.contains(event.relatedTarget)) delete article.dataset.drop; });
        article.addEventListener('drop', async event => {
          if (!draggedTaskId || !canSort() || completeTask(latest.tasks.find(task => task.id === item.id))) { clearDrag(); return; }
          event.preventDefault(); const id = draggedTaskId;
          const from = latest.tasks.findIndex(task => task.id === id), targetIdx = latest.tasks.findIndex(task => task.id === item.id);
          const insertion = targetIdx + Number(after(event)); clearDrag();
          if (from < 0 || targetIdx < 0 || id === item.id || completeTask(latest.tasks[from])) return;
          try { await moveDisplayedTask(id, insertion - Number(from < insertion)); }
          catch { showUiError('顺序未保存，请查看当前提示后重试。'); }
        });
        const metaRow = element('div', '', article); metaRow.className = 'task-meta';
        const summary = element('p', '', metaRow); summary.dataset.taskSummary = item.id;
        const detailButton = button(`detail-${item.id}`, '选课 ▾', metaRow, () => { detail.hidden = !detail.hidden; detailButton.textContent = detail.hidden ? '选课 ▾' : '收起 ▴'; detailButton.setAttribute('aria-expanded', String(!detail.hidden)); }, false); detailButton.className = 'ghost detail-toggle'; detailButton.setAttribute('aria-expanded', 'false');
        const completion = element('progress', '', article); completion.dataset.taskProgress = item.id;
        const current = element('div', '', article); current.className = 'task-current';
        const currentRow = element('div', '', current); currentRow.className = 'task-current-row';
        const currentMain = element('div', '', currentRow); currentMain.className = 'task-current-main';
        const currentName = element('div', '', currentMain); currentName.className = 'current-name';
        const currentSection = element('small', '', currentMain); currentSection.className = 'one-line';
        const currentTime = element('small', '', currentMain); currentTime.className = 'playback-time';
        const currentGuide = createCourseGuideBadge(currentRow);
        const detail = element('div', '', article); detail.dataset.taskDetail = item.id; detail.hidden = true;
        const legacy = element('p', '旧任务仅执行必修课程和课节；需要包含选修可移出后重新添加专区。', detail); legacy.className = 'muted';
        const courses = createCourseList(detail, item.id); const actions = element('div', '', detail); actions.className = 'buttons detail-actions';
        const refresh = button(`refresh-${item.id}`, '刷新课程', actions, () => controller.refreshTask(item.id));
        refresh.className = 'ghost';
        const remove = button(`remove-${item.id}`, '移出队列', actions, async () => {
          if (pendingRemoveId !== item.id) {
            clearRemoveConfirm();
            pendingRemoveId = item.id;
            pendingRemoveTimer = win.setTimeout(() => { clearRemoveConfirm(); render(controller.getState()); }, 3000);
            return;
          }
          clearRemoveConfirm();
          await controller.removeTask(item.id);
        });
        remove.className = 'danger';
        view = { article, title, sorting, summary, completion, current, currentName, currentSection, currentTime, currentGuide, detail, legacy, courses, refresh, remove, handle, up, down }; taskNodes.set(item.id, view);
      }
      const subjectTitle = item.subject?.title || item.target;
      view.title.textContent = subjectTitle; view.title.title = subjectTitle;
      view.handle.setAttribute('aria-label', `拖动排序：${subjectTitle}`);
      view.up.setAttribute('aria-label', `上移：${subjectTitle}`);
      view.down.setAttribute('aria-label', `下移：${subjectTitle}`);
      const sortable = sortableTasks(); const priorityIndex = sortable.findIndex(task => task.id === item.id); const completed = completeTask(item), current = currentTask(item, state);
      const showSort = !completed && sortable.length >= 2;
      view.sorting.hidden = !showSort;
      view.handle.disabled = !canSort() || !showSort; view.handle.draggable = !view.handle.disabled;
      view.up.disabled = !canSort() || !showSort || priorityIndex <= 0; view.down.disabled = !canSort() || !showSort || priorityIndex === sortable.length - 1;
      view.up.title = '上移优先级（当前课程继续）'; view.down.title = '下移优先级（当前课程继续）';
      const confirmingRemove = pendingRemoveId === item.id && !isRunning(state) && !state.unavailable;
      view.remove.textContent = confirmingRemove ? '确认移出？' : '移出队列';
      view.remove.className = confirmingRemove ? 'danger danger-confirm' : 'danger';
      const total = counts(item);
      const issues = [['跳过', item.skipped.length], ['待复查', item.recheck?.length || 0]].filter(([, count]) => count).map(([name, count]) => `${name} ${count}`);
      view.article.dataset.state = current ? 'active' : completed ? 'completed' : issues.length ? 'attention' : 'pending';
      const prioLabel = !completed && sortable.length >= 2 ? `优先级 ${priorityIndex + 1}` : '';
      let summaryRest = '';
      if (!item.subject) summaryRest = '尚未读取专区，请移出后重新添加';
      else if (!total.selected) summaryRest = '尚未选择课程';
      else if (completed) summaryRest = `已完成 ${total.selected} 门`;
      else if (current) summaryRest = `${executionLabel(item)} · 完成 ${total.done}/${total.selected} 门${issues.length ? `（${issues.join('，')}）` : ''}`;
      else if (issues.length) summaryRest = `完成 ${total.done}/${total.selected} 门（${issues.join('，')}）`;
      else summaryRest = `待学习 · 完成 ${total.done}/${total.selected} 门`;
      view.summary.replaceChildren();
      if (prioLabel) element('span', prioLabel, view.summary).className = 'task-prio';
      view.summary.append(document.createTextNode(summaryRest));
      view.completion.max = total.selected || 1; view.completion.value = total.done; view.completion.hidden = !total.selected; view.completion.setAttribute('aria-label', `专区已完成 ${total.done} / ${total.selected} 门`);
      view.currentName.textContent = current ? item.courses.find(course => course.id === state.currentCourseId)?.title || '正在确认课程' : ''; view.currentName.title = view.currentName.textContent;
      view.currentSection.textContent = current && state.currentSectionTitle ? `课节 · ${state.currentSectionTitle}` : ''; view.currentSection.title = state.currentSectionTitle || ''; view.currentSection.hidden = !view.currentSection.textContent;
      view.currentTime.textContent = current ? playbackText(playbackFor(item, state.currentCourseId)) : ''; view.currentTime.hidden = !view.currentTime.textContent;
      if (current && state.currentCourseId) {
        view.currentGuide.wrap.hidden = false;
        updateCourseGuideBadge(view.currentGuide, state.currentCourseId, { isLive: true });
      } else {
        view.currentGuide.wrap.hidden = true;
      }
      view.legacy.hidden = item.scope !== 'required'; view.refresh.dataset.legacyDisabled = String(!item.subject); updateCourses(view.courses, item.courses, item);
      const activeRow = view.courses.nodes.get(state.currentCourseId)?.label; const folded = activeRow?.closest('details[data-completed]');
      const rowVisible = !view.detail.hidden && activeRow && !activeRow.hidden && (!folded || folded.open);
      view.current.hidden = !current || Boolean(rowVisible);
    }
    const display = [...state.tasks.filter(item => currentTask(item, state)), ...state.tasks.filter(item => !currentTask(item, state) && !completeTask(item)), ...state.tasks.filter(completeTask)];
    for (const [index, item] of display.entries()) { const node = taskNodes.get(item.id).article; if (taskList.children[index] !== node) taskList.insertBefore(node, taskList.children[index] || null); }
  }
  function render(state) {
    latest = state;
    const running = isRunning(state);
    const active = state.tasks.find(item => item.id === state.activeTaskId);
    const all = state.tasks.reduce((sum, task) => { const c = counts(task); return { done: sum.done + c.done, selected: sum.selected + c.selected }; }, { done: 0, selected: 0 });
    progress.textContent = `${phaseLabels[state.phase || state.status] || state.status} · 总完成 ${all.done}/${all.selected} 门`;
    compact.textContent = active?.courses.find(course => course.id === state.currentCourseId)?.title || ''; compact.title = compact.textContent; compact.hidden = !body.hidden || !compact.textContent;
    compactTime.textContent = active ? playbackText(playbackFor(active, state.currentCourseId)) : ''; compactTime.hidden = !body.hidden || !compactTime.textContent;
    const rawNotice = quietMessages.has(state.message) ? '' : String(state.message || '').replace(/有待学课程，请手动点击开始继续。$/u, '').trim();
    const notice = quietMessages.has(rawNotice) ? '' : rawNotice;
    message.textContent = notice; execution.hidden = !notice || notice === state.problem?.reason;
    compactNotice.textContent = notice || state.problem?.reason || ''; compactNotice.hidden = !body.hidden || !compactNotice.textContent;
    problemBox.hidden = !state.problem;
    if (state.problem) { const item = state.tasks.find(task => task.id === state.problem.taskId); problemText.textContent = `${item?.subject?.title || item?.target || '专区'} · ${item?.courses.find(course => course.id === state.problem.courseId)?.title || '课程'}\n${state.problem.reason}`; }
    if (state.draft) adding = true;
    else if (draftSubjectId && state.tasks.some(item => item.subject?.id === draftSubjectId)) adding = false;
    if (draftSubjectId !== (state.draft?.subject.id || null)) { draftCourses.selectionNotice.textContent = ''; draftCourses.selectionNotice.hidden = true; }
    draftSubjectId = state.draft?.subject.id || null;
    queueView.hidden = adding; addView.hidden = !adding; searchBox.hidden = Boolean(state.draft); draftBox.hidden = !state.draft;
    panelNav.hidden = body.hidden || adding;
    shell.dataset.collapsed = String(body.hidden);
    if (adding && panelTab !== 'queue') setPanelTab('queue');
    empty.hidden = state.tasks.length > 0;
    updateTasks(state);
    const signature = JSON.stringify(state.candidates);
    if (candidateSignature !== signature) { candidateSignature = signature; for (const control of candidates.querySelectorAll('button')) editors.delete(control); candidates.replaceChildren(); if (state.candidates.length) element('p', '选择要添加的专区：', candidates); for (const item of state.candidates) { const candidate = button(`candidate-${item.id}`, item.title, candidates, () => controller.chooseCandidate(item.id)); candidate.className = 'candidate'; } }
    candidates.hidden = !adding || Boolean(state.draft) || running || !state.candidates.length;
    if (state.draft) { draftTitle.textContent = state.draft.subject.title; updateCourses(draftCourses, state.draft.courses); }
    for (const control of editors) control.disabled = running || state.unavailable || control.dataset.legacyDisabled === 'true';
    shell.dataset.status = state.problem ? 'attention' : running ? 'running' : 'idle';
    for (const control of problemActions.querySelectorAll('button')) if (control !== leaveLearningButton) control.disabled ||= adding;
    const showLeave = !running && !adding && Boolean(state.onOwnedLearningPage);
    if (showLeave) {
      const targetParent = state.problem ? problemActions : leaveBar;
      if (leaveLearningButton.parentNode !== targetParent) targetParent.append(leaveLearningButton);
    }
    leaveLearningButton.hidden = !showLeave;
    leaveLearningButton.disabled = !showLeave || state.unavailable;
    leaveBar.hidden = !showLeave || Boolean(state.problem);
    if (running || state.unavailable) clearRemoveConfirm();
    const hasPending = state.tasks.some(item => item.subject && eligible(item).some(course => !isDone(item, course.id) && !item.skipped.includes(course.id)));
    const cannotStart = starting || state.unavailable || adding || Boolean(state.draft) || !hasPending;
    const hasStarted = hasRunHistory(state);
    const completedCount = state.tasks.filter(item => completeTask(item) && !(running && item.id === state.activeTaskId)).length;
    clearCompleted.textContent = `清除已完成（${completedCount}）`;
    clearCompleted.hidden = !completedCount;
    clearCompleted.disabled = !completedCount || state.unavailable || state.status === 'preparing';
    addButton.className = state.tasks.length === 0 ? 'primary' : '';
    addButton.title = running ? '暂停后可添加专区' : '';
    runButton.textContent = running ? '暂停' : state.status === 'complete' ? '已完成' : hasStarted ? '继续' : '开始';
    const runIsPrimary = !running && state.status !== 'complete' && !cannotStart;
    runButton.className = runIsPrimary ? 'primary' : '';
    runButton.disabled = starting || (!running && cannotStart); toggle.disabled = false;
    toggle.className = body.hidden && !runIsPrimary ? 'primary' : 'ghost';
    playGesture.hidden = !state.playGesture;
    playGesture.disabled = !state.playGesture;
    if (kgModal) syncSubtitleControls();
    if (panelTab === 'guides') renderGuidesPane();
    scheduleSilentCourseCapture(state);
    for (const control of busy) control.disabled = true;
  }
  const scheduleSilentCourseCapture = state => {
    if (typeof kg.captureCurrentCourse !== 'function') return;
    const liveCid = getLiveCourseId();
    if (!liveCid) return;
    const doneKey = (state?.tasks || []).map(t => `${t.id}:${(t.done || []).join(',')}`).join('|');
    const justCompleted = Boolean(lastSeenDoneKey && doneKey !== lastSeenDoneKey && (state?.tasks || []).some(t => (t.done || []).includes(liveCid)));
    lastSeenDoneKey = doneKey;
    const activePlay = Boolean(state?.currentPlayback && String(state.currentPlayback.courseId) === String(liveCid));
    if (!activePlay && !justCompleted) return;
    if (silentCaptureTimer !== null) win.clearTimeout(silentCaptureTimer);
    silentCaptureTimer = win.setTimeout(() => {
      silentCaptureTimer = null;
      void kg.captureCurrentCourse({ courseId: liveCid, triggerAutoAi: justCompleted });
    }, 1200);
  };
  const sectionGuideEntries = mountSectionGuideButtons({
    win,
    pageWin: kg.getPageWin?.() || win,
    httpGet: kg.httpGetSubtitle || null,
    onOpenSection: ({ sectionId, courseId }) => openKnowledgeModal({ courseId: courseId || getLiveCourseId(), targetSectionId: sectionId, scope: 'section', initialTab: 'quick' }),
  });
  const subjectGuideEntries = mountSubjectCourseGuideBadges({
    win,
    getCourseSummary: cid => kg.getCourseArchiveSummary?.(cid) || null,
    onOpenCourse: ({ courseId }) => openKnowledgeModal({ courseId, scope: 'course', initialTab: 'quick' }),
  });
  const unsubscribeArchive = typeof kg.onArchiveChange === 'function'
    ? kg.onArchiveChange(() => {
      subjectGuideEntries.refresh();
      renderGuidesPane();
      render(controller.getState());
    })
    : () => {};
  const unsubscribe = controller.subscribe(render);
  const panel = {
    open() { setOpen(true); },
    destroy() {
      if (silentCaptureTimer !== null) { win.clearTimeout(silentCaptureTimer); silentCaptureTimer = null; }
      unsubscribeArchive();
      unsubscribeAiSettings();
      kg.abortFetchModels?.();
      kg.abortTestConnection?.();
      sectionGuideEntries.destroy();
      subjectGuideEntries.destroy();
      closeKnowledgeModal();
      clearTimers();
      unsubscribe();
      host.remove();
    },
  };
  host.wdPanel = panel; document.documentElement.append(host); render(controller.getState());
  return panel;
}
