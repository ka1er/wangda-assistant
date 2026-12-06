import { WD_LEGACY_STORAGE_KEYS, ensureStorageMigrated, readCourseAssetShard, writeCourseAssetShard, recordWrongQuestionAsset, updateSectionMasteryAsset } from './knowledge-storage.js';
import { cleanAndSegmentCues, formatTimestamp, parseTimestampToSeconds, buildSeekHref, createSubtitleAvailabilityProber, sanitizeCompleteText } from './knowledge-vtt.js';
import { buildSegmentIndex, verifyCitation, extractSegmentIdsFromText, normalizeSegmentId } from './knowledge-citations.js';
import { WD_AI_STORAGE_KEYS, WD_AI_CHAT_TIMEOUT_MS, hasAiAuthConfigured, loadAiSettings, validateAiEndpoint, invokeAiChat, parseStrictJsonContent } from './knowledge-ai.js';

export function sectionHasSubtitle(section) {
  if (!section) return false;
  if (section.hasSubtitle === false) return false;
  if (section.hasSubtitle === true) return true;
  if (Array.isArray(section.cues) && section.cues.length > 0) return true;
  if (Array.isArray(section.segments) && section.segments.length > 0) return true;
  if (Array.isArray(section.timeline) && section.timeline.length > 0 && section.mode !== 'highlight' && section.mode !== 'placeholder') return true;
  return false;
}

export const WD_TUTOR_STORAGE_KEYS = {
  qa: WD_LEGACY_STORAGE_KEYS.qa,
  quiz: WD_LEGACY_STORAGE_KEYS.quiz,
};

const wdKtutMaxMessagesPerSession = 60;
const wdKtutHistoryTurnsForPrompt = 6;
const wdKtutStyleId = 'wd-section-guide-entry-style';
export const WD_NO_SUBTITLE_TOOLTIP = '该课程没有配套字幕，无法进行 AI 解析。';
export const WD_PENDING_GUIDE_TOOLTIP = '学习该课程后自动检测字幕并生成导览。';
let wdKtutSessionSeq = 0;

export function buildTutorSectionKey(courseId, sectionId) {
  const cid = String(courseId || 'unknown').trim() || 'unknown';
  const sid = String(sectionId || 'current').trim() || 'current';
  return `${cid}::${sid}`;
}

function wdKtutNormalizeSectionChatEntry(rawEntry) {
  if (!rawEntry || typeof rawEntry !== 'object') {
    const now = Date.now();
    return {
      activeSessionId: 'default',
      updatedAt: null,
      sessions: {
        default: { id: 'default', title: '默认问答', kind: 'general', createdAt: now, updatedAt: null, messages: [] },
      },
    };
  }
  // Legacy shape: { updatedAt, messages: [...] }
  if (Array.isArray(rawEntry.messages) && !rawEntry.sessions) {
    const ts = Number(rawEntry.updatedAt) || Date.now();
    return {
      activeSessionId: 'default',
      updatedAt: rawEntry.updatedAt || null,
      sessions: {
        default: { id: 'default', title: '默认问答', kind: 'general', createdAt: ts, updatedAt: ts, messages: rawEntry.messages },
      },
    };
  }
  const rawSessions = rawEntry.sessions && typeof rawEntry.sessions === 'object' ? rawEntry.sessions : {};
  const sessions = {};
  for (const [id, sess] of Object.entries(rawSessions)) {
    if (!sess || typeof sess !== 'object') continue;
    sessions[id] = {
      id: String(sess.id || id),
      title: String(sess.title || (id === 'default' ? '默认问答' : '问答会话')),
      kind: sess.kind === 'deepdive' ? 'deepdive' : 'general',
      quizQuestionId: sess.quizQuestionId || null,
      createdAt: Number(sess.createdAt) || Date.now(),
      updatedAt: Number(sess.updatedAt) || null,
      messages: Array.isArray(sess.messages) ? sess.messages : [],
    };
  }
  if (!Object.keys(sessions).length) {
    const now = Date.now();
    sessions.default = { id: 'default', title: '默认问答', kind: 'general', createdAt: now, updatedAt: null, messages: [] };
  }
  const activeSessionId = rawEntry.activeSessionId && sessions[rawEntry.activeSessionId]
    ? rawEntry.activeSessionId
    : Object.keys(sessions)[0];
  return {
    activeSessionId,
    updatedAt: Number(rawEntry.updatedAt) || sessions[activeSessionId]?.updatedAt || null,
    sessions,
  };
}

export function loadSectionChat(win, courseId, sectionId, sessionId = null) {
  ensureStorageMigrated(win);
  const key = buildTutorSectionKey(courseId, sectionId);
  const sid = String(sectionId || 'current').trim() || 'current';
  const shard = readCourseAssetShard(win, courseId, 'qa');
  const container = wdKtutNormalizeSectionChatEntry(shard.data?.[sid]);
  const targetId = sessionId && container.sessions[sessionId] ? sessionId : container.activeSessionId;
  const session = container.sessions[targetId];
  const sessionList = Object.values(container.sessions)
    .sort((a, b) => (Number(b.updatedAt || b.createdAt) || 0) - (Number(a.updatedAt || a.createdAt) || 0));
  return {
    key,
    activeSessionId: targetId,
    session,
    sessions: sessionList,
    messages: Array.isArray(session?.messages) ? session.messages : [],
    updatedAt: session?.updatedAt || container.updatedAt || null,
  };
}

export function createSectionChatSession(win, courseId, sectionId, options = {}) {
  ensureStorageMigrated(win);
  const sid = String(sectionId || 'current').trim() || 'current';
  const shard = readCourseAssetShard(win, courseId, 'qa');
  const map = { ...(shard.data || {}) };
  const container = wdKtutNormalizeSectionChatEntry(map[sid]);
  wdKtutSessionSeq += 1;
  const kind = options.kind === 'deepdive' ? 'deepdive' : 'general';
  const now = Date.now();
  const newId = options.sessionId || `${kind === 'deepdive' ? 'dd' : 'chat'}-${now}-${wdKtutSessionSeq}`;
  const title = String(options.title || (kind === 'deepdive' ? '错题深挖会话' : `新会话 ${Object.keys(container.sessions).length + 1}`)).trim();
  const session = {
    id: newId,
    title,
    kind,
    quizQuestionId: options.quizQuestionId || null,
    createdAt: now,
    updatedAt: now,
    messages: [],
  };
  container.sessions[newId] = session;
  container.activeSessionId = newId;
  container.updatedAt = now;
  map[sid] = container;
  const writeRes = writeCourseAssetShard(win, courseId, 'qa', map);
  return { ok: Boolean(writeRes.ok), sessionId: newId, session };
}

export function switchSectionChatSession(win, courseId, sectionId, sessionId) {
  ensureStorageMigrated(win);
  const sid = String(sectionId || 'current').trim() || 'current';
  const shard = readCourseAssetShard(win, courseId, 'qa');
  const map = { ...(shard.data || {}) };
  const container = wdKtutNormalizeSectionChatEntry(map[sid]);
  if (!sessionId || !container.sessions[sessionId]) return false;
  container.activeSessionId = sessionId;
  container.updatedAt = Date.now();
  map[sid] = container;
  return Boolean(writeCourseAssetShard(win, courseId, 'qa', map).ok);
}

export function saveSectionChat(win, courseId, sectionId, messages, sessionId = null) {
  ensureStorageMigrated(win);
  const sid = String(sectionId || 'current').trim() || 'current';
  const shard = readCourseAssetShard(win, courseId, 'qa');
  const map = { ...(shard.data || {}) };
  const container = wdKtutNormalizeSectionChatEntry(map[sid]);
  const targetId = sessionId || container.activeSessionId || 'default';
  const now = Date.now();
  const trimmed = (Array.isArray(messages) ? messages : []).slice(-wdKtutMaxMessagesPerSession);
  const prevSession = container.sessions[targetId] || {
    id: targetId,
    title: targetId === 'default' ? '默认问答' : '问答会话',
    kind: targetId.startsWith('dd-') ? 'deepdive' : 'general',
    quizQuestionId: null,
    createdAt: now,
  };
  container.sessions[targetId] = { ...prevSession, updatedAt: now, messages: trimmed };
  container.activeSessionId = targetId;
  container.updatedAt = now;
  map[sid] = container;
  return Boolean(writeCourseAssetShard(win, courseId, 'qa', map).ok);
}

