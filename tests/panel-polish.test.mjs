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

test('自测 0 分显示低分警示态与红色错题反馈，无字幕问答不再双行复读，Esc 分层关闭弹窗', async () => {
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
