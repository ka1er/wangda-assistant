import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { createPanel } from '../src/panel.js';
import { createKnowledgeService, loadAiSettings } from '../src/knowledge-ai.js';
import { saveCourseGuideArchive } from '../src/knowledge-storage.js';
import { saveSectionQuiz, saveSectionChat, loadSectionChat } from '../src/knowledge-tutor.js';

function createModalFixture({ fetchFn = null, withSubtitles = true } = {}) {
  const dom = new JSDOM('<!doctype html><body></body>', {
    url: 'https://wangda.chinamobile.com/#/study/subject/detail/s-polish',
  });
  const win = dom.window;
  const segs = [
    { segId: 'S01', refKey: 'sec-1#S01', index: 1, startSec: 10, endSec: 30, timestamp: '00:10', text: '割接操作前必须落实双人复核。' },
  ];
  saveCourseGuideArchive(win, 'c-polish', {
    courseTitle: '精修验收演示课',
    subjectId: 's-polish',
    subjectTitle: '演示专题',
    status: withSubtitles ? 'ai' : 'no-subtitle',
    hasSubtitle: withSubtitles,
    captionedSections: withSubtitles ? 1 : 0,
    totalSections: 1,
    tree: withSubtitles
      ? {
        courseId: 'c-polish',
        courseTitle: '精修验收演示课',
        scope: 'course',
        mode: 'ai',
        hasAnySubtitle: true,
        overview: '演示总览',
        sections: [{
          sectionId: 'sec-1',
          sectionIndex: 1,
          title: '第1节 双人复核',
          hasSubtitle: true,
          mode: 'ai',
          summary: '演示小结',
          keyPoints: [{ text: '落实双人复核', segId: 'S01', refKey: 'sec-1#S01', seconds: 10 }],
          timeline: segs,
          segments: segs,
        }],
      }
      : {
        courseId: 'c-polish',
        courseTitle: '无字幕演示课',
        scope: 'course',
        mode: 'local',
        noSubtitle: true,
        hasAnySubtitle: false,
        sections: [{ sectionId: 'sec-1', sectionIndex: 1, title: '无字幕课节', hasSubtitle: false, segments: [] }],
      },
    courseData: {
      courseId: 'c-polish',
      courseTitle: '精修验收演示课',
      captionedSections: withSubtitles ? 1 : 0,
      sections: [{ sectionId: 'sec-1', sectionIndex: 1, title: '第1节 双人复核', hasSubtitle: withSubtitles, active: true, segments: withSubtitles ? segs : [] }],
    },
  });

  const state = {
    status: 'paused',
    message: '已暂停',
    unavailable: false,
    tasks: [],
    activeTaskId: null,
    currentCourseId: null,
    currentSectionTitle: '',
    candidates: [],
    draft: null,
    problem: null,
  };
  const controller = { getState: () => structuredClone(state), subscribe: () => () => {}, diagnose: () => ({ kind: 'subject' }) };
  const kg = createKnowledgeService({ win, pageWin: win, controller, ...(fetchFn ? { fetchFn } : {}) });
  kg.mapOptions = { skipCdn: true };
  kg.saveSettings({ provider: 'deepseek', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat', apiKey: 'sk-polish-test-key', transport: 'fetch' });

  const panel = createPanel(win, controller, '0.2.0-beta.2', kg);
  panel.open();
  const root = win.document.getElementById('wangda-assistant').shadowRoot;
  const openModal = async () => {
    root.querySelector('[data-action="panel-tab-guides"]').click();
    for (let i = 0; i < 20; i += 1) await Promise.resolve();
    root.querySelector('[data-guide-archive-course="c-polish"] button[data-course-guide-btn]').click();
    for (let i = 0; i < 60; i += 1) await Promise.resolve();
    return root.querySelector('[data-knowledge-modal]');
  };
  return { dom, win, root, panel, kg, openModal };
}

test('专题页隐藏当前讲义入口，仍可从历史归档打开讲义', async () => {
  const { dom, root, panel, openModal } = createModalFixture();
  try {
    root.querySelector('[data-action="panel-tab-guides"]').click();
    assert.equal(root.querySelector('[data-guides-live-card]').hidden, true);
    root.querySelector('[data-action="knowledge-open"]').click();
    assert.equal(root.querySelector('[data-knowledge-modal]'), null);
    const modal = await openModal();
    assert.equal(modal.querySelector('[data-kg-title]').textContent, '精修验收演示课');
  } finally {
    panel.destroy();
    dom.window.close();
  }
});

test('清空 API Key 与清空问答记录支持 6 秒撤销 Toast 恢复原值', async () => {
  const { dom, win, root, panel, openModal } = createModalFixture();
  try {
    // 1. Clear API Key -> immediate clear + undo toast restores key
    root.querySelector('[data-action="panel-tab-ai"]').click();
    root.querySelector('[data-action="ai-clear-key"]').click();
    assert.equal(loadAiSettings(win).apiKey, '');
    const undoKeyBtn = root.querySelector('[data-action="wd-undo-clear-key"]');
    assert.ok(undoKeyBtn, '清空 API Key 后应显示带撤销按钮的 Toast');
    undoKeyBtn.click();
    assert.equal(loadAiSettings(win).apiKey, 'sk-polish-test-key');
    assert.equal(root.querySelector('[name="ai-api-key"]').value, 'sk-polish-test-key');

    // 2. Clear Q&A messages -> immediate clear + undo toast restores messages
    saveSectionChat(win, 'c-polish', 'sec-1', [
      { role: 'user', content: '需要双人复核吗？', ts: 1 },
      { role: 'assistant', content: '需要，见 [S01]。', citations: [], ts: 2 },
    ]);
    const modal = await openModal();
    modal.querySelector('[data-action="kg-qa-clear"]').click();
    assert.equal(loadSectionChat(win, 'c-polish', 'sec-1').messages.length, 0);
    const undoQaBtn = root.querySelector('[data-action="wd-undo-clear-qa"]');
    assert.ok(undoQaBtn, '清空问答后应显示带撤销按钮的 Toast');
    undoQaBtn.click();
    assert.equal(loadSectionChat(win, 'c-polish', 'sec-1').messages.length, 2);
  } finally {
    panel.destroy();
    dom.window.close();
  }
});

test('课节问答发送立即乐观上屏、显示停止入口，失败后回滚输入并给重试 Toast', async () => {
  let resolveFetch;
  const pendingFetch = (_url, opts) => new Promise((resolve, reject) => {
    resolveFetch = { resolve, reject, signal: opts?.signal };
    opts?.signal?.addEventListener?.('abort', () => {
      const err = new Error('aborted');
      err.name = 'AbortError';
      reject(err);
    });
  });
  const { dom, root, panel, openModal } = createModalFixture({ fetchFn: pendingFetch });
  try {
    const modal = await openModal();
    const qaInput = modal.querySelector('[data-kg-qa-input]');
    qaInput.value = '双人复核具体指什么？';
    modal.querySelector('[data-action="kg-qa-send"]').click();
    await Promise.resolve();

    // Optimistic bubble & pending card & top abort button all visible immediately
    assert.equal(qaInput.value, '');
    assert.equal(modal.querySelector('[data-action="kg-abort"]').hidden, false);
    assert.ok(modal.querySelector('[data-kg-qa-pending]'), '等待回答时应显示思考占位卡片');
    assert.ok(modal.querySelector('[data-action="kg-qa-stop"]'), '思考占位卡片应带原位停止按钮');
    assert.match(modal.querySelector('[data-kg-qa-thread]').textContent, /双人复核具体指什么/u);

    // Simulate network error -> rolls back question to input & raises error toast with Retry
    resolveFetch.reject(new Error('network down'));
    for (let i = 0; i < 40; i += 1) await Promise.resolve();
    assert.equal(modal.querySelector('[data-action="kg-abort"]').hidden, true);
    assert.equal(qaInput.value, '双人复核具体指什么？');
    assert.ok(root.querySelector('[data-action="wd-retry-qa"]'), '提问失败应给出可点击重试的错误 Toast');
  } finally {
    panel.destroy();
    dom.window.close();
  }
});

test('自测 0 分显示低分警示态与红色错题反馈，Esc 分层关闭弹窗', async () => {
  const { dom, win, root, panel, openModal } = createModalFixture({ withSubtitles: true });
  try {
    saveSectionQuiz(win, 'c-polish', 'sec-1', {
      cachedAt: Date.now(),
      questions: [{
        id: 'q1',
        type: 'choice',
        question: '割接前必须做什么？',
        options: ['A. 跳过复核', 'B. 双人复核'],
        correctIndex: 1,
        answerLetter: 'B',
        explanation: '见 [S01]。',
        segId: 'S01',
        seconds: 10,
      }],
      attempt: { answers: { q1: 0 }, submitted: true, submittedAt: Date.now() },
    });
    const modal = await openModal();
    modal.querySelector('[data-action="kg-tab-quiz"]').click();
    for (let i = 0; i < 20; i += 1) await Promise.resolve();

    const scoreBar = modal.querySelector('[data-kg-quiz-score]');
    assert.equal(scoreBar.dataset.tone, 'low', '0% 得分条不应显示绿色，应为 low 警示态');
    const gradeMsg = modal.querySelector('.kg-grade-msg[data-grade="wrong"]');
    assert.ok(gradeMsg, '回答有误提示应使用错误红色语义样式而非 info 蓝条');

    // Esc layered close: closes open moreMenu first, keeps modal open; second Esc closes modal
    const moreMenu = modal.querySelector('[data-kg-more-menu]');
    moreMenu.open = true;
    win.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape' }));
    assert.equal(moreMenu.open, false);
    assert.ok(root.querySelector('[data-knowledge-modal]'), '首次按 Esc 应先收起更多菜单而不关弹窗');

    win.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape' }));
    assert.equal(root.querySelector('[data-knowledge-modal]'), null, '空闲时再次按 Esc 应关闭弹窗');
  } finally {
    panel.destroy();
    dom.window.close();
  }
});

test('无字幕态问答线程隐藏以避免两行重复提示', async () => {
  const dom = new JSDOM('<!doctype html><body></body>', {
    url: 'https://wangda.chinamobile.com/#/study/course/detail/c-nosub/6',
  });
  const win = dom.window;
  const state = { status: 'paused', message: '已暂停', unavailable: false, tasks: [], activeTaskId: null, currentCourseId: null, currentSectionTitle: '', candidates: [], draft: null, problem: null };
  const controller = { getState: () => structuredClone(state), subscribe: () => () => {}, diagnose: () => ({ kind: 'course' }) };
  const kg = createKnowledgeService({ win, pageWin: win, controller, fetchFn: async () => ({ ok: false, status: 404, text: async () => '' }) });
  kg.mapOptions = { skipCdn: true };
  const panel = createPanel(win, controller, '0.2.0-beta.2', kg);
  try {
    panel.open();
    const root = win.document.getElementById('wangda-assistant').shadowRoot;
    root.querySelector('[data-action="knowledge-open"]').click();
    for (let i = 0; i < 60; i += 1) await Promise.resolve();
    const modal = root.querySelector('[data-knowledge-modal]');
    assert.equal(modal.querySelector('[data-kg-qa-nosub]').hidden, false);
    assert.equal(modal.querySelector('[data-kg-qa-thread]').hidden, true, '无字幕且无历史对话时应隐藏空问答线程，避免重复提示');
  } finally {
    panel.destroy();
    dom.window.close();
  }
});

test('悬浮面板阻断点击与指针事件向宿主网大页面冒泡，且讲义标签切换正常', async () => {
  const dom = new JSDOM('<!doctype html><body></body>', {
    url: 'https://wangda.chinamobile.com/#/study/course/detail/c-bubble/6',
  });
  const win = dom.window;
  let leakedClicks = 0;
  let leakedMouseDown = 0;
  win.document.addEventListener('click', () => { leakedClicks += 1; });
  win.document.addEventListener('mousedown', () => { leakedMouseDown += 1; });

  const state = { status: 'paused', message: '已暂停', unavailable: false, tasks: [], activeTaskId: null, currentCourseId: null, currentSectionTitle: '', candidates: [], draft: null, problem: null };
  const controller = { getState: () => structuredClone(state), subscribe: () => () => {}, diagnose: () => ({ kind: 'course' }) };
  const kg = createKnowledgeService({ win, pageWin: win, controller, fetchFn: async () => ({ ok: false, status: 404, text: async () => '' }) });
  const panel = createPanel(win, controller, '0.2.0-beta.2', kg);
  try {
    panel.open();
    const root = win.document.getElementById('wangda-assistant').shadowRoot;
    const guidesTab = root.querySelector('[data-action="panel-tab-guides"]');
    guidesTab.dispatchEvent(new win.MouseEvent('mousedown', { bubbles: true, composed: true }));
    guidesTab.click();
    for (let i = 0; i < 10; i += 1) await Promise.resolve();

    assert.equal(guidesTab.getAttribute('aria-selected'), 'true', '点击讲义标签应正常切换分页');
    assert.equal(root.querySelector('[data-panel-pane="guides"]').hidden, false);
    assert.equal(leakedClicks, 0, '面板内部点击不得冒泡到宿主页面 document');
    assert.equal(leakedMouseDown, 0, '面板内部 mousedown 不得冒泡到宿主页面 document');
  } finally {
    panel.destroy();
    dom.window.close();
  }
});

test('弹窗 Toast 位于遮罩之上、关窗清理弹窗 Toast、更改 Base URL 不误恢复旧 Key、禁用态样式与五项视觉修复完整', async () => {
  const { dom, win, root, panel, openModal } = createModalFixture({
    withSubtitles: true,
    fetchFn: async () => ({ ok: false, status: 500, text: async () => '{"error":{"message":"server err"}}' }),
  });
  try {
    // 1. Verify disabled CSS overrides exist for warn-solid / danger-confirm / more-panel / course-batch-row
    const allCss = [...root.querySelectorAll('style')].map(s => s.textContent).join('\n');
    assert.match(allCss, /button\.warn-solid:disabled\{[^}]*cursor:not-allowed/u);
    assert.match(allCss, /button\.danger-confirm:disabled\{[^}]*cursor:not-allowed/u);
    assert.match(allCss, /\.kg-more-panel button:disabled\{[^}]*cursor:not-allowed/u);
    assert.match(allCss, /\.course-batch-row \.buttons button:disabled\{[^}]*cursor:not-allowed/u);
    const backdropZ = Number(/\.kg-backdrop\{[^}]*z-index:(\d+)/u.exec(allCss)?.[1] || 0);
    const toastZ = Number(/\.wd-toast-stack\{[^}]*z-index:(\d+)/u.exec(allCss)?.[1] || 0);
    assert.ok(toastZ > backdropZ, 'Toast 层级必须严格高于弹窗遮罩');

    // 2. Modal DOM order: backdrop inserted BEFORE toastStack so toast stays clickable above modal
    const modal = await openModal();
    const toastStack = root.querySelector('[data-wd-toast-stack]');
    const children = [...root.children];
    assert.ok(children.indexOf(modal) < children.indexOf(toastStack), 'backdrop 必须挂载在 toastStack 之前');

    // 3. Trigger modal error toast, then closing modal must dismiss modal-scoped toast
    const qaInput = modal.querySelector('[data-kg-qa-input]');
    qaInput.value = '测试提问';
    modal.querySelector('[data-action="kg-qa-send"]').click();
    for (let i = 0; i < 40; i += 1) await Promise.resolve();
    assert.ok(root.querySelector('[data-action="wd-retry-qa"]'), '问答失败应弹出重试 Toast');
    modal.querySelector('[data-action="kg-close"]').click();
    assert.equal(root.querySelector('[data-action="wd-retry-qa"]'), null, '关闭弹窗必须清理弹窗级持久错误 Toast');

    // 4. Changing Base URL after clearing API key invalidates undo toast and prevents restoring old key
    root.querySelector('[data-action="panel-tab-ai"]').click();
    root.querySelector('[data-action="ai-clear-key"]').click();
    assert.ok(root.querySelector('[data-action="wd-undo-clear-key"]'));
    const baseUrlInput = root.querySelector('#wd-ai-base-url');
    baseUrlInput.value = 'https://api.openai.com/v1';
    baseUrlInput.dispatchEvent(new win.Event('change'));
    assert.equal(root.querySelector('[data-action="wd-undo-clear-key"]'), null, '更改 Base URL 后应自动撤销旧 Key 恢复提示');
    assert.equal(root.querySelector('[name="ai-api-key"]').value, '');

    // 5. Verify CMDI vector logo, fixed expanded panel height, model option non-shrink, and full-width quiz stem CSS
    assert.ok(root.querySelector('header svg[data-cmdi-logo]'), '悬浮面板顶栏应展示 CMDI 矢量标识');
    const modal2 = await openModal();
    assert.ok(modal2.querySelector('.kg-head-top svg[data-cmdi-logo]'), '讲义阅读弹窗顶栏应展示 CMDI 矢量标识');
    assert.match(allCss, /--cmdi-green:#8EC320;--cmdi-blue:#0086D0/u);
    assert.match(allCss, /--cmdi-green:#9FD43B;--cmdi-blue:#4BB4F5/u);
    assert.match(allCss, /section:not\(\[data-collapsed="true"\]\)\{height:min\(640px,calc\(100dvh - 32px\)\)\}/u);
    assert.match(allCss, /section\[data-collapsed="true"\]\{height:auto\}/u);
    assert.match(allCss, /\.ai-model-option\{[^}]*flex-shrink:0[^}]*white-space:normal/u);
    assert.match(allCss, /\.kg-card-head h3\{flex:1;/u);
    assert.match(allCss, /\[data-kg-quiz-item\] \.kg-card-head h3\{text-wrap:wrap;/u);
    modal2.querySelector('[data-action="kg-close"]').click();
  } finally {
    panel.destroy();
    dom.window.close();
  }
});

test('IME 输入法组合态不误发提问或离焦，关窗重开不串台，主动取消问答不弹红错 Toast，首次报错清理骨架屏', async () => {
  let rejectLateQa = null;
  let ignoreAbortOnNextCall = false;
  let qaCalls = 0;
  const { dom, win, root, panel, openModal } = createModalFixture({
    withSubtitles: true,
    fetchFn: async (_url, { signal }) => {
      qaCalls += 1;
      const ignoreAbort = ignoreAbortOnNextCall;
      ignoreAbortOnNextCall = false;
      return new Promise((_resolve, reject) => {
        if (ignoreAbort) {
          rejectLateQa = reject;
          return;
        }
        signal?.addEventListener?.('abort', () => reject(new Error('Aborted')));
      });
    },
  });
  try {
    const modal = await openModal();
    const qaInput = modal.querySelector('[data-kg-qa-input]');
    qaInput.value = 'nihao';
    qaInput.focus();

    // IME Enter must NOT send Q&A
    qaInput.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true }));
    assert.equal(qaCalls, 0, 'IME 组合态按 Enter 不得误发提问');

    // IME Esc must NOT blur focused input, nor close modal when unfocused
    win.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape', isComposing: true }));
    assert.equal(root.activeElement, qaInput, 'IME 组合态按 Esc 不得强制令输入框失焦');
    qaInput.blur();
    win.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape', isComposing: true }));
    assert.ok(root.querySelector('[data-knowledge-modal]'), '失焦态 IME 组合按 Esc 不得关闭弹窗');

    // Start real Q&A then click stop -> aborted: true -> NO persistent error Toast!
    modal.querySelector('[data-action="kg-qa-send"]').click();
    for (let i = 0; i < 10; i += 1) await Promise.resolve();
    assert.equal(modal.querySelector('[data-kg-section-picker]').disabled, true, '问答进行中应禁用课节下拉框');
    assert.equal(modal.querySelector('[data-action="kg-qa-new-session"]').disabled, true, '问答进行中应禁用新建会话');
    modal.querySelector('[data-action="kg-abort"]').click();
    for (let i = 0; i < 40; i += 1) await Promise.resolve();
    assert.equal(root.querySelector('[data-action="wd-retry-qa"]'), null, '主动停止问答后不得弹出永久错误 Toast');

    // Close modal while Q&A Promise settles AFTER modal2 opens -> stale rejection must not overwrite modal2 input or pop error toast
    ignoreAbortOnNextCall = true;
    qaInput.value = '旧弹窗问题';
    modal.querySelector('[data-action="kg-qa-send"]').click();
    for (let i = 0; i < 5; i += 1) await Promise.resolve();
    modal.querySelector('[data-action="kg-close"]').click();
    const modal2 = await openModal();
    const qaInput2 = modal2.querySelector('[data-kg-qa-input]');
    qaInput2.value = '新弹窗草稿';
    assert.equal(typeof rejectLateQa, 'function', '旧请求应保持挂起到新弹窗打开后才结算');
    rejectLateQa(new Error('late network err'));
    for (let i = 0; i < 30; i += 1) await Promise.resolve();
    assert.equal(qaInput2.value, '新弹窗草稿', '旧弹窗迟到回调不得覆写新弹窗输入框');
    assert.equal(root.querySelector('[data-action="wd-retry-qa"]'), null, '旧弹窗迟到报错不得在新弹窗弹出重试 Toast');
  } finally {
    panel.destroy();
    dom.window.close();
  }

  // Wrong-question deep dive must clear stale QA retry toast so clicking retry cannot cross sessions
  const { dom: domDd, win: winDd, root: rootDd, panel: panelDd, openModal: openModalDd } = createModalFixture({
    withSubtitles: true,
    fetchFn: async () => ({ ok: false, status: 500, text: async () => '{"error":{"message":"qa err"}}' }),
  });
  try {
    saveSectionQuiz(winDd, 'c-polish', 'sec-1', {
      cachedAt: Date.now(),
      questions: [{
        id: 'q-dd',
        type: 'choice',
        question: '什么是算网大脑？',
        options: ['A. 选项一', 'B. 选项二'],
        correctIndex: 1,
        answerLetter: 'B',
        explanation: '见 [S01]。',
        segId: 'S01',
        seconds: 10,
      }],
      attempt: { answers: { 'q-dd': 0 }, submitted: true, submittedAt: Date.now() },
    });
    const modalDd = await openModalDd();
    modalDd.querySelector('[data-kg-qa-input]').value = '旧会话问题';
    modalDd.querySelector('[data-action="kg-qa-send"]').click();
    for (let i = 0; i < 40; i += 1) await Promise.resolve();
    assert.ok(rootDd.querySelector('[data-action="wd-retry-qa"]'));

    modalDd.querySelector('[data-action="kg-tab-quiz"]').click();
    for (let i = 0; i < 10; i += 1) await Promise.resolve();
    modalDd.querySelector('[data-action="kg-quiz-deepdive"]').click();
    for (let i = 0; i < 10; i += 1) await Promise.resolve();
    assert.equal(rootDd.querySelector('[data-action="wd-retry-qa"]'), null, '错题深挖切换会话时必须清理旧会话的问答重试 Toast');
    assert.match(modalDd.querySelector('[data-kg-qa-input]').value, /什么是算网大脑/u);
  } finally {
    panelDd.destroy();
    domDd.window.close();
  }

  // Initial analyze error clears skeleton instead of leaving it spinning forever
  const dom2 = new JSDOM('<!doctype html><body></body>', {
    url: 'https://wangda.chinamobile.com/#/study/course/detail/c-err/6',
  });
  const win2 = dom2.window;
  const state2 = { status: 'paused', message: '已暂停', unavailable: false, tasks: [], activeTaskId: null, currentCourseId: null, currentSectionTitle: '', candidates: [], draft: null, problem: null };
  const controller2 = { getState: () => structuredClone(state2), subscribe: () => () => {}, diagnose: () => ({ kind: 'course' }) };
  const kg2 = createKnowledgeService({ win: win2, pageWin: win2, controller: controller2 });
  kg2.analyze = async () => { throw new Error('模拟加载异常'); };
  const panel2 = createPanel(win2, controller2, '0.2.0-beta.2', kg2);
  try {
    panel2.open();
    const root2 = win2.document.getElementById('wangda-assistant').shadowRoot;
    root2.querySelector('[data-action="knowledge-open"]').click();
    for (let i = 0; i < 30; i += 1) await Promise.resolve();
    const modalErr = root2.querySelector('[data-knowledge-modal]');
    assert.equal(modalErr.querySelector('[data-kg-skeleton]'), null, '首次加载异常时必须移除骨架屏');
    assert.match(modalErr.querySelector('[data-kg-banner]').textContent, /模拟加载异常/u);
  } finally {
    panel2.destroy();
    dom2.window.close();
  }
});

test('纯单视频 AI 讲义交互：默认仅解读当前视频、不展示全课入口、进度横幅简洁展示流式字数', async () => {
  const dom = new JSDOM('<!doctype html><body></body>', {
    url: 'https://wangda.chinamobile.com/#/study/course/detail/c-multi/6',
  });
  const win = dom.window;
  const analyzeCalls = [];
  const allSections = [
    {
      sectionId: 'sec-1',
      sectionIndex: 1,
      title: '第1节 核心架构',
      hasSubtitle: true,
      mode: 'local',
      summary: '第1节小结',
      keyPoints: [{ text: '第1节完整要点。', segId: 'S01', refKey: 'sec-1#S01', seconds: 5 }],
      segments: [{ segId: 'S01', refKey: 'sec-1#S01', index: 1, startSec: 5, endSec: 20, timestamp: '00:05', text: '第1节字幕内容。' }],
      timeline: [{ segId: 'S01', refKey: 'sec-1#S01', index: 1, startSec: 5, endSec: 20, timestamp: '00:05', text: '第1节字幕内容。' }],
    },
    {
      sectionId: 'sec-2',
      sectionIndex: 2,
      title: '第2节 运维实战',
      hasSubtitle: true,
      mode: 'local',
      summary: '第2节小结',
      keyPoints: [{ text: '第2节完整要点。', segId: 'S01', refKey: 'sec-2#S01', seconds: 10 }],
      segments: [{ segId: 'S01', refKey: 'sec-2#S01', index: 1, startSec: 10, endSec: 25, timestamp: '00:10', text: '第2节字幕内容。' }],
      timeline: [{ segId: 'S01', refKey: 'sec-2#S01', index: 1, startSec: 10, endSec: 25, timestamp: '00:10', text: '第2节字幕内容。' }],
    },
  ];
  let releasePending = null;
  const mockKg = {
    getCurrentRouteCourseId: () => 'c-multi',
    getSettings: () => ({ provider: 'deepseek', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat', apiKey: 'sk-ok', transport: 'auto' }),
    saveSettings: s => ({ ok: true, settings: s }),
    clearApiKey: () => ({ ok: true }),
    getStorageStatus: () => ({ backend: 'gm', degraded: false }),
    onSettingsChange: () => () => {},
    onArchiveChange: () => () => {},
    listArchives: () => [],
    getCourseArchiveSummary: () => null,
    getPageWin: () => win,
    abort: () => {},
    abortFetchModels: () => {},
    abortTestConnection: () => {},
    seek: () => ({ ok: true, message: 'ok' }),
    async analyze(opts) {
      analyzeCalls.push({ scope: opts.scope, sectionId: opts.sectionId, useAi: opts.useAi });
      const targetSec = allSections.find(s => s.sectionId === (opts.sectionId || 'sec-1')) || allSections[0];
      if (opts.useAi) {
        opts.onProgress?.({ done: 0, total: 1, stage: 'section', title: targetSec.title, activeCount: 1, activeTitles: [targetSec.title], receivedChars: 240, thinking: false });
        await new Promise(resolve => { releasePending = resolve; });
      }
      return {
        courseData: { courseId: 'c-multi', title: '单视频讲义验证课', activeSectionId: targetSec.sectionId, captionedSections: 2, sections: allSections },
        estimates: { section: { summaryText: '预计 1 次请求，~1k tokens' }, course: { summaryText: '不应展示的整课估算' } },
        tree: {
          courseId: 'c-multi',
          courseTitle: '单视频讲义验证课',
          scope: 'section',
          mode: opts.useAi ? 'ai' : 'local',
          activeSectionId: targetSec.sectionId,
          hasAnySubtitle: true,
          overview: targetSec.summary,
          sections: [{ ...targetSec, mode: opts.useAi ? 'ai' : 'local' }],
        },
        markdown: '# 单视频讲义验证课',
        usedAi: Boolean(opts.useAi),
        fallback: false,
        noSubtitle: false,
        skippedNoSubtitleSections: [],
        failedSections: [],
        fromCache: false,
      };
    },
  };
  const state = { status: 'paused', message: '', tasks: [], candidates: [], draft: null, unavailable: false, onOwnedLearningPage: false, playGesture: false, currentPlayback: null, problem: null };
  const panel = createPanel(win, { getState: () => state, subscribe: () => () => {} }, '0.2.0-beta.2', mockKg);
  try {
    const root = win.document.querySelector('#wangda-assistant').shadowRoot;
    root.querySelector('[data-action="toggle"]').click();
    root.querySelector('[data-panel-tab="guides"]').click();
    assert.equal(root.querySelector('[data-action="knowledge-open"]').textContent, '打开讲义');
    root.querySelector('[data-action="knowledge-open"]').click();
    for (let i = 0; i < 30; i += 1) await Promise.resolve();

    const modal = root.querySelector('[data-knowledge-modal]');
    assert.equal(analyzeCalls[0].scope, 'section', '打开弹窗默认只读取当前单个视频');
    assert.equal(modal.querySelector('[data-action="kg-ai-section"]').textContent, '解读当前视频');
    assert.equal(modal.querySelector('[data-action="kg-ai-course"]'), null, '菜单内不得再保留全课解读按钮');
    assert.equal(modal.querySelector('[data-action="kg-callout-run-course"]'), null, '横幅内不得再保留全课解读按钮');
    assert.match(modal.querySelector('[data-kg-estimate]').textContent, /当前视频预估/u);
    assert.doesNotMatch(modal.querySelector('[data-kg-estimate]').textContent, /不应展示的整课估算/u);

    const primaryBtn = modal.querySelector('[data-action="kg-callout-run-ai"]');
    assert.equal(primaryBtn.textContent, '解读当前视频');

    // Click primary callout button -> decodes current single video & shows clean streaming progress banner
    primaryBtn.click();
    for (let i = 0; i < 15; i += 1) await Promise.resolve();
    const bannerText = modal.querySelector('[data-kg-banner]').textContent;
    assert.match(bannerText, /正在解读当前视频：第1节 核心架构.*已接收 240 字/u);
    assert.ok((bannerText.match(/·/gu) || []).length <= 1, '进度横幅不得出现多段中点串烧');
    releasePending?.();
    for (let i = 0; i < 30; i += 1) await Promise.resolve();
    assert.equal(analyzeCalls.at(-1).scope, 'section');
    assert.equal(analyzeCalls.at(-1).sectionId, 'sec-1');
    assert.equal(analyzeCalls.at(-1).useAi, true);
  } finally {
    panel.destroy();
    dom.window.close();
  }
});

test('三标签收口、单视频去重顶栏、自测未交卷防剧透、边注固定操作栏与问答收起自适应', async () => {
  const { dom, win, root, panel, openModal } = createModalFixture({ withSubtitles: true });
  try {
    saveSectionQuiz(win, 'c-polish', 'sec-1', {
      cachedAt: Date.now(),
      questions: [{
        id: 'q-nospoil',
        type: 'choice',
        question: '高风险割接前必须执行什么流程？',
        options: ['A. 直接操作', 'B. 双人复核'],
        correctIndex: 1,
        answerLetter: 'B',
        explanation: '原字幕明确强调高风险变更前必须执行双人复核 [S01]。',
        segId: 'S01',
        seconds: 0,
      }],
      attempt: { answers: {}, submitted: false, submittedAt: null },
    });

    const modal = await openModal();

    // 1. Only 3 clean tabs: 讲义 / 自测 / 导图
    assert.deepEqual([...modal.querySelectorAll('.kg-tabs button')].map(b => b.textContent), ['讲义', '自测', '导图']);
    assert.equal(modal.querySelector('[data-action="kg-tab-detail"]'), null);
    assert.equal(modal.querySelector('[data-action="kg-tab-md"]'), null);

    // 2. Single-video course hides redundant dropdown picker, preserves "历史归档" badge for offline archive view, and keeps healthy header quiet
    assert.equal(modal.querySelector('[data-kg-section-picker]').parentElement.hidden, true, '单视频课程不应显示只有 1 项的视频切换下拉框');
    assert.equal(modal.querySelector('[data-kg-scope]').hidden, false, '历史归档视角应保留「历史归档」徽章');
    assert.equal(modal.querySelector('[data-kg-scope]').textContent, '历史归档');
    assert.equal(modal.querySelector('[data-kg-meta-summary]').textContent, '用量 ⓘ', '正常抓到字幕时顶栏只显示用量 ⓘ');

    // 3. Collapsing Q&A marks data-qa-collapsed="true" on marginCol so evidence card expands cleanly
    const marginCol = modal.querySelector('[data-kg-margin]');
    assert.equal(marginCol.dataset.qaCollapsed, 'false');
    modal.querySelector('[data-action="kg-qa-toggle"]').click();
    assert.equal(marginCol.dataset.qaCollapsed, 'true', '收起课节问答后右侧边注应解除限高撑满空间');
    const allCss = [...root.querySelectorAll('style')].map(s => s.textContent).join('\n');
    assert.match(allCss, /\.kg-margin-col\[data-qa-collapsed="true"\] \.kg-margin-evidence\{flex:1 1 auto;max-height:none\}/u);
    assert.match(allCss, /\.kg-ev-scroll\{flex:1 1 auto;min-height:0;overflow-y:auto;/u);
    assert.match(allCss, /\.kg-ev-actions\{flex-shrink:0;/u);
    assert.doesNotMatch(allCss, /\.kg-evidence-card\{[^}]*overflow:hidden/u, '边注卡包装层不应裁切内部按钮焦点环');
    assert.match(allCss, /@media \(max-width:860px\)\{[\s\S]*\.kg-margin-col\{overflow-y:auto\}\.kg-margin-evidence\{flex:0 0 auto;max-height:none;overflow:visible;/u, '窄桌面下边注区不得被 46% 高度和 overflow:hidden 压死');

    // 4. Manual citation click in 讲义 -> switching to unsubmitted 自测 STILL clears margin evidence (no spoiler!)
    const kpCiteBtn = modal.querySelector('.kg-kp-item [data-cite-status="verified"]');
    kpCiteBtn.click(); // clears autoPreview and pins manually selected citation
    assert.ok(modal.querySelector('[data-kg-margin-evidence] [data-kg-evidence-card]'));
    modal.querySelector('[data-action="kg-tab-quiz"]').click();
    assert.equal(modal.querySelector('[data-action="kg-ai-section"]').hidden, true, '自测页隐藏顶部讲义解读主按钮避免与用 AI 出题竞争');
    assert.equal(modal.querySelector('[data-kg-quiz-item="q-nospoil"] .kg-card-head [data-cite-status]'), null, '未交卷前题干头部不直接露出引用角标剧透');
    assert.equal(modal.querySelector('[data-kg-margin-evidence] [data-kg-evidence-card]'), null, '切到未交卷自测页必须清空讲义页手动点开的边注防止剧透');

    // 5. After submitting quiz -> citation button appears & margin auto-previews; clicking 重做本题组 clears manual citation cleanly
    const optB = modal.querySelector('input[name="wd-quiz-sec-1-q-nospoil"][value="1"]');
    optB.checked = true; optB.dispatchEvent(new win.Event('change', { bubbles: true }));
    modal.querySelector('[data-action="kg-quiz-submit"]').click();
    const quizCiteBtn = modal.querySelector('[data-kg-quiz-item="q-nospoil"] .kg-card-head [data-cite-status="verified"]');
    assert.ok(quizCiteBtn, '交卷后题干应展示核验引用角标');
    assert.ok(modal.querySelector('[data-kg-margin-evidence] [data-kg-evidence-card]'), '交卷后右侧边注可自动预览首题原字幕核对');
    quizCiteBtn.click(); // manual click removes autoPreview flag
    assert.ok(modal.querySelector('[data-kg-margin-evidence] [data-kg-evidence-card]'));
    const resetBtn = [...modal.querySelectorAll('[data-kg-quiz-score] button')].find(b => b.textContent === '重做本题组');
    resetBtn.click();
    assert.equal(modal.querySelector('[data-kg-margin-evidence] [data-kg-evidence-card]'), null, '点击重做本题组后必须清空上轮手点的原字幕边注');
  } finally {
    panel.destroy();
    dom.window.close();
  }
});