export function clearSectionChat(win, courseId, sectionId, sessionId = null) {
  ensureStorageMigrated(win);
  const sid = String(sectionId || 'current').trim() || 'current';
  const shard = readCourseAssetShard(win, courseId, 'qa');
  const map = { ...(shard.data || {}) };
  if (!map[sid]) return true;
  if (!sessionId || sessionId === '*') {
    delete map[sid];
  } else {
    const container = wdKtutNormalizeSectionChatEntry(map[sid]);
    if (container.sessions[sessionId]) {
      container.sessions[sessionId].messages = [];
      container.sessions[sessionId].updatedAt = Date.now();
    }
    map[sid] = container;
  }
  return Boolean(writeCourseAssetShard(win, courseId, 'qa', map).ok);
}

export function loadSectionQuiz(win, courseId, sectionId) {
  ensureStorageMigrated(win);
  const sid = String(sectionId || 'current').trim() || 'current';
  const shard = readCourseAssetShard(win, courseId, 'quiz');
  const entry = shard.data?.[sid];
  if (!entry || !Array.isArray(entry.questions) || !entry.questions.length) return null;
  return entry;
}

export function saveSectionQuiz(win, courseId, sectionId, quizRecord) {
  ensureStorageMigrated(win);
  const sid = String(sectionId || 'current').trim() || 'current';
  const shard = readCourseAssetShard(win, courseId, 'quiz');
  const map = { ...(shard.data || {}) };
  map[sid] = { ...quizRecord, updatedAt: Date.now() };
  return Boolean(writeCourseAssetShard(win, courseId, 'quiz', map).ok);
}

export function clearSectionQuiz(win, courseId, sectionId) {
  ensureStorageMigrated(win);
  const sid = String(sectionId || 'current').trim() || 'current';
  const shard = readCourseAssetShard(win, courseId, 'quiz');
  const map = { ...(shard.data || {}) };
  delete map[sid];
  return Boolean(writeCourseAssetShard(win, courseId, 'quiz', map).ok);
}

export function submitSectionQuizAttempt(win, courseId, sectionId, quizRecord, answers = {}) {
  const questions = Array.isArray(quizRecord?.questions) ? quizRecord.questions : [];
  const graded = gradeSectionQuiz(questions, answers);
  const nextAttempt = {
    answers: { ...(answers || {}) },
    submitted: true,
    submittedAt: Date.now(),
    choiceTotal: graded.choiceTotal,
    choiceCorrect: graded.choiceCorrect,
  };
  const updatedRecord = { ...quizRecord, attempt: nextAttempt };
  saveSectionQuiz(win, courseId, sectionId, updatedRecord);

  const wrongQuestions = [];
  for (const q of questions) {
    if (q.type !== 'choice') continue;
    const detail = graded.details[q.id];
    if (detail && !detail.correct) {
      wrongQuestions.push(q);
      recordWrongQuestionAsset(win, courseId, {
        sectionId,
        sectionTitle: quizRecord?.sectionTitle || '',
        questionId: q.id,
        question: q.question,
        options: q.options,
        chosenIndex: detail.chosen,
        correctIndex: q.correctIndex,
        answerLetter: q.answerLetter,
        explanation: q.explanation,
        citation: q.citation || (q.segId ? { segId: q.segId, refKey: q.refKey, seconds: q.seconds, timestamp: q.timestamp } : null),
      });
    }
  }

  const masteryStatus = graded.choiceTotal > 0
    ? (wrongQuestions.length === 0 ? 'mastered' : 'weak')
    : 'reviewed';
  updateSectionMasteryAsset(win, courseId, sectionId, {
    status: masteryStatus,
    score: graded.percent,
    wrongCount: wrongQuestions.length,
    lastQuizAt: nextAttempt.submittedAt,
  });

  return { graded, attempt: nextAttempt, wrongQuestions, quiz: updatedRecord };
}

export function buildWrongQuestionDeepDivePrompt({ question, chosenIndex = null, section = null, segmentIndex = null } = {}) {
  if (!question || typeof question !== 'object') return '';
  const segIdx = segmentIndex || (section ? buildSegmentIndex(section) : null);
  const optionsText = Array.isArray(question.options) && question.options.length
    ? question.options.join(' / ')
    : '';
  const chosenText = Number.isInteger(chosenIndex) && Array.isArray(question.options) && question.options[chosenIndex]
    ? question.options[chosenIndex]
    : '未作答';
  const correctText = question.type === 'choice'
    ? (question.options?.[question.correctIndex] || question.answerLetter || '')
    : (question.referenceAnswer || '');

  let citePart = '';
  const cite = question.citation || null;
  if (cite?.verified && cite.segId) {
    const excerpt = cite.excerpt || segIdx?.byId?.get?.(cite.segId)?.text || '';
    citePart = `引用依据：${cite.displayId || `[${cite.segId}]`}（${cite.timestamp || formatTimestamp(cite.seconds || 0)}）原字幕：「${excerpt.slice(0, 180)}」`;
  } else if (question.segId && segIdx?.byId?.has?.(question.segId)) {
    const seg = segIdx.byId.get(question.segId);
    citePart = `引用依据：[${seg.segId}]（${seg.timestamp}）原字幕：「${seg.text.slice(0, 180)}」`;
  } else if (Number.isFinite(question.seconds) && segIdx) {
    const seg = segIdx.findSegmentBySeconds(question.seconds);
    if (seg) citePart = `引用依据：[${seg.segId}]（${seg.timestamp}）原字幕：「${seg.text.slice(0, 180)}」`;
  } else if (cite && !cite.verified) {
    citePart = `引用状态：原题标注 ${cite.rawRef || '无编号'} 未通过原文核验（${cite.reason || '待核实'}），请严格依据本节原字幕编号作答`;
  }

  const parts = [
    `【错题深挖】题干：${question.question}`,
    optionsText ? `选项：${optionsText}` : '',
    question.type === 'choice' ? `我的错选：${chosenText}` : '',
    `正确答案：${correctText}`,
    question.explanation ? `题目解析：${question.explanation}` : '',
    citePart,
    '请帮我深挖这道题：1）为什么我的选择不对；2）正确答案的关键逻辑是什么；3）结合原字幕段落编号 [Sxx] 举一个易懂的例子帮助巩固。',
  ].filter(Boolean);
  return parts.join('；');
}

function wdKtutExtractQueryTerms(query) {
  const text = String(query ?? '').toLowerCase();
  const terms = new Set();
  for (const m of text.matchAll(/[a-z0-9_-]{2,}/gu)) terms.add(m[0]);
  for (const m of text.matchAll(/[\u4e00-\u9fa5]{2,}/gu)) {
    const chunk = m[0];
    if (chunk.length <= 4) terms.add(chunk);
    for (let i = 0; i < chunk.length - 1; i += 1) {
      terms.add(chunk.slice(i, i + 2));
      if (i + 3 <= chunk.length) terms.add(chunk.slice(i, i + 3));
    }
  }
  const targetMinutes = [];
  for (const m of text.matchAll(/第\s*(\d{1,3})\s*分/gu)) targetMinutes.push(Number(m[1]) * 60);
  for (const m of text.matchAll(/\b(\d{1,2}):(\d{2})\b/gu)) targetMinutes.push(Number(m[1]) * 60 + Number(m[2]));
  return { terms: [...terms], targetMinutes };
}

