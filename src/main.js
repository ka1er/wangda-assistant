import { createAdapter } from './adapter.js';
import { createController } from './controller.js';
import { createKnowledgeService } from './knowledge-ai.js';
import { createPanel } from './panel.js';

const wdMainVersion = '__WD_VERSION__';

function wdMainBootstrap(win) {
  if (win.location.protocol !== 'https:' || win.location.hostname !== 'wangda.chinamobile.com' || win.top !== win.self) return;
  const pageWin = typeof unsafeWindow !== 'undefined' && unsafeWindow ? unsafeWindow : win;
  if (win.__wangdaAssistantInstance || pageWin.__wangdaAssistantInstance) return;
  const adapter = createAdapter(win);
  const storage = typeof GM_getValue === 'function' && typeof GM_setValue === 'function'
    ? { get: key => GM_getValue(key), set: (key, value) => GM_setValue(key, value) } : null;
  const controller = createController({ adapter, storage, locks: win.navigator.locks,
    setInterval: win.setInterval.bind(win), clearInterval: win.clearInterval.bind(win),
    notify: text => { if (typeof GM_notification === 'function') GM_notification({ title: '网大助手', text }); },
  });
  const knowledge = createKnowledgeService({
    win,
    pageWin,
    controller,
    adapter,
    gmStorage: storage,
    gmRequest: typeof GM_xmlhttpRequest === 'function' ? GM_xmlhttpRequest : null,
  });
  const panel = createPanel(win, controller, wdMainVersion, knowledge);
  const guardToken = `${wdMainVersion}:${Date.now()}:${Math.random().toString(36).slice(2)}`;
  const instance = {
    destroy() {
      knowledge.abort();
      controller.destroy();
      panel.destroy();
      win.removeEventListener('beforeunload', instance.destroy);
      delete win.__wangdaAssistantInstance;
      if (pageWin !== win) {
        try {
          if (pageWin.__wangdaAssistantInstance === guardToken) delete pageWin.__wangdaAssistantInstance;
        } catch { /* Ignore read-only page window proxy during teardown. */ }
      }
    },
  };
  win.__wangdaAssistantInstance = instance;
  if (pageWin !== win) {
    try { pageWin.__wangdaAssistantInstance = guardToken; } catch { /* Ignore read-only page window proxy. */ }
  }
  win.addEventListener('beforeunload', instance.destroy);
  if (typeof GM_registerMenuCommand === 'function') GM_registerMenuCommand('打开网大助手', () => panel.open());
}

if (typeof window !== 'undefined') wdMainBootstrap(window);