export function selectRelevantSectionContext(section, query = '', options = {}) {
  const maxContextChars = Number.isFinite(options.maxContextChars) ? options.maxContextChars : 7500;
  const segmentIndex = buildSegmentIndex(section, {
    sectionId: section?.sectionId || 'current',
    durationSec: section?.durationSec,
  });
  const rawSegments = segmentIndex.segments;

  const headerLines = [];
  if (section?.summary) headerLines.push(`【课节概览】${section.summary}`);
  if (Array.isArray(section?.keyPoints) && section.keyPoints.length) {
    headerLines.push(`【核心要点】${section.keyPoints.map(k => `${k.text}${k.segId ? `[${k.segId}]` : (k.timestamp ? `(${k.timestamp})` : '')}`).join('；')}`);
  }
  const outline = Array.isArray(section?.outline) && section.outline.length ? section.outline : (section?.topics || []);
  if (outline.length) {
    headerLines.push(`【知识点大纲】${outline.map(t => `${t.name}: ${(t.points || []).map(p => `${p.text}${p.segId ? `[${p.segId}]` : (p.timestamp ? `(${p.timestamp})` : '')}`).join('、')}`).join(' | ')}`);
  }
  const headerText = headerLines.join('\n').slice(0, Math.floor(maxContextChars * 0.25));
  const segBudget = Math.max(800, maxContextChars - headerText.length - 80);

  const formatted = rawSegments.map((seg, idx) => {
    const startSec = Number.isFinite(seg.startSec) ? Math.floor(seg.startSec) : Math.floor((Number(seg.startMs) || 0) / 1000);
    const ts = seg.timestamp || formatTimestamp(startSec);
    const minute = Math.floor(startSec / 60) + 1;
    const line = `[${seg.segId}] [${ts} · 约第${minute}分钟] ${String(seg.text || '').trim()}`;
    return { idx, segId: seg.segId, startSec, ts, line, textLower: String(seg.text || '').toLowerCase() };
  });

  const totalChars = formatted.reduce((sum, s) => sum + s.line.length + 1, 0);
  let chosen = formatted;
  let truncated = false;

  if (totalChars > segBudget && formatted.length > 0) {
    truncated = true;
    const { terms, targetMinutes } = wdKtutExtractQueryTerms(query);
    const scored = formatted.map(item => {
      let score = 0;
      for (const term of terms) {
        if (item.textLower.includes(term)) score += term.length >= 3 ? 4 : 1.5;
      }
      for (const targetSec of targetMinutes) {
        const dist = Math.abs(item.startSec - targetSec);
        if (dist <= 60) score += 12;
        else if (dist <= 180) score += 5;
      }
      if (item.idx === 0) score += 1;
      if (item.idx === formatted.length - 1) score += 0.5;
      return { item, score };
    });

    const hasSignal = scored.some(s => s.score > 1.5);
    const pickedIndices = new Set();
    let usedChars = 0;

    if (hasSignal) {
      scored.sort((a, b) => b.score - a.score || a.item.idx - b.item.idx);
      for (const { item } of scored) {
        const candidates = [item.idx];
        if (item.idx > 0) candidates.push(item.idx - 1);
        if (item.idx + 1 < formatted.length) candidates.push(item.idx + 1);
        for (const cIdx of candidates) {
          if (pickedIndices.has(cIdx)) continue;
          const len = formatted[cIdx].line.length + 1;
          if (usedChars + len <= segBudget) {
            pickedIndices.add(cIdx);
            usedChars += len;
          }
        }
        if (usedChars >= segBudget * 0.92) break;
      }
    } else {
      // Uniformly sample across timeline when no query keywords (e.g., quiz generation on long transcript)
      const step = Math.max(1, Math.ceil(totalChars / segBudget));
      for (let i = 0; i < formatted.length; i += step) {
        const len = formatted[i].line.length + 1;
        if (usedChars + len <= segBudget) {
          pickedIndices.add(i);
          usedChars += len;
        }
      }
      // Fill remaining budget greedily from start
      for (let i = 0; i < formatted.length && usedChars < segBudget * 0.85; i += 1) {
        if (pickedIndices.has(i)) continue;
        const len = formatted[i].line.length + 1;
        if (usedChars + len <= segBudget) { pickedIndices.add(i); usedChars += len; }
      }
    }
    chosen = [...pickedIndices].sort((a, b) => a - b).map(i => formatted[i]);
  }

  const transcriptBlock = chosen.length
    ? chosen.map(c => c.line).join('\n')
    : '（本课节暂无字幕原文，仅可依据上方标题或知识点作答）';
  const contextText = [headerText, '【带分段编号的字幕原文（引用时只写编号如 [S01]）】', transcriptBlock].filter(Boolean).join('\n\n');
  return {
    contextText,
    segmentIndex,
    totalSegments: formatted.length,
    selectedSegments: chosen.length,
    truncated,
    totalChars,
    selectedChars: chosen.reduce((sum, s) => sum + s.line.length + 1, 0),
  };
}

export function extractTimestampsFromText(text) {
  const seen = new Set();
  const out = [];
  for (const m of String(text ?? '').matchAll(/(?<!\d)(-?\d{1,2}:\d{2}(?::\d{2})?)(?!\d)/gu)) {
    const raw = m[1];
    const isNeg = raw.startsWith('-');
    const sec = isNeg ? -1 : parseTimestampToSeconds(raw);
    if (!isNeg && sec === null) continue;
    const floorSec = isNeg ? -1 : Math.floor(sec);
    const key = isNeg ? raw : String(floorSec);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      rawTime: raw,
      seconds: floorSec,
      timestamp: isNeg ? raw : formatTimestamp(floorSec),
      minuteLabel: isNeg ? '非法负时间' : `约第 ${Math.floor(floorSec / 60) + 1} 分钟`,
      note: '',
    });
  }
  return out;
}

export function normalizeAndVerifyQaCitations(rawCitations, answerText, segmentIndex, options = {}) {
  const out = [];
  const seen = new Set();
  const pushVerified = cite => {
    if (!cite) return;
    const dedupeKey = cite.verified
      ? `v:${cite.refKey || cite.segId || cite.seconds}`
      : `u:${cite.reasonCode}:${cite.rawRef || cite.segId || cite.claimedSeconds || ''}`;
    if (seen.has(dedupeKey)) return;
    seen.add(dedupeKey);
    out.push(cite);
  };

  if (Array.isArray(rawCitations)) {
    for (const c of rawCitations) {
      if (!c) continue;
      const cleanNote = typeof c === 'object'
        ? sanitizeCompleteText(c.note || c.reason || '', { maxLen: 40, allowShort: true, allowClauseSplit: true })
        : '';
      const rawObj = typeof c === 'object' ? { ...c, note: cleanNote } : c;
      const verified = verifyCitation(rawObj, segmentIndex, {
        claimText: typeof c === 'object' ? (c.note || c.reason || '') : '',
        similarityThreshold: options.similarityThreshold,
      });
      pushVerified(verified);
    }
  }

  // Inline [S01] / ［S1］ references in answerText must also pass lookup verification!
  for (const ref of extractSegmentIdsFromText(answerText)) {
    const alreadyCovered = out.some(item => item.segId === ref.segId);
    if (alreadyCovered) continue;
    const verified = verifyCitation({ segId: ref.raw, sectionId: ref.sectionId }, segmentIndex, {
      similarityThreshold: options.similarityThreshold,
    });
    pushVerified(verified);
  }

  // Legacy inline mm:ss timestamps in answerText must ALSO pass the exact same verification (never bypass)!
  for (const item of extractTimestampsFromText(answerText)) {
    const alreadyCovered = out.some(c => c.verified && (c.seconds === item.seconds || (c.segStartSec <= item.seconds && item.seconds <= c.endSec)));
    if (alreadyCovered) continue;
    const verified = verifyCitation({ time: item.rawTime }, segmentIndex, {
      similarityThreshold: options.similarityThreshold,
    });
    pushVerified(verified);
  }
  return out.slice(0, 8);
}

export function buildSectionQaMessages({ courseTitle, section, contextText, history = [], question }) {
  const system = [
    '你是网大课程的课节级学习问答助教。请严格依据下方提供的「本课节知识点与带编号字幕分段」回答学员问题。',
    '核心要求：',
    '1. 严禁凭空编造课程未讲过的内容；若字幕中未提及，请直接说明「本课节字幕未提及该内容」，不要瞎编；',
    '2. 所有出处只能引用下方字幕提供的分段编号（在文内使用 [S01]、[S02] 格式标注），严禁自行估算或编造时间点，严禁引用不存在的编号；',
    '3. 优先输出合法 JSON（无多余前后缀）：{"answer":"简明易懂的中文回答，文内只用 [S01] 形式标注出处","citations":[{"segId":"S01","quote":"对应原字幕关键词或短句(6~28字，用于核验)","note":"依据简述(<=24字)"}]}；',
    `当前课程：《${courseTitle || '当前课程'}》`,
    `当前课节：《${section?.title || '当前课节'}》`,
    '',
    contextText,
  ].join('\n');

  const trimmedHistory = (Array.isArray(history) ? history : [])
    .filter(m => m && (m.role === 'user' || m.role === 'assistant') && m.content)
    .slice(-wdKtutHistoryTurnsForPrompt)
    .map(m => ({ role: m.role, content: String(m.content).slice(0, 1200) }));

  return [
    { role: 'system', content: system },
    ...trimmedHistory,
    { role: 'user', content: String(question ?? '').trim() },
  ];
}

async function wdKtutInvokeLlm({ settings, messages, gmRequest, fetchFn, signal, timeoutMs = WD_AI_CHAT_TIMEOUT_MS }) {
  const { content, channel } = await invokeAiChat({
    settings,
    messages,
    temperature: 0.25,
    gmRequest,
    fetchFn,
    signal,
    timeoutMs,
  });
  return { content: content.trim(), channel };
}

export async function askSectionQuestion({ win, courseTitle, courseId, section, question, sessionId = null, settings, gmRequest, fetchFn, signal, maxContextChars = 7500, timeoutMs = WD_AI_CHAT_TIMEOUT_MS, similarityThreshold } = {}) {
  const qText = String(question ?? '').trim();
  if (!qText) return { ok: false, error: '请输入你想提问的内容。' };
  if (!sectionHasSubtitle(section)) {
    return {
      ok: false,
      noSubtitle: true,
      error: section?.subtitleReason || '本课无字幕：该课节没有 AI 字幕，因此无法基于字幕进行 AI 问答。',
    };
  }
  const cfg = settings || loadAiSettings(win);
  if (!hasAiAuthConfigured(cfg)) {
    return { ok: false, needsAiConfig: true, error: '需先配置 AI：请先点击「AI 配置」填写 Base URL 与 API Key。' };
  }
  try { validateAiEndpoint(cfg); } catch (err) {
    return { ok: false, needsAiConfig: true, error: `AI 配置无效（${err.message}），请检查「AI 设置」。` };
  }
  if (!cfg.model?.trim()) {
    return { ok: false, needsAiConfig: true, error: '需先配置 AI：请先在「AI 设置」中填写模型名。' };
  }

  const sectionId = section?.sectionId || 'current';
  const stored = loadSectionChat(win, courseId, sectionId, sessionId);
  const targetSessionId = sessionId || stored.activeSessionId;
  const ctx = selectRelevantSectionContext(section, qText, { maxContextChars });
  const messages = buildSectionQaMessages({
    courseTitle,
    section,
    contextText: ctx.contextText,
    history: stored.messages,
    question: qText,
  });

  try {
    const { content, channel } = await wdKtutInvokeLlm({ settings: cfg, messages, gmRequest, fetchFn, signal, timeoutMs });
    let answer = content;
    let rawCitations = [];
    try {
      const parsed = parseStrictJsonContent(content);
      if (typeof parsed.answer === 'string' && parsed.answer.trim()) {
        answer = parsed.answer.trim();
        rawCitations = parsed.citations || parsed.evidence || parsed.references || [];
      }
    } catch {
      // Graceful plain-text fallback: keep full answer text & extract/verify [Sxx] / mm:ss
    }
    const citations = normalizeAndVerifyQaCitations(rawCitations, answer, ctx.segmentIndex, { similarityThreshold });
    const nowTs = Date.now();
    const userMsg = { id: `u-${nowTs}`, role: 'user', content: qText, createdAt: nowTs };
    const assistantMsg = {
      id: `a-${nowTs + 1}`,
      role: 'assistant',
      content: answer,
      citations,
      createdAt: nowTs + 1,
      contextMeta: {
        selectedSegments: ctx.selectedSegments,
        totalSegments: ctx.totalSegments,
        truncated: ctx.truncated,
      },
    };
    const nextMessages = [...stored.messages, userMsg, assistantMsg].slice(-wdKtutMaxMessagesPerSession);
    saveSectionChat(win, courseId, sectionId, nextMessages, targetSessionId);
    return { ok: true, sessionId: targetSessionId, message: assistantMsg, messages: nextMessages, contextMeta: assistantMsg.contextMeta, channel };
  } catch (err) {
    const aborted = Boolean(err?.wdAborted || signal?.aborted);
    return { ok: false, aborted, error: aborted ? '已取消本次 AI 提问。' : `AI 提问失败：${err?.message || err}` };
  }
}

export function buildSectionQuizPrompt({ courseTitle, section, contextText }) {
  const system = [
    '你是企业培训课程出题教练。请严格根据下方本课节知识点与带分段编号 [S01]、[S02]… 的字幕原文，出 4 道高质量自测题（默认 2~3 道单选题 + 1~2 道简答题，总题数 3~5 题）。',
    '只输出合法 JSON，不要任何前言或解释。',
    'JSON Schema：',
    '{"questions":[{"type":"choice","question":"单选题干？","options":["A. 选项一","B. 选项二","C. 选项三","D. 选项四"],"correctIndex":0,"explanation":"结合依据 [S01] 说明解析","segId":"S01","quote":"对应原字幕关键词或短句(6~24字)"},{"type":"short","question":"简答题干？","referenceAnswer":"简洁参考答案要点","explanation":"结合依据 [S01] 说明解析","segId":"S01","quote":"对应原字幕关键词或短句(6~24字)"}]}',
    '规则：',
    '1. 题目必须紧扣本课节核心知识点，不得编造字幕未提及的考点；',
    '2. 每道选择题必须恰好 4 个清晰选项且 correctIndex 为 0~3 的整数；',
    '3. 每道题的出处只能引用输入字幕中存在的分段编号 segId（如 "S01"）并附原话短句 quote，在 explanation 中用 [S01] 标注依据，严禁编造不存在的编号或时间戳。',
  ].join('\n');
  const user = `课程：《${courseTitle || '当前课程'}》\n课节：《${section?.title || '当前课节'}》\n\n${contextText}`;
  return [
    { role: 'system', content: system },
    { role: 'user', content: user },
  ];
}

function wdKtutParseChoiceIndex(raw, optionsLen) {
  if (Number.isInteger(raw) && raw >= 0 && raw < optionsLen) return raw;
  const s = String(raw ?? '').trim().toUpperCase();
  if (/^\d+$/u.test(s)) {
    const n = Number(s);
    if (n >= 0 && n < optionsLen) return n;
  }
  const letter = /^[A-D]/u.exec(s);
  if (letter) {
    const idx = letter[0].charCodeAt(0) - 65;
    if (idx >= 0 && idx < optionsLen) return idx;
  }
  return 0;
}

export function normalizeQuizPaper(data, options = {}) {
  const rawList = Array.isArray(data?.questions) ? data.questions
    : Array.isArray(data?.quiz) ? data.quiz
    : Array.isArray(data?.items) ? data.items : [];
  const segmentIndex = options.segmentIndex
    || (options.section ? buildSegmentIndex(options.section) : null);
  const questions = [];
  for (const item of rawList) {
    if (!item || typeof item !== 'object') continue;
    const qText = String(item.question || item.q || item.prompt || '').trim();
    if (!qText) continue;
    const rawOpts = Array.isArray(item.options) ? item.options.map(o => String(o ?? '').trim()).filter(Boolean) : [];
    const declaredType = String(item.type || '').toLowerCase();
    const isChoice = declaredType === 'choice' || declaredType === 'single' || declaredType === 'mcq' || rawOpts.length >= 2;
    const explanation = String(item.explanation || item.analysis || item.reason || '').trim();

    // Verify citation via unified lookup table (both segId and legacy time MUST pass verification)
    let citation = null;
    let floorSec = null;
    let ts = '';
    let segId = null;
    let refKey = null;
    let citationStatus = 'none';
    const inlineIds = extractSegmentIdsFromText(explanation);
    const hasExplicitRef = Boolean(
      item.segId !== undefined && item.segId !== null && item.segId !== ''
      || item.seg_id !== undefined && item.seg_id !== null && item.seg_id !== ''
      || item.ref !== undefined && item.ref !== null && item.ref !== ''
      || item.time !== undefined && item.time !== null && item.time !== ''
      || item.timestamp !== undefined && item.timestamp !== null && item.timestamp !== ''
      || item.seconds !== undefined && item.seconds !== null && item.seconds !== ''
      || inlineIds.length > 0,
    );
    if (hasExplicitRef) {
      const refCandidate = {
        ...item,
        segId: item.segId ?? item.seg_id ?? item.ref ?? (inlineIds[0]?.raw || undefined),
      };
      if (segmentIndex) {
        const claimForCheck = `${qText} ${explanation}`;
        citation = verifyCitation(refCandidate, segmentIndex, {
          claimText: claimForCheck,
          similarityThreshold: options.similarityThreshold,
        });
        citationStatus = citation.status;
        segId = citation.segId;
        refKey = citation.refKey;
        if (citation.verified) {
          floorSec = citation.seconds;
          ts = citation.timestamp;
        }
      } else {
        const normId = normalizeSegmentId(refCandidate.segId);
        const sec = parseTimestampToSeconds(item.time ?? item.timestamp ?? item.seconds);
        segId = normId?.segId || null;
        floorSec = sec === null ? null : Math.floor(sec);
        ts = floorSec === null ? '' : formatTimestamp(floorSec);
        citationStatus = segId || floorSec !== null ? 'unverified' : 'none';
      }
    }

    if (isChoice && rawOpts.length >= 2) {
      const optionsList = rawOpts.slice(0, 4).map((opt, idx) => {
        const prefix = `${String.fromCharCode(65 + idx)}. `;
        return /^[A-D][.、:：\s]/iu.test(opt) ? opt : `${prefix}${opt}`;
      });
      const correctIndex = wdKtutParseChoiceIndex(item.correctIndex ?? item.answerIndex ?? item.answer, optionsList.length);
      questions.push({
        id: `q-${questions.length + 1}`,
        type: 'choice',
        question: qText,
        options: optionsList,
        correctIndex,
        answerLetter: String.fromCharCode(65 + correctIndex),
        explanation: explanation || `正确答案为 ${optionsList[correctIndex]}${segId ? `（参见 [${segId}]）` : (ts ? `（参见 ${ts}）` : '')}。`,
        seconds: floorSec,
        timestamp: ts,
        ...(segId ? { segId } : {}),
        ...(refKey ? { refKey } : {}),
        ...(citationStatus !== 'none' ? { citationStatus } : {}),
        ...(citation ? { citation } : {}),
      });
    } else {
      const referenceAnswer = String(item.referenceAnswer || item.answer || item.a || explanation || '').trim();
      if (!referenceAnswer) continue;
      questions.push({
        id: `q-${questions.length + 1}`,
        type: 'short',
        question: qText,
        referenceAnswer,
        explanation: explanation || (segId ? `详见依据 [${segId}]${ts ? `（${ts}）` : ''}讲解。` : (ts ? `详见视频约第 ${Math.floor(floorSec / 60) + 1} 分钟（${ts}）讲解。` : '')),
        seconds: floorSec,
        timestamp: ts,
        ...(segId ? { segId } : {}),
        ...(refKey ? { refKey } : {}),
        ...(citationStatus !== 'none' ? { citationStatus } : {}),
        ...(citation ? { citation } : {}),
      });
    }
    if (questions.length >= 5) break;
  }
  if (!questions.length) throw new Error('模型未返回有效题目列表');
  return questions;
}

export function gradeSectionQuiz(questions, answers = {}) {
  const list = Array.isArray(questions) ? questions : [];
  let choiceTotal = 0;
  let choiceCorrect = 0;
  let shortTotal = 0;
  const details = {};
  for (const q of list) {
    if (q.type === 'choice') {
      choiceTotal += 1;
      const chosen = answers[q.id];
      const validChosen = Number.isInteger(chosen) ? chosen : null;
      const isCorrect = validChosen !== null && validChosen === q.correctIndex;
      if (isCorrect) choiceCorrect += 1;
      details[q.id] = { type: 'choice', chosen: validChosen, correct: isCorrect, correctIndex: q.correctIndex };
    } else {
      shortTotal += 1;
      details[q.id] = { type: 'short', text: String(answers[q.id] ?? '').trim(), autoGraded: false };
    }
  }
  const percent = choiceTotal > 0 ? Math.round((choiceCorrect / choiceTotal) * 100) : null;
  return { choiceTotal, choiceCorrect, shortTotal, percent, details };
}

export async function generateSectionQuiz({ win, courseTitle, courseId, section, settings, forceRefresh = false, gmRequest, fetchFn, signal, maxContextChars = 7500, timeoutMs = WD_AI_CHAT_TIMEOUT_MS }) {
  const sectionId = section?.sectionId || 'current';
  if (!sectionHasSubtitle(section)) {
    return {
      ok: false,
      noSubtitle: true,
      error: section?.subtitleReason || '本课无字幕：该课节没有 AI 字幕，因此无法基于字幕用 AI 出题。',
    };
  }
  const cfg = settings || loadAiSettings(win);
  if (!forceRefresh) {
    const cached = loadSectionQuiz(win, courseId, sectionId);
    if (cached) {
      const sameBaseUrl = !cached.baseUrl || !cfg?.baseUrl || cached.baseUrl === cfg.baseUrl;
      const sameModel = !cached.model || !cfg?.model || cached.model === cfg.model;
      if (!hasAiAuthConfigured(cfg) || (sameBaseUrl && sameModel)) {
        return { ok: true, quiz: cached, fromCache: true };
      }
    }
  }
  if (!hasAiAuthConfigured(cfg)) {
    return { ok: false, needsAiConfig: true, error: '需先配置 AI：请先点击「AI 配置」填写 Base URL 与 API Key 后再使用「用 AI 出题」。' };
  }
  try { validateAiEndpoint(cfg); } catch (err) {
    return { ok: false, needsAiConfig: true, error: `AI 配置无效（${err.message}），请检查「AI 设置」。` };
  }
  if (!cfg.model?.trim()) {
    return { ok: false, needsAiConfig: true, error: '需先配置 AI：请先在「AI 设置」中填写模型名。' };
  }

  const ctx = selectRelevantSectionContext(section, '', { maxContextChars });
  if (ctx.totalSegments === 0 && !(section?.keyPoints?.length || section?.outline?.length)) {
    return { ok: false, error: '当前课节暂无可用字幕或知识点，无法出题。' };
  }
  const messages = buildSectionQuizPrompt({ courseTitle, section, contextText: ctx.contextText });
  try {
    const { content, channel } = await wdKtutInvokeLlm({ settings: cfg, messages, gmRequest, fetchFn, signal, timeoutMs });
    const parsed = parseStrictJsonContent(content);
    const questions = normalizeQuizPaper(parsed, { segmentIndex: ctx.segmentIndex });
    const quizRecord = {
      cachedAt: Date.now(),
      sectionId,
      sectionTitle: section?.title || '当前课节',
      baseUrl: cfg.baseUrl,
      model: cfg.model,
      questions,
      attempt: { answers: {}, submitted: false, submittedAt: null },
      contextMeta: { selectedSegments: ctx.selectedSegments, totalSegments: ctx.totalSegments, truncated: ctx.truncated },
    };
    saveSectionQuiz(win, courseId, sectionId, quizRecord);
    return { ok: true, quiz: quizRecord, fromCache: false, channel };
  } catch (err) {
    const aborted = Boolean(err?.wdAborted || signal?.aborted);
    return { ok: false, aborted, error: aborted ? '已取消本次 AI 出题。' : `AI 出题失败：${err?.message || err}` };
  }
}

function wdKtutNormalizeStatusLabel(raw) {
  const txt = String(raw ?? '').trim();
  if (txt === '已完成' || txt === 'completed') return 'completed';
  if (txt === '学习中' || txt === 'learning') return 'learning';
  if (txt === '未开始' || txt === 'not-started') return 'not-started';
  return 'unknown';
}

function wdKtutParseProgressNumber(value) {
  if (typeof value === 'number') return Number.isFinite(value) && value >= 0 ? value : null;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (/^\d+(?:\.\d+)?%?$/u.test(trimmed)) {
      const n = Number(trimmed.replace(/%$/u, ''));
      return Number.isFinite(n) && n >= 0 ? n : null;
    }
  }
  return null;
}

export function evaluateSectionStudyStatus({ domStatus = 'unknown', modelFinishStatus = null, progress = null, active = false, isPlaying = false } = {}) {
  const domState = wdKtutNormalizeStatusLabel(domStatus);
  const modelState = wdKtutNormalizeStatusLabel(modelFinishStatus);
  const pct = wdKtutParseProgressNumber(progress);

  // 1. Verified completed
  if (domState === 'completed') return { eligible: true, state: 'completed', reason: 'DOM 状态：已完成' };
  if (domState === 'unknown' && (modelState === 'completed' || (pct !== null && pct >= 100))) {
    return { eligible: true, state: 'completed', reason: '模型/进度状态：已完成' };
  }

  // 2. Verified learning
  if (domState === 'learning') return { eligible: true, state: 'learning', reason: 'DOM 状态：学习中' };
  if (domState === 'unknown' && (modelState === 'learning' || (pct !== null && pct > 0 && pct < 100))) {
    return { eligible: true, state: 'learning', reason: '模型/进度状态：学习中' };
  }

  // 3. Explicit not-started: only allow when this exact section is actively playing right now
  if (domState === 'not-started' || modelState === 'not-started') {
    if (active && isPlaying) return { eligible: true, state: 'learning', reason: '当前选中课节正在播放中' };
    return { eligible: false, state: 'not-started', reason: '课节未开始，不显示 AI 导览标识' };
  }

  // 4. Conservative fallback when platform status is missing / conflicting / unclear
  return { eligible: false, state: 'unknown', reason: '无法可靠判定学习状态，按保守策略不显示' };
}

export function shouldShowSectionGuide({ hasSubtitle, studyStatus } = {}) {
  const subOk = hasSubtitle === true;
  const studyOk = Boolean(studyStatus && studyStatus.eligible === true);
  return subOk && studyOk;
}

export function readSectionDomStudyStatus(dl, modelSection = null, doc = null) {
  // Exact same selector and consensus rule as adapter.js (L56-L60, L565)
  const spans = [...(dl?.querySelectorAll?.('dd .item.start.pointer > span, dd .item.continue.pointer > span') || [])];
  const texts = spans.map(el => (el?.textContent || '').trim());
  let domStatus = 'unknown';
  if (texts.length > 0 && texts.every(v => v === texts[0])) {
    domStatus = wdKtutNormalizeStatusLabel(texts[0]);
  }
  const active = Boolean(dl?.classList?.contains?.('focus'));
  let isPlaying = false;
  if (active && doc?.querySelectorAll) {
    const visibleMedia = [...doc.querySelectorAll('video,audio')].filter(el => el.isConnected && !el.hidden);
    if (visibleMedia.length === 1) {
      const m = visibleMedia[0];
      isPlaying = Boolean((!m.paused && !m.ended) || (Number.isFinite(m.currentTime) && m.currentTime > 0));
    }
  }
  const modelFinishStatus = modelSection?.finishStatus ?? null;
  const progress = modelSection?.completedRate ?? modelSection?.progress ?? null;
  return evaluateSectionStudyStatus({ domStatus, modelFinishStatus, progress, active, isPlaying });
}

function wdKtutEnsureHostGuideStyle(doc) {
  if (!doc || doc.getElementById(wdKtutStyleId)) return;
  const style = doc.createElement('style');
  style.id = wdKtutStyleId;
  style.textContent = [
    '.wd-sec-guide-wrap,.wd-course-guide-wrap{position:relative;display:inline-flex;align-items:center;vertical-align:middle;margin-left:8px;z-index:2;}',
    '.wd-sec-guide-btn,.wd-course-guide-btn{display:inline-flex;align-items:center;gap:4px;padding:2px 8px;min-height:24px;line-height:16px;font-size:11.5px;font-weight:500;font-family:-apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",system-ui,sans-serif;color:#1E3A5F;background:#FAF8F4;border:1px solid #C9BFB0;border-radius:3px;cursor:pointer;white-space:nowrap;transition:background .15s ease,border-color .15s ease,color .15s ease,transform .1s ease;}',
    '.wd-sec-guide-btn::before,.wd-course-guide-btn::before{content:"§";font-family:"Songti SC","Noto Serif SC",Georgia,serif;font-weight:700;font-size:11px;opacity:.78;}',
    '.wd-course-guide-btn[data-wd-guide-state="ai"]{color:#FAF8F4;background:#1E3A5F;border-color:#1E3A5F;}',
    '.wd-course-guide-btn[data-wd-guide-state="ai"]:hover:not(:disabled){background:#152B47;border-color:#152B47;color:#FAF8F4;}',
    '.wd-sec-guide-btn:hover:not(:disabled),.wd-course-guide-btn:hover:not(:disabled){background:#F2EFE8;border-color:#1E3A5F;color:#152B47;}',
    '.wd-sec-guide-btn:active:not(:disabled),.wd-course-guide-btn:active:not(:disabled){transform:translateY(1px);}',
    '.wd-sec-guide-btn:focus-visible,.wd-course-guide-btn:focus-visible{outline:2px solid #1E3A5F;outline-offset:2px;}',
    '.wd-sec-guide-btn:disabled,.wd-course-guide-btn:disabled{color:#787268;background:#F2EFE8;border-color:#DDD6CA;cursor:not-allowed;}',
    '.wd-sec-guide-btn:disabled::before,.wd-course-guide-btn:disabled::before{color:#787268;}',
    '@keyframes wdHostTipIn{from{opacity:0;transform:translateX(-50%) translateY(2px);}to{opacity:1;transform:translateX(-50%) translateY(0);}}',
    '.wd-guide-tooltip{display:none;position:absolute;left:50%;bottom:calc(100% + 6px);transform:translateX(-50%);padding:4px 8px;border-radius:3px;background:#1C1B19;color:#FAF8F4;font-size:11.5px;line-height:1.45;font-weight:400;white-space:nowrap;box-shadow:0 6px 16px rgba(0,0,0,.22);pointer-events:none;z-index:2147483645;}',
    '.wd-guide-tooltip::after{content:"";position:absolute;left:50%;top:100%;transform:translateX(-50%);border:4px solid transparent;border-top-color:#1C1B19;}',
    '.wd-sec-guide-wrap:hover .wd-guide-tooltip,.wd-course-guide-wrap:hover .wd-guide-tooltip{display:block;animation:wdHostTipIn .12s cubic-bezier(.22,1,.36,1) .8s both;}',
    '.wd-sec-guide-wrap:focus-within .wd-guide-tooltip,.wd-course-guide-wrap:focus-within .wd-guide-tooltip{display:block;animation:wdHostTipIn .12s cubic-bezier(.22,1,.36,1) 0s both;}',
    '@media (prefers-reduced-motion:reduce){.wd-sec-guide-btn,.wd-course-guide-btn,.wd-guide-tooltip{animation-duration:.01ms!important;transition-duration:.01ms!important;}}',
    '@media (prefers-color-scheme:dark){.wd-sec-guide-btn,.wd-course-guide-btn{color:#9AC0E6;background:#201E1B;border-color:rgba(236,232,223,.24);}.wd-sec-guide-btn:hover:not(:disabled),.wd-course-guide-btn:hover:not(:disabled){background:#282521;border-color:#9AC0E6;color:#ECE8DF;}.wd-course-guide-btn[data-wd-guide-state="ai"]{color:#FAF8F4;background:#2C507A;border-color:#2C507A;}.wd-sec-guide-btn:disabled,.wd-course-guide-btn:disabled{color:#9E968A;background:#1F1D1A;border-color:rgba(236,232,223,.18);}.wd-sec-guide-btn:disabled::before,.wd-course-guide-btn:disabled::before{color:#9E968A;}.wd-guide-tooltip{background:#2A2723;color:#ECE8DF;border:1px solid rgba(236,232,223,.2);}.wd-guide-tooltip::after{border-top-color:#2A2723;}}',
  ].join('');
  (doc.head || doc.documentElement).append(style);
}

export function mountSectionGuideButtons({ win, pageWin = win, httpGet = null, maxConcurrency = 2, onOpenSection } = {}) {
  const doc = win?.document;
  if (!doc || typeof onOpenSection !== 'function') {
    return { refresh() { return 0; }, setSubtitleStatuses() {}, flushProbes() { return Promise.resolve(); }, destroy() {} };
  }
  let destroyed = false;
  let scheduled = false;
  let lastRouteCourseId = null;
  const pendingPromises = new Set();
  const prober = createSubtitleAvailabilityProber({ win, pageWin, httpGet, maxConcurrency });

  const extractSectionId = dl => {
    const id = String(dl?.id || '');
    const pos = id.lastIndexOf('show-sections');
    if (pos < 0) return null;
    const raw = id.slice(pos + 'show-sections'.length);
    return /^[A-Za-z0-9_-]+$/u.test(raw) ? raw : null;
  };

  const stopAll = ev => {
    ev.preventDefault();
    ev.stopPropagation();
    ev.stopImmediatePropagation?.();
  };

  const ensureGuideOnDl = (dl, sectionId, { state = 'available', tooltip = '' } = {}) => {
    wdKtutEnsureHostGuideStyle(doc);
    let wrap = dl.querySelector(':scope > dd > span[data-wd-section-guide-wrap], :scope > span[data-wd-section-guide-wrap]');
    let btn = wrap?.querySelector('button[data-wd-section-guide]') || dl.querySelector(':scope > dd > button[data-wd-section-guide], :scope > button[data-wd-section-guide]');
    let tip = wrap?.querySelector('.wd-guide-tooltip') || null;
    if (!wrap) {
      wrap = doc.createElement('span');
      wrap.className = 'wd-sec-guide-wrap';
      wrap.dataset.wdSectionGuideWrap = sectionId;
      wrap.addEventListener('mousedown', stopAll);
      wrap.addEventListener('pointerdown', stopAll);
      wrap.addEventListener('click', stopAll);
      const host = dl.querySelector(':scope > dd') || dl;
      host.append(wrap);
    }
    if (!btn) {
      btn = doc.createElement('button');
      btn.type = 'button';
      btn.className = 'wd-sec-guide-btn';
      btn.textContent = 'AI 讲义';
      btn.addEventListener('mousedown', stopAll);
      btn.addEventListener('pointerdown', stopAll);
      btn.addEventListener('click', ev => {
        stopAll(ev);
        if (btn.disabled) return;
        const titleEl = dl.querySelector('.qcontent');
        const title = (titleEl?.getAttribute?.('title') || titleEl?.textContent || '').trim();
        const courseId = dl.getAttribute('data-course-id') ?? dl.getAttribute('data-courseid') ?? null;
        onOpenSection({ sectionId: btn.dataset.wdSectionGuide, title, courseId });
      });
      wrap.append(btn);
    }
    const isEnabled = state === 'available';
    wrap.dataset.wdSectionGuideWrap = sectionId;
    btn.dataset.wdSectionGuide = sectionId;
    btn.dataset.wdGuideState = state;
    btn.disabled = !isEnabled;
    btn.setAttribute('aria-disabled', String(!isEnabled));
    btn.setAttribute('aria-label', isEnabled ? '打开当前视频 AI 讲义' : (tooltip || WD_NO_SUBTITLE_TOOLTIP));
    btn.title = isEnabled ? '打开当前视频 AI 讲义（总结 / 原字幕对照 / 问答 / 自测）' : '';

    if (!isEnabled && tooltip) {
      if (!tip) {
        tip = doc.createElement('span');
        tip.className = 'wd-guide-tooltip';
        tip.setAttribute('role', 'tooltip');
        tip.dataset.wdGuideTooltip = '';
        wrap.append(tip);
      }
      if (tip.textContent !== tooltip) tip.textContent = tooltip;
    } else if (tip) {
      tip.remove();
    }
  };

  const refresh = () => {
    if (destroyed) return 0;
    const dls = [...doc.querySelectorAll('.chapter-list.chapter-all ul li dl[id*="show-sections"]')];
    if (!dls.length) return 0;
    const firstCourseId = dls[0].getAttribute('data-course-id') ?? dls[0].getAttribute('data-courseid') ?? null;
    if (lastRouteCourseId && firstCourseId && lastRouteCourseId !== firstCourseId) {
      prober.resetPending();
    }
    if (firstCourseId) lastRouteCourseId = firstCourseId;

    let eligibleMounted = 0;
    for (const dl of dls) {
      const sectionId = extractSectionId(dl);
      if (!sectionId) continue;
      const courseId = dl.getAttribute('data-course-id') ?? dl.getAttribute('data-courseid') ?? null;
      const resourceId = dl.getAttribute('data-resource-id') ?? dl.getAttribute('data-resourceid') ?? null;
      const active = dl.classList.contains('focus');
      const modInfo = prober.lookupSectionModuleInfo(courseId, sectionId, resourceId);
      const study = readSectionDomStudyStatus(dl, modInfo.matchedSection, doc);

      const cached = prober.getCached({ courseId, sectionId, resourceId, active });
      if (cached && cached.available === false) {
        ensureGuideOnDl(dl, sectionId, { state: 'no-subtitle', tooltip: WD_NO_SUBTITLE_TOOLTIP });
        continue;
      }

      // Gate 1: Unstarted / unknown shows grey disabled badge with 0 network probe!
      if (!study.eligible) {
        ensureGuideOnDl(dl, sectionId, { state: 'unstarted', tooltip: WD_PENDING_GUIDE_TOOLTIP });
        continue;
      }

      // Gate 2: Learning / completed -> check cached subtitle probe; confirmed no-subtitle renders grey disabled with exact tooltip!
      if (cached) {
        if (shouldShowSectionGuide({ hasSubtitle: cached.available, studyStatus: study })) {
          ensureGuideOnDl(dl, sectionId, { state: 'available' });
          eligibleMounted += 1;
        } else {
          ensureGuideOnDl(dl, sectionId, { state: 'no-subtitle', tooltip: WD_NO_SUBTITLE_TOOLTIP });
        }
        continue;
      }

      // While probing lazily in background, show muted disabled state until subtitle check resolves
      ensureGuideOnDl(dl, sectionId, { state: 'probing', tooltip: '正在检测本课节字幕…' });
      const probePromise = prober.probeSection({ courseId, sectionId, resourceId, active }).then(res => {
        if (destroyed || !dl.isConnected) return;
        const latestModInfo = prober.lookupSectionModuleInfo(courseId, sectionId, resourceId);
        const latestStudy = readSectionDomStudyStatus(dl, latestModInfo.matchedSection, doc);
        if (!latestStudy.eligible) {
          ensureGuideOnDl(dl, sectionId, { state: 'unstarted', tooltip: WD_PENDING_GUIDE_TOOLTIP });
        } else if (shouldShowSectionGuide({ hasSubtitle: res?.available === true, studyStatus: latestStudy })) {
          ensureGuideOnDl(dl, sectionId, { state: 'available' });
        } else {
          ensureGuideOnDl(dl, sectionId, { state: 'no-subtitle', tooltip: WD_NO_SUBTITLE_TOOLTIP });
        }
      });
      pendingPromises.add(probePromise);
      probePromise.finally(() => pendingPromises.delete(probePromise));
    }
    return eligibleMounted;
  };

  const setSubtitleStatuses = (statusMap, courseId = null) => {
    if (destroyed || !statusMap || typeof statusMap !== 'object') return;
    for (const [sid, info] of Object.entries(statusMap)) {
      if (!sid) continue;
      if (info && typeof info.hasSubtitle === 'boolean') {
        prober.setConfirmed(String(sid), info.hasSubtitle, courseId || lastRouteCourseId);
      }
    }
    refresh();
  };

  const scheduleRefresh = () => {
    if (destroyed || scheduled) return;
    scheduled = true;
    Promise.resolve().then(() => {
      scheduled = false;
      refresh();
    });
  };

  const onHashChange = () => {
    prober.resetPending();
    scheduleRefresh();
  };

  const onMediaPlay = ev => {
    if (destroyed) return;
    const target = ev?.target;
    if (target && (target.tagName === 'VIDEO' || target.tagName === 'AUDIO')) {
      scheduleRefresh();
    }
  };

  const observer = typeof win.MutationObserver === 'function'
    ? new win.MutationObserver(records => {
      if (destroyed) return;
      for (const rec of records) {
        if (rec.type === 'attributes') {
          if (rec.target?.nodeType === 1 && !rec.target.closest?.('#wangda-assistant') && rec.target.matches?.('dl[id*="show-sections"]')) {
            scheduleRefresh();
            return;
          }
          continue;
        }
        for (const node of rec.addedNodes) {
          if (node.nodeType === 1 && node.id !== wdKtutStyleId && !node.matches?.('[data-wd-section-guide],[data-wd-section-guide-wrap],[data-wd-course-guide],[data-wd-course-guide-wrap]') && !node.closest?.('#wangda-assistant,[data-wd-section-guide-wrap],[data-wd-course-guide-wrap]')) {
            scheduleRefresh();
            return;
          }
          if (node.nodeType === 3 && !node.parentElement?.closest?.('[data-wd-section-guide-wrap],[data-wd-course-guide-wrap]') && node.parentElement?.closest?.('dl[id*="show-sections"]')) {
            scheduleRefresh();
            return;
          }
        }
      }
    })
    : null;
  if (observer && doc.body) observer.observe(doc.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
  win.addEventListener?.('hashchange', onHashChange);
  doc.addEventListener?.('play', onMediaPlay, true);
  refresh();

  return {
    refresh,
    setSubtitleStatuses,
    flushProbes: async () => {
      while (pendingPromises.size > 0) {
        await Promise.allSettled([...pendingPromises]);
      }
    },
    destroy() {
      destroyed = true;
      observer?.disconnect();
      win.removeEventListener?.('hashchange', onHashChange);
      doc.removeEventListener?.('play', onMediaPlay, true);
      prober.destroy();
      for (const node of doc.querySelectorAll('[data-wd-section-guide-wrap], button[data-wd-section-guide]')) node.remove();
      if (!doc.querySelector('[data-wd-course-guide-wrap]')) doc.getElementById(wdKtutStyleId)?.remove();
    },
  };
}

export function mountSubjectCourseGuideBadges({ win, getCourseSummary, onOpenCourse } = {}) {
  const doc = win?.document;
  if (!doc || typeof getCourseSummary !== 'function' || typeof onOpenCourse !== 'function') {
    return { refresh() { return 0; }, destroy() {} };
  }
  let destroyed = false;
  let scheduled = false;

  const stopAll = ev => {
    ev.preventDefault();
    ev.stopPropagation();
    ev.stopImmediatePropagation?.();
  };

  const attr = (el, name) => el?.getAttribute?.(`data-${name}`) ?? el?.getAttribute?.(`data-${name.replace(/-/gu, '')}`) ?? null;

  const collectSubjectCards = () => {
    let hash = '';
    try { hash = String(win?.location?.hash || ''); } catch { return []; }
    if (!/^#\/study\/subject\/detail\//u.test(hash)) return [];
    const results = [];
    const seen = new Set();
    const candidates = [
      ...doc.querySelectorAll('.catalog-state-info2 .item-wrap, .catalog-state-info .item-wrap, .content.new .img.course-item'),
    ];
    for (const card of candidates) {
      if (card.closest?.('#wangda-assistant')) continue;
      const trigger = card.querySelector('[data-resource-id],[data-resourceid]') || (attr(card, 'resource-id') ? card : null);
      if (!trigger) continue;
      const courseId = attr(trigger, 'resource-id');
      const secType = attr(trigger, 'section-type');
      if (!courseId || (secType && secType !== '10') || seen.has(courseId)) continue;
      seen.add(courseId);
      const titleNode = card.querySelector('.title-row .h3, .course-name, .name, .title, h3, [title]');
      const title = (titleNode?.getAttribute?.('title') || titleNode?.textContent || '').trim();
      const mountHost = card.querySelector('.status-row, .item-bottom, .bottom, .info-bottom, .course-status') || card;
      results.push({ card, mountHost, courseId, title });
    }
    return results;
  };

  const refresh = () => {
    if (destroyed) return 0;
    const cards = collectSubjectCards();
    if (!cards.length) return 0;
    wdKtutEnsureHostGuideStyle(doc);
    let mountedCount = 0;
    for (const { mountHost, courseId, title } of cards) {
      const summary = getCourseSummary(courseId);
      const state = summary?.status === 'ai'
        ? 'ai'
        : summary?.status === 'local'
          ? 'local'
          : summary?.status === 'no-subtitle'
            ? 'no-subtitle'
            : 'pending';
      const isEnabled = state === 'ai' || state === 'local';
      const tooltip = state === 'no-subtitle'
        ? WD_NO_SUBTITLE_TOOLTIP
        : state === 'pending'
          ? WD_PENDING_GUIDE_TOOLTIP
          : '';

      let wrap = Array.from(mountHost.children || []).find(
        el => el.tagName === 'SPAN' && el.dataset?.wdCourseGuideWrap === courseId,
      ) || null;
      let btn = wrap?.querySelector('button[data-wd-course-guide]') || null;
      let tip = wrap?.querySelector('.wd-guide-tooltip') || null;
      if (!wrap) {
        wrap = doc.createElement('span');
        wrap.className = 'wd-course-guide-wrap';
        wrap.dataset.wdCourseGuideWrap = courseId;
        wrap.addEventListener('mousedown', stopAll);
        wrap.addEventListener('pointerdown', stopAll);
        wrap.addEventListener('click', stopAll);
        mountHost.append(wrap);
      }
      if (!btn) {
        btn = doc.createElement('button');
        btn.type = 'button';
        btn.className = 'wd-course-guide-btn';
        btn.addEventListener('mousedown', stopAll);
        btn.addEventListener('pointerdown', stopAll);
        btn.addEventListener('click', ev => {
          stopAll(ev);
          if (btn.disabled) return;
          onOpenCourse({ courseId, title });
        });
        wrap.append(btn);
      }
      btn.dataset.wdCourseGuide = courseId;
      btn.dataset.wdGuideState = state;
      if (btn.textContent !== 'AI 讲义') btn.textContent = 'AI 讲义';
      btn.disabled = !isEnabled;
      btn.setAttribute('aria-disabled', String(!isEnabled));
      btn.setAttribute('aria-label', isEnabled ? `回看《${title || '本课'}》AI 讲义` : tooltip);
      btn.title = isEnabled ? (state === 'ai' ? '已有 AI 精读讲义，点击直接回溯' : '已有本地讲义留底，点击直接回溯') : '';
      if (!isEnabled && tooltip) {
        if (!tip) {
          tip = doc.createElement('span');
          tip.className = 'wd-guide-tooltip';
          tip.setAttribute('role', 'tooltip');
          tip.dataset.wdGuideTooltip = '';
          wrap.append(tip);
        }
        if (tip.textContent !== tooltip) tip.textContent = tooltip;
      } else if (tip) {
        tip.remove();
      }
      mountedCount += 1;
    }
    return mountedCount;
  };

  const scheduleRefresh = () => {
    if (destroyed || scheduled) return;
    scheduled = true;
    Promise.resolve().then(() => {
      scheduled = false;
      refresh();
    });
  };

  const observer = typeof win.MutationObserver === 'function'
    ? new win.MutationObserver(records => {
      if (destroyed) return;
      for (const rec of records) {
        for (const node of rec.addedNodes) {
          if (node.nodeType === 1 && node.id !== wdKtutStyleId && !node.matches?.('[data-wd-course-guide],[data-wd-course-guide-wrap],[data-wd-section-guide],[data-wd-section-guide-wrap]') && !node.closest?.('#wangda-assistant,[data-wd-course-guide-wrap],[data-wd-section-guide-wrap]')) {
            scheduleRefresh();
            return;
          }
        }
      }
    })
    : null;
  if (observer && doc.body) observer.observe(doc.body, { childList: true, subtree: true });
  win.addEventListener?.('hashchange', scheduleRefresh);
  refresh();

  return {
    refresh,
    destroy() {
      destroyed = true;
      observer?.disconnect();
      win.removeEventListener?.('hashchange', scheduleRefresh);
      for (const node of doc.querySelectorAll('[data-wd-course-guide-wrap]')) node.remove();
      if (!doc.querySelector('[data-wd-section-guide-wrap]')) doc.getElementById(wdKtutStyleId)?.remove();
    },
  };
}
