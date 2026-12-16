import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import {
  WD_AI_STORAGE_KEYS,
  WD_AI_CHAT_TIMEOUT_MS,
  WD_AI_DEFAULT_CONCURRENCY,
  isLoopbackAiBaseUrl,
  hasAiAuthConfigured,
  resolveAiProtocol,
  buildModelsUrl,
  buildChatEndpointUrl,
  buildSectionPrompt,
  buildSectionChunkAggregationPrompt,
  redactAiSecret,
  loadAiSettings,
  saveAiSettings,
  sendAiHttpRequest,
  fetchAiModels,
  invokeAiChat,
  testAiConnection,
  summarizeCourseWithAi,
  createKnowledgeService,
  parseStrictJsonContent,
} from '../src/knowledge-ai.js';
import { askSectionQuestion, generateSectionQuiz } from '../src/knowledge-tutor.js';
import { createPanel } from '../src/panel.js';

function createPanelHarness({ gmRequest = null, fetchFn = null, gmStorage = undefined } = {}) {
  const dom = new JSDOM('<body></body>', { url: 'https://wangda.chinamobile.com/#/study/course/detail/c-ai/6' });
  const win = dom.window;
  const state = {
    status: 'paused',
    message: '已暂停',
    unavailable: false,
    window: { start: '09:00', end: '24:00' },
    tasks: [],
    activeTaskId: null,
    currentCourseId: null,
    currentSectionTitle: '',
    candidates: [],
    draft: null,
    problem: null,
  };
  const controller = {
    getState: () => structuredClone(state),
    subscribe: () => () => {},
    diagnose: () => ({ kind: 'course' }),
  };
  const pageWin = {
    videojs: {
      getPlayers: () => ({
        p1: {
          isDisposed: () => false,
          el: () => win.document.body,
          textTracks: () => [{
            kind: 'captions',
            label: '开启',
            cues: [
              { startTime: 4, endTime: 12, text: '零信任网络架构强调永不信任始终验证原则。' },
              { startTime: 14, endTime: 24, text: '微隔离通过细粒度策略缩小横向移动攻击面。' },
            ],
          }],
        },
      }),
    },
  };
  const kg = createKnowledgeService({ win, pageWin, controller, gmStorage, gmRequest, fetchFn });
  kg.mapOptions = { skipCdn: true };
  const panel = createPanel(win, controller, '0.1.0-beta.22', kg);
  panel.open();
  const root = win.document.getElementById('wangda-assistant').shadowRoot;
  root.querySelector('[data-action="panel-tab-ai"]').click();
  const flush = async (ticks = 40) => {
    for (let i = 0; i < ticks; i += 1) await Promise.resolve();
  };
  const close = () => {
    panel.destroy();
    dom.window.close();
  };
  return { dom, win, kg, panel, root, flush, close };
}

test('按 Base URL 自动识别协议并支持手动覆盖，多协议端点构建正确且不泄露 Key 到 URL', () => {
  // Auto protocol detection from Base URL (OpenAI default, Anthropic native, Gemini native + /openai fallback)
  assert.equal(resolveAiProtocol({ baseUrl: 'https://api.deepseek.com/v1' }), 'openai');
  assert.equal(resolveAiProtocol({ baseUrl: 'https://api.jarvisss.top/v1' }), 'openai');
  assert.equal(resolveAiProtocol({ baseUrl: 'https://generativelanguage.googleapis.com/v1beta' }), 'gemini');
  assert.equal(resolveAiProtocol({ baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai' }), 'openai');
  assert.equal(resolveAiProtocol({ baseUrl: 'https://api.anthropic.com/v1' }), 'anthropic');
  assert.equal(resolveAiProtocol({ baseUrl: 'https://api.anthropic.com/v1/chat/completions' }), 'openai');

  // Path suffix auto-detection for custom relay endpoints
  assert.equal(resolveAiProtocol({ baseUrl: 'https://relay.example.com/v1/messages' }), 'anthropic');
  assert.equal(resolveAiProtocol({ baseUrl: 'https://relay.example.com/v1beta/models/gemini-2.5-flash:generateContent' }), 'gemini');

  // Explicit protocol override for custom relay domains
  assert.equal(resolveAiProtocol({ protocol: 'anthropic', baseUrl: 'https://claude-relay.example.com/v1' }), 'anthropic');
  assert.equal(resolveAiProtocol({ protocol: 'gemini', baseUrl: 'https://gemini-relay.example.com/v1beta' }), 'gemini');
  assert.equal(resolveAiProtocol({ protocol: 'openai', baseUrl: 'https://api.anthropic.com/v1' }), 'openai');

  // Loopback helper for optional API Key on local models
  assert.equal(isLoopbackAiBaseUrl('http://127.0.0.1:11434/v1'), true);
  assert.equal(isLoopbackAiBaseUrl('http://127.0.1.1:11434/v1'), true);
  assert.equal(isLoopbackAiBaseUrl('http://localhost:1234/v1'), true);
  assert.equal(isLoopbackAiBaseUrl('http://api.localhost:1234/v1'), true);
  assert.equal(isLoopbackAiBaseUrl('http://100.64.0.1:8080/v1'), false);
  assert.equal(isLoopbackAiBaseUrl('http://192.168.1.20:8080/v1'), false);
  assert.equal(isLoopbackAiBaseUrl('http://gateway.local:8080/v1'), false);
  assert.equal(isLoopbackAiBaseUrl('https://api.openai.com/v1'), false);
  assert.equal(hasAiAuthConfigured({ baseUrl: 'http://100.64.0.1:8080/v1', apiKey: '' }), false);
  assert.equal(hasAiAuthConfigured({ baseUrl: 'http://100.64.0.1:8080/v1', apiKey: 'sk-private' }), true);

  // Models URL normalization
  assert.equal(buildModelsUrl('https://api.deepseek.com/v1', 'openai'), 'https://api.deepseek.com/v1/models');
  assert.equal(buildModelsUrl('https://relay.example.com/v1/chat/completions', 'openai'), 'https://relay.example.com/v1/models');
  const geminiModelsUrl = buildModelsUrl('https://generativelanguage.googleapis.com/v1beta?key=secret-should-strip', 'gemini');
  assert.equal(geminiModelsUrl, 'https://generativelanguage.googleapis.com/v1beta/models?pageSize=200');
  assert.doesNotMatch(geminiModelsUrl, /secret-should-strip/u);
  assert.equal(buildModelsUrl('https://api.anthropic.com/v1', 'anthropic'), 'https://api.anthropic.com/v1/models');
  assert.equal(buildModelsUrl('https://api.anthropic.com', 'anthropic'), 'https://api.anthropic.com/v1/models');

  // Chat endpoint normalization
  assert.equal(
    buildChatEndpointUrl('https://generativelanguage.googleapis.com/v1beta', 'gemini', 'models/gemini-2.5-flash'),
    'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent',
  );
  assert.equal(
    buildChatEndpointUrl('https://api.anthropic.com/v1', 'anthropic', 'claude-sonnet-4-20250514'),
    'https://api.anthropic.com/v1/messages',
  );

  // Secret redaction
  const redacted = redactAiSecret('Incorrect API key provided: sk-test-secret-99998888 in header', 'sk-test-secret-99998888');
  assert.doesNotMatch(redacted, /sk-test-secret-99998888/u);
  assert.match(redacted, /\[已脱敏\]/u);
});

test('fetchAiModels 覆盖 OpenAI/Gemini/Anthropic 真实端点解析、错误分类、Key 脱敏与可取消', async () => {
  // 1. OpenAI-compatible GET /models via GM_xmlhttpRequest (default priority)
  const gmCalls = [];
  const gmOk = opts => {
    gmCalls.push(opts);
    queueMicrotask(() => opts.onload({
      status: 200,
      responseText: JSON.stringify({
        data: [
          { id: 'text-embedding-3-small', owned_by: 'openai' },
          { id: 'deepseek-reasoner', owned_by: 'deepseek' },
          { id: 'deepseek-chat', owned_by: 'deepseek' },
          { id: 'deepseek-chat', owned_by: 'deepseek' },
        ],
      }),
    }));
    return { abort() {} };
  };
  const rOpenAi = await fetchAiModels(
    { baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat', apiKey: 'sk-demo-fake-key-1234', transport: 'auto' },
    { gmRequest: gmOk },
  );
  assert.equal(rOpenAi.ok, true);
  assert.equal(rOpenAi.channel, 'gm');
  assert.equal(gmCalls[0].method, 'GET');
  assert.equal(gmCalls[0].url, 'https://api.deepseek.com/v1/models');
  assert.equal(gmCalls[0].headers.Authorization, 'Bearer sk-demo-fake-key-1234');
  assert.equal(rOpenAi.models.length, 3, '应自动去重');
  assert.equal(rOpenAi.models[0].id, 'deepseek-chat', '预设默认对话模型优先排前');
  assert.equal(rOpenAi.models.at(-1).id, 'text-embedding-3-small', '非对话模型排在末尾');
  assert.equal(rOpenAi.models.at(-1).nonChat, true);

  // 2. Gemini native GET /v1beta/models with x-goog-api-key
  let geminiReq = null;
  const rGemini = await fetchAiModels(
    { provider: 'gemini', baseUrl: 'https://generativelanguage.googleapis.com/v1beta', apiKey: 'AIzaFakeGeminiKey123456', transport: 'fetch' },
    {
      fetchFn: async (url, init) => {
        geminiReq = { url, init };
        return {
          status: 200,
          text: async () => JSON.stringify({
            models: [
              { name: 'models/gemini-2.5-flash', displayName: 'Gemini 2.5 Flash', supportedGenerationMethods: ['generateContent'] },
              { name: 'models/text-embedding-004', displayName: 'Embedding', supportedGenerationMethods: ['embedContent'] },
              { name: 'models/gemini-2.5-pro', displayName: 'Gemini 2.5 Pro', supportedGenerationMethods: ['generateContent'] },
            ],
          }),
        };
      },
    },
  );
  assert.equal(rGemini.ok, true);
  assert.equal(geminiReq.url, 'https://generativelanguage.googleapis.com/v1beta/models?pageSize=200');
  assert.equal(geminiReq.init.headers['x-goog-api-key'], 'AIzaFakeGeminiKey123456');
  assert.deepEqual(rGemini.models.map(m => m.id), ['gemini-2.5-flash', 'gemini-2.5-pro']);
  assert.equal(rGemini.models[0].label, 'Gemini 2.5 Flash');

  // 3. Anthropic native GET /v1/models with x-api-key + version + browser-access header
  let anthropicReq = null;
  const rAnthropic = await fetchAiModels(
    { baseUrl: 'https://api.anthropic.com/v1', model: 'claude-sonnet-4-20250514', apiKey: 'sk-ant-fake-123456', transport: 'fetch' },
    {
      fetchFn: async (url, init) => {
        anthropicReq = { url, init };
        return {
          status: 200,
          text: async () => JSON.stringify({
            data: [
              { id: 'claude-3-5-haiku-20241022', display_name: 'Claude 3.5 Haiku' },
              { id: 'claude-sonnet-4-20250514', display_name: 'Claude Sonnet 4' },
            ],
          }),
        };
      },
    },
  );
  assert.equal(rAnthropic.ok, true);
  assert.equal(anthropicReq.url, 'https://api.anthropic.com/v1/models');
  assert.equal(anthropicReq.init.headers['x-api-key'], 'sk-ant-fake-123456');
  assert.equal(anthropicReq.init.headers['anthropic-version'], '2023-06-01');
  assert.equal(anthropicReq.init.headers['anthropic-dangerous-direct-browser-access'], 'true');
  assert.equal(rAnthropic.models[0].id, 'claude-sonnet-4-20250514');

  // 4. Error classification: 401 (with secret redaction), 403, 404, 429, Gemini 400 invalid key, CORS/network
  const secretKey = 'sk-must-never-leak-987654';
  const r401 = await fetchAiModels(
    { provider: 'openai', baseUrl: 'https://api.openai.com/v1', apiKey: secretKey, transport: 'fetch' },
    { fetchFn: async () => ({ status: 401, text: async () => JSON.stringify({ error: { message: `Incorrect API key provided: ${secretKey}` } }) }) },
  );
  assert.equal(r401.ok, false);
  assert.equal(r401.category, 'invalid_key');
  assert.equal(r401.statusCode, 401);
  assert.doesNotMatch(r401.message, /sk-must-never-leak-987654/u, '错误提示绝不能泄露明文 Key');

  const r403 = await fetchAiModels(
    { provider: 'openai', baseUrl: 'https://api.openai.com/v1', apiKey: 'sk-test-403', transport: 'fetch' },
    { fetchFn: async () => ({ status: 403, text: async () => '{"error":{"message":"permission denied"}}' }) },
  );
  assert.equal(r403.category, 'invalid_key');
  assert.equal(r403.statusCode, 403);
  assert.match(r403.message, /无权限|403/u);

  const r404 = await fetchAiModels(
    { provider: 'custom', baseUrl: 'https://relay.example.com/wrong', apiKey: 'sk-test-404', transport: 'fetch' },
    { fetchFn: async () => ({ status: 404, text: async () => '{"error":{"message":"Not Found"}}' }) },
  );
  assert.equal(r404.category, 'endpoint_not_found');
  assert.equal(r404.statusCode, 404);
  assert.match(r404.hint, /Base URL|手动填写/u);

  const r429 = await fetchAiModels(
    { provider: 'deepseek', baseUrl: 'https://api.deepseek.com/v1', apiKey: 'sk-test-429', transport: 'fetch' },
    { fetchFn: async () => ({ status: 429, text: async () => '{"error":{"message":"Rate limit reached"}}' }) },
  );
  assert.equal(r429.category, 'rate_limited');
  assert.equal(r429.statusCode, 429);

  const rGeminiBadKey = await fetchAiModels(
    { provider: 'gemini', baseUrl: 'https://generativelanguage.googleapis.com/v1beta', apiKey: 'bad-gemini-key', transport: 'fetch' },
    { fetchFn: async () => ({ status: 400, text: async () => JSON.stringify({ error: { code: 400, message: 'API key not valid. Please pass a valid API key.', status: 'INVALID_ARGUMENT' } }) }) },
  );
  assert.equal(rGeminiBadKey.category, 'invalid_key');
  assert.equal(rGeminiBadKey.label, 'Key 无效');

  const rCors = await fetchAiModels(
    { provider: 'zhipu', baseUrl: 'https://open.bigmodel.cn/api/paas/v4', apiKey: 'sk-zhipu', transport: 'fetch' },
    { fetchFn: async () => { throw new TypeError('Failed to fetch'); } },
  );
  assert.equal(rCors.category, 'network_error');
  assert.equal(rCors.isCorsLikely, true);
  assert.match(rCors.message, /CORS|CSP/u);

  // 5. Cancellation via AbortController aborts underlying GM handle
  let gmAborted = false;
  const ac = new AbortController();
  const pending = fetchAiModels(
    { provider: 'deepseek', baseUrl: 'https://api.deepseek.com/v1', apiKey: 'sk-cancel', transport: 'gm' },
    {
      signal: ac.signal,
      gmRequest: () => ({ abort() { gmAborted = true; } }),
    },
  );
  ac.abort();
  const rCancelled = await pending;
  assert.equal(gmAborted, true);
  assert.equal(rCancelled.ok, false);
  assert.equal(rCancelled.aborted, true);
  assert.equal(rCancelled.category, 'aborted');
});

test('testAiConnection 覆盖极小请求、五类结果分类、耗时、多协议与未选模型退化说明', async () => {
  // 1. OpenAI minimal 1-token chat success
  let sentBody = null;
  const okOpenAi = await testAiConnection(
    { provider: 'deepseek', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat', apiKey: 'sk-ok', transport: 'fetch' },
    {
      fetchFn: async (_url, init) => {
        sentBody = JSON.parse(init.body);
        return { status: 200, text: async () => JSON.stringify({ choices: [{ message: { content: 'ok' } }] }) };
      },
    },
  );
  assert.equal(okOpenAi.ok, true);
  assert.equal(okOpenAi.category, 'ok');
  assert.equal(okOpenAi.statusLabel, '可用');
  assert.equal(okOpenAi.model, 'deepseek-chat');
  assert.ok(okOpenAi.latencyMs >= 1);
  assert.equal(sentBody.max_tokens, 1);

  // 2. Reasoning model 400 fallback to max_completion_tokens
  let attempts = 0;
  const okReasoning = await testAiConnection(
    { provider: 'openai', baseUrl: 'https://api.openai.com/v1', model: 'o3-mini', apiKey: 'sk-o3', transport: 'fetch' },
    {
      fetchFn: async (_url, init) => {
        attempts += 1;
        const body = JSON.parse(init.body);
        if (attempts === 1) {
          assert.equal(body.max_tokens, 1);
          return { status: 400, text: async () => '{"error":{"message":"Unsupported parameter: max_tokens is not supported with this model. Use max_completion_tokens instead."}}' };
        }
        assert.equal(body.max_completion_tokens, 16);
        assert.equal('temperature' in body, false);
        return { status: 200, text: async () => JSON.stringify({ choices: [{ message: { content: 'hi' } }] }) };
      },
    },
  );
  assert.equal(okReasoning.ok, true);
  assert.equal(attempts, 2);

  // 3. Gemini native & Anthropic native minimal test
  let geminiTestUrl = '';
  const okGemini = await testAiConnection(
    { provider: 'gemini', baseUrl: 'https://generativelanguage.googleapis.com/v1beta', model: 'gemini-2.5-flash', apiKey: 'g-key', transport: 'fetch' },
    {
      fetchFn: async (url, init) => {
        geminiTestUrl = url;
        const b = JSON.parse(init.body);
        assert.equal(b.generationConfig.maxOutputTokens, 1);
        return { status: 200, text: async () => JSON.stringify({ candidates: [{ content: { parts: [{ text: 'hi' }] } }] }) };
      },
    },
  );
  assert.equal(okGemini.ok, true);
  assert.match(geminiTestUrl, /\/models\/gemini-2\.5-flash:generateContent$/u);

  let anthropicTestBody = null;
  const okAnthropic = await testAiConnection(
    { provider: 'anthropic', baseUrl: 'https://api.anthropic.com/v1', model: 'claude-sonnet-4-20250514', apiKey: 'a-key', transport: 'fetch' },
    {
      fetchFn: async (url, init) => {
        assert.equal(url, 'https://api.anthropic.com/v1/messages');
        anthropicTestBody = JSON.parse(init.body);
        return { status: 200, text: async () => JSON.stringify({ content: [{ type: 'text', text: 'hi' }] }) };
      },
    },
  );
  assert.equal(okAnthropic.ok, true);
  assert.equal(anthropicTestBody.max_tokens, 1);

  // 4. Five failure buckets: invalid_key, model_not_found, rate_limited, network_error
  const badKey = await testAiConnection(
    { provider: 'deepseek', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat', apiKey: 'sk-bad', transport: 'fetch' },
    { fetchFn: async () => ({ status: 401, text: async () => '{"error":{"message":"invalid api key"}}' }) },
  );
  assert.equal(badKey.ok, false);
  assert.equal(badKey.category, 'invalid_key');
  assert.equal(badKey.statusLabel, 'Key 无效');

  const missingModel = await testAiConnection(
    { provider: 'deepseek', baseUrl: 'https://api.deepseek.com/v1', model: 'non-existent-model', apiKey: 'sk-ok', transport: 'fetch' },
    { fetchFn: async () => ({ status: 404, text: async () => '{"error":{"message":"The model non-existent-model does not exist","code":"model_not_found"}}' }) },
  );
  assert.equal(missingModel.ok, false);
  assert.equal(missingModel.category, 'model_not_found');
  assert.equal(missingModel.statusLabel, '模型不存在');

  const rateLimited = await testAiConnection(
    { provider: 'deepseek', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat', apiKey: 'sk-ok', transport: 'fetch' },
    { fetchFn: async () => ({ status: 429, text: async () => '{"error":{"message":"Too many requests"}}' }) },
  );
  assert.equal(rateLimited.ok, false);
  assert.equal(rateLimited.category, 'rate_limited');
  assert.equal(rateLimited.statusLabel, '限流');

  const netErr = await testAiConnection(
    { provider: 'zhipu', baseUrl: 'https://open.bigmodel.cn/api/paas/v4', model: 'glm-4-flash', apiKey: 'sk-ok', transport: 'fetch' },
    { fetchFn: async () => { throw new TypeError('Failed to fetch'); } },
  );
  assert.equal(netErr.ok, false);
  assert.equal(netErr.category, 'network_error');
  assert.equal(netErr.statusLabel, '网络不通');

  // 5. No model selected -> graceful degradation to endpoint + key check with explicit testedWhat / notTestedWhat
  const degraded = await testAiConnection(
    { provider: 'openrouter', baseUrl: 'https://openrouter.ai/api/v1', model: '', apiKey: 'sk-or', transport: 'fetch' },
    {
      fetchFn: async url => {
        assert.equal(url, 'https://openrouter.ai/api/v1/models');
        return { status: 200, text: async () => JSON.stringify({ data: [{ id: 'openai/gpt-4o-mini' }] }) };
      },
    },
  );
  assert.equal(degraded.ok, true);
  assert.equal(degraded.degradedScope, true);
  assert.equal(degraded.testedScope, 'endpoint');
  assert.match(degraded.testedWhat, /公开|模型列表/u);
  assert.match(degraded.notTestedWhat, /未测试|尚未选择模型/u);
});

test('设置页 AI 面板交互：Base URL 自动识别协议、眼睛显隐、获取模型可搜索下拉、失败降级手动输入、测试连接状态流转与旧模型平滑兼容', async () => {
  let mode = 'models-ok';
  let slowCancelTriggered = false;
  const fakeFetch = async (url, init) => {
    if (mode === 'slow') {
      return new Promise((_resolve, reject) => {
        init.signal?.addEventListener('abort', () => {
          slowCancelTriggered = true;
          reject(new Error('aborted'));
        });
      });
    }
    if (mode === '401') return { status: 401, text: async () => '{"error":{"message":"Invalid API key"}}' };
    if (mode === '404') return { status: 404, text: async () => '{"error":{"message":"Not Found"}}' };
    if (mode === 'network') throw new TypeError('Failed to fetch');
    if (url.endsWith('/models')) {
      return {
        status: 200,
        text: async () => JSON.stringify({
          data: [
            { id: 'deepseek-chat' },
            { id: 'deepseek-reasoner' },
            { id: 'qwen-max' },
          ],
        }),
      };
    }
    if (mode === 'test-model-404') {
      return { status: 404, text: async () => '{"error":{"message":"model does not exist","code":"model_not_found"}}' };
    }
    return { status: 200, text: async () => JSON.stringify({ choices: [{ message: { content: 'hi' } }] }) };
  };

  const h = createPanelHarness({ fetchFn: fakeFetch });
  try {
    const { win, root, flush } = h;
    // Strict shadowRoot constraints: only brand logo SVG (no icon/mindmap SVG), no <textarea>, all buttons type=button
    assert.equal(root.querySelector('svg:not([data-cmdi-logo])'), null);
    assert.equal(root.querySelector('textarea'), null);
    assert.ok([...root.querySelectorAll('button')].every(b => b.type === 'button'));

    // 1. Direct Base URL + API Key form (no Provider dropdown or CORS card)
    assert.equal(root.querySelector('[name="ai-provider"]'), null);
    assert.equal(root.querySelector('[data-ai-cors-card]'), null);
    const urlInput = root.querySelector('[name="ai-base-url"]');
    const protoSel = root.querySelector('[name="ai-protocol"]');
    const protoChip = root.querySelector('[data-ai-proto-chip]');
    const modelInput = root.querySelector('[name="ai-model"]');
    const keyInput = root.querySelector('[name="ai-api-key"]');
    assert.equal(root.querySelector('[data-ai-advanced]').contains(urlInput), false, 'Base URL 应直接置顶显示而非收在高级选项内');

    // Password eye toggle works without any SVG
    const toggleKeyBtn = root.querySelector('[data-action="ai-toggle-key"]');
    assert.equal(keyInput.type, 'password');
    assert.equal(toggleKeyBtn.dataset.visible, 'false');
    toggleKeyBtn.click();
    assert.equal(keyInput.type, 'text');
    assert.equal(toggleKeyBtn.dataset.visible, 'true');
    toggleKeyBtn.click();
    assert.equal(keyInput.type, 'password');
    assert.equal(root.querySelector('svg:not([data-cmdi-logo])'), null);

    // Base URL auto-detects protocol & validates malformed URL inline
    urlInput.value = 'https://api.anthropic.com/v1';
    urlInput.dispatchEvent(new win.Event('input', { bubbles: true }));
    assert.equal(protoChip.textContent, 'Anthropic 原生');

    urlInput.value = 'https://generativelanguage.googleapis.com/v1beta';
    urlInput.dispatchEvent(new win.Event('input', { bubbles: true }));
    assert.equal(protoChip.textContent, 'Gemini 原生');

    urlInput.value = 'http://insecure.example.com/v1';
    urlInput.dispatchEvent(new win.Event('input', { bubbles: true }));
    assert.equal(root.querySelector('[data-ai-base-url-error]').hidden, false);

    // Explicit protocol override in Advanced fold works on custom relay URLs
    urlInput.value = 'https://relay.example.com/v1';
    urlInput.dispatchEvent(new win.Event('input', { bubbles: true }));
    assert.equal(protoChip.textContent, 'OpenAI 兼容');
    protoSel.value = 'anthropic';
    protoSel.dispatchEvent(new win.Event('change', { bubbles: true }));
    assert.equal(protoChip.textContent, 'Anthropic 原生');
    protoSel.value = 'auto';
    protoSel.dispatchEvent(new win.Event('change', { bubbles: true }));
    assert.equal(protoChip.textContent, 'OpenAI 兼容');

    // Set DeepSeek URL + Key + fetch transport for model picker & connection tests
    urlInput.value = 'https://api.deepseek.com/v1';
    urlInput.dispatchEvent(new win.Event('change', { bubbles: true }));
    keyInput.value = 'sk-ui-valid';
    keyInput.dispatchEvent(new win.Event('change', { bubbles: true }));
    root.querySelector('[name="ai-transport"]').value = 'fetch';
    root.querySelector('[name="ai-transport"]').dispatchEvent(new win.Event('change', { bubbles: true }));

    // 2. Fetch models -> cancel while loading
    mode = 'slow';
    const fetchBtn = root.querySelector('[data-action="ai-fetch-models"]');
    const cancelFetchBtn = root.querySelector('[data-action="ai-fetch-models-cancel"]');
    fetchBtn.click();
    await flush(5);
    assert.equal(fetchBtn.disabled, true);
    assert.equal(cancelFetchBtn.hidden, false);
    cancelFetchBtn.click();
    await flush(30);
    assert.equal(slowCancelTriggered, true);
    assert.equal(fetchBtn.disabled, false);
    assert.equal(cancelFetchBtn.hidden, true);
    assert.match(root.querySelector('[data-ai-models-feedback]').textContent, /已取消/u);

    // 3. Fetch models success -> searchable dropdown opens -> filter & pick -> persists immediately
    mode = 'models-ok';
    fetchBtn.click();
    await flush(40);
    const dropdown = root.querySelector('[data-ai-model-dropdown]');
    assert.equal(dropdown.hidden, false);
    const search = root.querySelector('[data-ai-model-search]');
    search.value = 'reasoner';
    search.dispatchEvent(new win.Event('input', { bubbles: true }));
    const visibleOpts = [...root.querySelectorAll('.ai-model-option')];
    assert.equal(visibleOpts.length, 1);
    assert.equal(visibleOpts[0].dataset.modelId, 'deepseek-reasoner');
    visibleOpts[0].click();
    assert.equal(modelInput.value, 'deepseek-reasoner');
    assert.equal(dropdown.hidden, true);
    assert.equal(loadAiSettings(win).model, 'deepseek-reasoner', '点选下拉模型后应立即同步保存');

    // 4. Test connection -> OK badge + latency + model name
    const testBtn = root.querySelector('[data-action="ai-test-connection"]');
    testBtn.click();
    await flush(40);
    assert.equal(root.querySelector('[data-ai-status-pill]').dataset.status, 'ok');
    assert.equal(root.querySelector('[data-ai-test-badge]').dataset.status, 'ok');
    assert.match(root.querySelector('[data-ai-test-result]').textContent, /可用.*deepseek-reasoner.*ms/su);

    // 5. Fetch models failure (401 / 404 / network) -> clear message + fallback manual input works
    for (const [m, expectRe] of [['401', /401|Key 无效/u], ['404', /404|路径/u], ['network', /CORS|CSP|网络/u]]) {
      mode = m;
      fetchBtn.click();
      await flush(40);
      const fb = root.querySelector('[data-ai-models-feedback]');
      assert.equal(fb.hidden, false);
      assert.match(fb.textContent, expectRe);
      const manualFallbackBtn = fb.querySelector('[data-action="ai-manual-fallback"]');
      assert.ok(manualFallbackBtn, '失败时应提供一键手动填写降级按钮');
      manualFallbackBtn.click();
      modelInput.value = `manual-${m}`;
      modelInput.dispatchEvent(new win.Event('change', { bubbles: true }));
      assert.equal(loadAiSettings(win).model, `manual-${m}`);
    }

    // 6. Test connection failure -> error badge + categorized reason
    mode = 'test-model-404';
    testBtn.click();
    await flush(40);
    assert.equal(root.querySelector('[data-ai-status-pill]').dataset.status, 'error');
    assert.match(root.querySelector('[data-ai-test-result]').textContent, /模型不存在/u);
    assert.ok([...root.querySelectorAll('button')].every(b => b.type === 'button'));
  } finally {
    h.close();
  }
});

test('旧手填模型名平滑回显并可直接测试连接，无需强制重选', async () => {
  const testedModels = [];
  const h = createPanelHarness({
    fetchFn: async (_url, init) => {
      const body = JSON.parse(init.body);
      testedModels.push(body.model);
      return { status: 200, text: async () => JSON.stringify({ choices: [{ message: { content: 'ok' } }] }) };
    },
  });
  try {
    const { win, root, flush } = h;
    // Simulate pre-existing saved legacy config before panel loads
    h.panel.destroy();
    saveAiSettings(win, {
      provider: 'custom',
      baseUrl: 'https://legacy-relay.example.com/v1',
      model: 'my-old-custom-model-2025',
      apiKey: 'sk-old-user-key',
      transport: 'fetch',
    });
    const p2 = createPanel(win, { getState: () => ({ status: 'paused', message: '', unavailable: false, window: { start: '09:00', end: '24:00' }, tasks: [], activeTaskId: null, currentCourseId: null, currentSectionTitle: '', candidates: [], draft: null, problem: null }), subscribe: () => () => {}, diagnose: () => ({}) }, '0.1.0-beta.22', h.kg);
    p2.open();
    const r2 = win.document.getElementById('wangda-assistant').shadowRoot;
    r2.querySelector('[data-action="panel-tab-ai"]').click();
    assert.equal(r2.querySelector('[name="ai-model"]').value, 'my-old-custom-model-2025');
    r2.querySelector('[data-action="ai-test-connection"]').click();
    await flush(40);
    assert.deepEqual(testedModels, ['my-old-custom-model-2025']);
    assert.equal(r2.querySelector('[data-ai-test-badge]').dataset.status, 'ok');
    p2.destroy();
  } finally {
    h.dom.window.close();
  }
});

test('全链路打通：设置页切换模型/Provider/Key 后，导览、问答、出题与强引用核验立即使用新配置与新协议', async () => {
  const requests = [];
  const gmMap = new Map();
  const gmStorage = {
    get: (k, def) => (gmMap.has(k) ? gmMap.get(k) : def),
    set: (k, v) => { gmMap.set(k, v); },
  };
  const fakeFetch = async (url, init) => {
    const body = init.body ? JSON.parse(init.body) : null;
    requests.push({ url, headers: init.headers, body });
    const isAnthropic = url.includes('/messages');
    const wrap = jsonObj => isAnthropic
      ? JSON.stringify({ content: [{ type: 'text', text: JSON.stringify(jsonObj) }] })
      : JSON.stringify({ choices: [{ message: { content: JSON.stringify(jsonObj) } }] });
    const textBlob = JSON.stringify(body || {});
    if (textBlob.includes('出 4 道高质量自测题')) {
      return {
        status: 200,
        text: async () => wrap({
          questions: [{
            type: 'choice',
            question: '零信任网络架构的核心原则是什么？',
            options: ['A. 永不信任始终验证', 'B. 内网默认可信', 'C. 仅边界防护', 'D. 关闭认证'],
            correctIndex: 0,
            explanation: '依据 [S01] 说明，零信任强调永不信任始终验证。',
            segId: 'S01',
            quote: '零信任网络架构强调永不信任始终验证原则',
          }],
        }),
      };
    }
    if (textBlob.includes('课节级学习问答助教')) {
      return {
        status: 200,
        text: async () => wrap({
          answer: '零信任网络架构核心在于永不信任始终验证 [S01]。',
          citations: [{ segId: 'S01', quote: '零信任网络架构强调永不信任始终验证原则', note: '零信任定义' }],
        }),
      };
    }
    return {
      status: 200,
      text: async () => wrap({
        summary: '本节介绍零信任永不信任始终验证与微隔离策略。',
        keyPoints: [
          { text: '零信任网络架构强调永不信任始终验证原则。', segId: 'S01', quote: '零信任网络架构强调永不信任始终验证原则' },
          { text: '微隔离通过细粒度策略缩小横向移动攻击面。', segId: 'S02', quote: '微隔离通过细粒度策略缩小横向移动攻击面' },
        ],
        outline: [{ name: '零信任核心', points: [{ text: '永不信任始终验证原则。', segId: 'S01', quote: '零信任网络架构强调永不信任始终验证原则' }] }],
        quiz: [],
        glossary: [],
      }),
    };
  };

  const h = createPanelHarness({ fetchFn: fakeFetch, gmStorage });
  try {
    const { win, kg, root } = h;
    // Step 1: Save initial DeepSeek config & run guide + quiz (populates cache with deepseek-chat)
    kg.saveSettings({
      provider: 'deepseek',
      baseUrl: 'https://api.deepseek.com/v1',
      model: 'deepseek-chat',
      apiKey: 'sk-old-deepseek',
      transport: 'fetch',
    });
    const firstGuide = await kg.analyze({ scope: 'section', useAi: true });
    assert.equal(firstGuide.usedAi, true);
    assert.equal(firstGuide.fromCache, false);
    assert.equal(requests.at(-1).url, 'https://api.deepseek.com/v1/chat/completions');
    assert.equal(requests.at(-1).body.model, 'deepseek-chat');

    const sec = firstGuide.tree.sections[0];
    const firstQuiz = await generateSectionQuiz({
      win,
      courseTitle: '安全课',
      courseId: 'c-ai',
      section: sec,
      settings: kg.getSettings(),
      fetchFn: fakeFetch,
    });
    assert.equal(firstQuiz.ok, true);
    assert.equal(firstQuiz.fromCache, false);
    assert.equal(requests.at(-1).body.model, 'deepseek-chat');

    // Step 2: Change Base URL + model + Key in settings UI to Anthropic Claude (protocol auto-detected)
    const urlInput = root.querySelector('[name="ai-base-url"]');
    urlInput.value = 'https://api.anthropic.com/v1';
    urlInput.dispatchEvent(new win.Event('change', { bubbles: true }));
    const keyInput = root.querySelector('[name="ai-api-key"]');
    keyInput.value = 'sk-ant-new-key';
    keyInput.dispatchEvent(new win.Event('change', { bubbles: true }));
    const modelInput = root.querySelector('[name="ai-model"]');
    modelInput.value = 'claude-sonnet-4-20250514';
    modelInput.dispatchEvent(new win.Event('change', { bubbles: true }));

    // Verify all 3 consumers + citation verification immediately switch to Anthropic & new key/model (NOT stale cache!)
    const nextGuide = await kg.analyze({ scope: 'section', useAi: true });
    assert.equal(nextGuide.usedAi, true);
    assert.equal(nextGuide.fromCache, false, '模型切换后主动 AI 导览不得命中旧模型缓存');
    assert.equal(requests.at(-1).url, 'https://api.anthropic.com/v1/messages');
    assert.equal(requests.at(-1).headers['x-api-key'], 'sk-ant-new-key');
    assert.equal(requests.at(-1).body.model, 'claude-sonnet-4-20250514');
    // Strong citation verification works seamlessly on Anthropic output
    assert.equal(nextGuide.tree.sections[0].keyPoints[0].citationStatus, 'verified');
    assert.equal(nextGuide.tree.sections[0].keyPoints[0].segId, 'S01');

    const qaRes = await askSectionQuestion({
      win,
      courseTitle: '安全课',
      courseId: 'c-ai',
      section: nextGuide.tree.sections[0],
      question: '零信任核心原则是什么？',
      settings: kg.getSettings(),
      fetchFn: fakeFetch,
    });
    assert.equal(qaRes.ok, true);
    assert.equal(requests.at(-1).url, 'https://api.anthropic.com/v1/messages');
    assert.equal(requests.at(-1).body.model, 'claude-sonnet-4-20250514');
    assert.equal(qaRes.message.citations[0].verified, true);
    assert.equal(qaRes.message.citations[0].segId, 'S01');

    const nextQuiz = await generateSectionQuiz({
      win,
      courseTitle: '安全课',
      courseId: 'c-ai',
      section: nextGuide.tree.sections[0],
      settings: kg.getSettings(),
      fetchFn: fakeFetch,
    });
    assert.equal(nextQuiz.ok, true);
    assert.equal(nextQuiz.fromCache, false, '模型切换后出题不得返回旧模型缓存');
    assert.equal(requests.at(-1).url, 'https://api.anthropic.com/v1/messages');
    assert.equal(requests.at(-1).body.model, 'claude-sonnet-4-20250514');
    assert.equal(nextQuiz.quiz.model, 'claude-sonnet-4-20250514');
    assert.equal(nextQuiz.quiz.questions[0].citationStatus, 'verified');
  } finally {
    h.close();
  }
});


test('网络异常不暴露密钥，短密钥响应也脱敏，已取消的 fetch 不发请求', async () => {
  const key = 'abc';
  const settings = { provider: 'deepseek', baseUrl: 'https://api.deepseek.com/v1', model: 'test', apiKey: key, transport: 'gm' };
  const gmRequest = options => { options.onerror({ error: `x-api-key: ${key}` }); };
  const list = await fetchAiModels(settings, { gmRequest });
  assert.ok(!JSON.stringify(list).includes(key));
  await assert.rejects(invokeAiChat({ settings, messages: [], gmRequest }), err => !err.message.includes(key));
  const http = await fetchAiModels(settings, { gmRequest: options => options.onload({ status: 401, responseText: JSON.stringify({ error: { message: key } }) }) });
  assert.ok(!JSON.stringify(http).includes(key));
  const win = new JSDOM('', { url: 'https://example.com' }).window;
  const storage = { get: () => undefined, set: (name, value) => { if (value === key) throw new Error(`failed ${key}`); } };
  const saved = saveAiSettings(win, settings, { gmStorage: storage });
  assert.equal(saved.ok, false); assert.ok(!saved.error.includes(key)); win.close();
  const abort = new AbortController(); abort.abort(); let called = false;
  const result = await fetchAiModels({ ...settings, transport: 'fetch' }, { signal: abort.signal, fetchFn: () => { called = true; } });
  assert.equal(result.aborted, true); assert.equal(called, false);
});


test('模型列表在配置变化后清空，迟到响应不能覆盖新配置', async () => {
  let resolveFetch;
  const h = createPanelHarness({ fetchFn: () => new Promise(resolve => { resolveFetch = resolve; }) });
  try {
    const { root, win, flush } = h;
    const url = root.querySelector('[name="ai-base-url"]'); url.value = 'https://first.example/v1'; url.dispatchEvent(new win.Event('input'));
    const key = root.querySelector('[name="ai-api-key"]'); key.value = 'test-key'; key.dispatchEvent(new win.Event('input'));
    const transport = root.querySelector('[name="ai-transport"]'); transport.value = 'fetch'; transport.dispatchEvent(new win.Event('change'));
    const fetchBtn = root.querySelector('[data-action="ai-fetch-models"]'); fetchBtn.click(); await flush();
    url.value = 'https://other.example/v1'; url.dispatchEvent(new win.Event('input'));
    resolveFetch({ status: 200, text: async () => JSON.stringify({ data: [{ id: 'old-model' }] }) }); await flush();
    assert.equal(root.querySelector('[data-ai-model-dropdown]').hidden, true);
    assert.doesNotMatch(root.querySelector('[data-ai-model-list]').textContent, /old-model/u);
  } finally { h.close(); }
});

test('长对话请求默认走 180s + SSE 流式，过滤思考片段，超时后不再重复回退 fetch', async () => {
  assert.equal(WD_AI_CHAT_TIMEOUT_MS, 180000);

  // 1. OpenAI-compatible SSE stream with reasoning_content + <think> + JSON chunks
  let capturedGmOpts = null;
  const openaiSse = [
    'data: {"choices":[{"delta":{"reasoning_content":"先思考一下结构..."}}]}',
    '',
    'data: {"choices":[{"delta":{"content":"<think>内部草稿 {不要解析}</think>{\\"summary\\":\\"算力网络"}}]}',
    '',
    'data: {"choices":[{"delta":{"content":"迈向算网智一体化。\\"}"}}]}',
    '',
    'data: [DONE]',
    '',
  ].join('\n');
  const openaiRes = await invokeAiChat({
    settings: {
      provider: 'custom',
      baseUrl: 'https://relay.example.com/v1',
      model: 'demo-flash',
      apiKey: 'sk-test-stream',
      transport: 'gm',
    },
    messages: [{ role: 'user', content: '总结本节' }],
    gmRequest: opts => {
      capturedGmOpts = opts;
      opts.onload({ status: 200, responseText: openaiSse });
    },
  });
  assert.equal(capturedGmOpts.timeout, 180000, '默认对话超时应放宽至 180s');
  assert.equal(JSON.parse(capturedGmOpts.data).stream, true, 'OpenAI 协议长对话应默认启用 stream: true');
  assert.deepEqual(parseStrictJsonContent(openaiRes.content), { summary: '算力网络迈向算网智一体化。' });

  // 2. Anthropic SSE stream skips thinking_delta and stitches text_delta
  let anthropicReq = null;
  const anthropicSse = [
    'event: content_block_delta',
    'data: {"type":"content_block_delta","delta":{"type":"thinking_delta","thinking":"草稿..."}}',
    'event: content_block_delta',
    'data: {"type":"content_block_delta","delta":{"type":"text_delta","text":"{\\"ok\\":"}}',
    'event: content_block_delta',
    'data: {"type":"content_block_delta","delta":{"type":"text_delta","text":"true}"}}',
    'data: [DONE]',
  ].join('\n');
  const anthropicRes = await invokeAiChat({
    settings: {
      provider: 'anthropic',
      baseUrl: 'https://api.anthropic.com/v1',
      model: 'claude-sonnet-4-20250514',
      apiKey: 'sk-ant-test',
      transport: 'gm',
    },
    messages: [{ role: 'user', content: 'hi' }],
    gmRequest: opts => {
      anthropicReq = JSON.parse(opts.data);
      opts.onload({ status: 200, responseText: anthropicSse });
    },
  });
  assert.equal(anthropicReq.stream, true);
  assert.deepEqual(parseStrictJsonContent(anthropicRes.content), { ok: true });

  // 3. Reasoning-only stream without final content returns clear message
  await assert.rejects(
    invokeAiChat({
      settings: { provider: 'deepseek', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-reasoner', apiKey: 'sk-r', transport: 'gm' },
      messages: [{ role: 'user', content: 'hi' }],
      gmRequest: opts => opts.onload({
        status: 200,
        responseText: 'data: {"choices":[{"delta":{"reasoning_content":"一直思考没有正文"}}]}\n\ndata: [DONE]\n',
      }),
    }),
    /思考过程/u,
  );

  // 4. GM timeout must NOT trigger a second fetch wait in auto transport
  let fetchCalledOnTimeout = 0;
  await assert.rejects(
    sendAiHttpRequest({
      transport: 'auto',
      url: 'https://relay.example.com/v1/chat/completions',
      method: 'POST',
      body: '{}',
      timeoutMs: 180000,
      gmRequest: opts => opts.ontimeout(),
      fetchFn: async () => {
        fetchCalledOnTimeout += 1;
        return { status: 200, text: async () => '{}' };
      },
    }),
    /请求超时（>180s）/u,
  );
  assert.equal(fetchCalledOnTimeout, 0, 'GM 超时后不应回退 fetch 再白等一轮');

  // 5. Non-timeout GM error still falls back to fetch in auto transport
  let fetchCalledOnNetworkErr = 0;
  const fallbackRes = await sendAiHttpRequest({
    transport: 'auto',
    url: 'https://api.deepseek.com/v1/chat/completions',
    method: 'POST',
    body: '{}',
    gmRequest: opts => opts.onerror({ error: 'network' }),
    fetchFn: async () => {
      fetchCalledOnNetworkErr += 1;
      return { status: 200, text: async () => '{"ok":true}' };
    },
  });
  assert.equal(fetchCalledOnNetworkErr, 1);
  assert.equal(fallbackRes.channel, 'fetch');
});

test('SSE 报错先脱敏再截断、思考块全边界处理、HTTP 200 错误包与中途取消闭环', async () => {
  // 1. Custom non-sk API key spanning the 120-char slice boundary MUST be redacted before slicing
  const boundaryKey = 'MY_CUSTOM_GATEWAY_TOKEN_9876543210';
  const paddedErr = `${'x'.repeat(110)} key=${boundaryKey} trailing`;
  await assert.rejects(
    invokeAiChat({
      settings: { provider: 'custom', baseUrl: 'https://relay.example.com/v1', model: 'demo-model', apiKey: boundaryKey, transport: 'gm' },
      messages: [{ role: 'user', content: 'hi' }],
      gmRequest: opts => opts.onload({
        status: 200,
        responseText: `event: error\ndata: ${JSON.stringify({ message: paddedErr })}\n\n`,
      }),
    }),
    err => {
      assert.match(err.message, /流式响应中断/u);
      assert.ok(!err.message.includes('MY_'), '截断边界上的自定义密钥不得泄露任何前缀');
      assert.ok(err.message.includes('[已脱敏]'), '应包含脱敏占位符');
      return true;
    },
  );

  // 2. Pure <think>...</think>, missing <think> open tag, and unclosed <think> truncation
  await assert.rejects(
    invokeAiChat({
      settings: { provider: 'deepseek', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-r1', apiKey: 'sk-test', transport: 'gm' },
      messages: [{ role: 'user', content: 'hi' }],
      gmRequest: opts => opts.onload({
        status: 200,
        responseText: 'data: {"choices":[{"delta":{"content":"<think>只有思考没有正文</think>"}}]}\n\ndata: [DONE]\n',
      }),
    }),
    /思考过程/u,
  );
  const prefillRes = await invokeAiChat({
    settings: { provider: 'ollama', baseUrl: 'http://127.0.0.1:11434/v1', model: 'qwen3:8b', apiKey: '', transport: 'gm' },
    messages: [{ role: 'user', content: 'hi' }],
    gmRequest: opts => opts.onload({
      status: 200,
      responseText: 'data: {"choices":[{"delta":{"content":"草稿 {忽略此花括号}</think>{\\"summary\\":\\"结论\\"}"}}]}\n\ndata: [DONE]\n',
    }),
  });
  assert.deepEqual(parseStrictJsonContent(prefillRes.content), { summary: '结论' });

  await assert.rejects(
    invokeAiChat({
      settings: { provider: 'deepseek', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-r1', apiKey: 'sk-test', transport: 'gm' },
      messages: [{ role: 'user', content: 'hi' }],
      gmRequest: opts => opts.onload({
        status: 200,
        responseText: 'data: {"choices":[{"delta":{"content":"<think>被 max_tokens 截断的草稿"}}]}\n\ndata: [DONE]\n',
      }),
    }),
    /思考过程/u,
  );

  // 3. HTTP 200 JSON error envelope + Anthropic thinking-only + truncated SSE without [DONE]
  await assert.rejects(
    invokeAiChat({
      settings: { provider: 'custom', baseUrl: 'https://relay.example.com/v1', model: 'demo', apiKey: 'sk-secret-200', transport: 'gm' },
      messages: [{ role: 'user', content: 'hi' }],
      gmRequest: opts => opts.onload({
        status: 200,
        responseText: JSON.stringify({ error: { message: 'upstream overloaded sk-secret-200' } }),
      }),
    }),
    err => /upstream overloaded/u.test(err.message) && !err.message.includes('sk-secret-200'),
  );
  await assert.rejects(
    invokeAiChat({
      settings: { provider: 'anthropic', baseUrl: 'https://api.anthropic.com/v1', model: 'claude-sonnet-4-20250514', apiKey: 'sk-ant', transport: 'gm' },
      messages: [{ role: 'user', content: 'hi' }],
      gmRequest: opts => opts.onload({
        status: 200,
        responseText: JSON.stringify({ content: [{ type: 'thinking', thinking: '思考中' }] }),
      }),
    }),
    /思考过程/u,
  );
  await assert.rejects(
    invokeAiChat({
      settings: { provider: 'custom', baseUrl: 'https://relay.example.com/v1', model: 'demo', apiKey: 'sk-test', transport: 'gm' },
      messages: [{ role: 'user', content: 'hi' }],
      gmRequest: opts => opts.onload({
        status: 200,
        responseText: 'data: {"choices":[{"delta":{"content":"半截"}}]}\ndata: {"choices":[{"delta":{"content":"断流\n',
      }),
    }),
    /中途截断/u,
  );

  // 4. testAiConnection reuses SSE/BOM response parser
  const testConnRes = await testAiConnection(
    { provider: 'custom', baseUrl: 'https://relay.example.com/v1', model: 'demo', apiKey: 'sk-ok', transport: 'gm' },
    { gmRequest: opts => opts.onload({ status: 200, responseText: '\uFEFFdata: {"choices":[{"delta":{"content":"hi"}}]}\n\ndata: [DONE]\n' }) },
  );
  assert.equal(testConnRes.ok, true);

  // 5. Fallback fetch abort/timeout must NOT be masked by prior GM error
  const fallbackAbort = new AbortController();
  await assert.rejects(
    sendAiHttpRequest({
      transport: 'auto',
      url: 'https://relay.example.com/v1/chat/completions',
      method: 'POST',
      body: '{}',
      signal: fallbackAbort.signal,
      gmRequest: opts => opts.onerror({ error: 'gm-failed' }),
      fetchFn: async (_u, { signal }) => new Promise((_res, rej) => {
        signal.addEventListener('abort', () => rej(new Error('Aborted')));
        fallbackAbort.abort();
      }),
    }),
    err => err.wdAborted === true && /已取消/u.test(err.message),
  );

  // 6. Mid-flight abort in summarizeCourseWithAi, askSectionQuestion, generateSectionQuiz propagates aborted: true
  const abortGuide = new AbortController();
  const sampleSection = {
    sectionId: 'sec-1',
    sectionIndex: 1,
    title: '第一节',
    hasSubtitle: true,
    segments: [{ segId: 'S01', index: 1, startSec: 0, endSec: 20, timestamp: '00:00', text: '算力网络需要实现云边端智能协同。' }],
  };
  const abortedGuideRes = await summarizeCourseWithAi(
    { courseId: 'c-abort', title: '测试课', activeSectionId: 'sec-1', sections: [sampleSection] },
    { provider: 'custom', baseUrl: 'https://relay.example.com/v1', model: 'demo', apiKey: 'sk-test', transport: 'gm' },
    {
      scope: 'section',
      sectionId: 'sec-1',
      signal: abortGuide.signal,
      gmRequest: opts => {
        setTimeout(() => abortGuide.abort(), 5);
        return { abort: () => opts.onabort?.() };
      },
    },
  );
  assert.equal(abortedGuideRes.aborted, true, '导览中途取消必须返回 aborted: true 避免覆盖历史归档');

  const win = new JSDOM('', { url: 'https://wangda.chinamobile.com/#/study/course/detail/c-abort/6' }).window;
  try {
    const abortQa = new AbortController();
    const qaRes = await askSectionQuestion({
      win,
      courseTitle: '测试课',
      courseId: 'c-abort',
      section: sampleSection,
      question: '核心是什么？',
      settings: { provider: 'custom', baseUrl: 'https://relay.example.com/v1', model: 'demo', apiKey: 'sk-test', transport: 'gm' },
      signal: abortQa.signal,
      gmRequest: opts => {
        setTimeout(() => abortQa.abort(), 5);
        return { abort: () => opts.onabort?.() };
      },
    });
    assert.equal(qaRes.ok, false);
    assert.equal(qaRes.aborted, true, '问答中途取消必须返回 aborted: true 避免弹持久红错 Toast');

    const abortQuiz = new AbortController();
    const quizRes = await generateSectionQuiz({
      win,
      courseTitle: '测试课',
      courseId: 'c-abort',
      section: sampleSection,
      settings: { provider: 'custom', baseUrl: 'https://relay.example.com/v1', model: 'demo', apiKey: 'sk-test', transport: 'gm' },
      signal: abortQuiz.signal,
      gmRequest: opts => {
        setTimeout(() => abortQuiz.abort(), 5);
        return { abort: () => opts.onabort?.() };
      },
    });
    assert.equal(quizRes.ok, false);
    assert.equal(quizRes.aborted, true, '出题中途取消必须返回 aborted: true 避免弹持久红错 Toast');
  } finally {
    win.close();
  }
});

test('SSE 提前收尾与流式进度：GM onprogress 见 [DONE]/message_stop 立刻收尾，fetch ReadableStream 增量上报并早停', async () => {
  // 1. GM OpenAI SSE: onprogress emits reasoning then text then [DONE] WITHOUT ever firing onload (simulating keep-alive hang)
  const gmProgressEvents = [];
  let gmAbortedOnDone = false;
  const gmRes = await invokeAiChat({
    settings: { provider: 'custom', baseUrl: 'https://relay.example.com/v1', model: 'gemini-4.1-flash', apiKey: 'sk-test', transport: 'gm' },
    messages: [{ role: 'user', content: 'hi' }],
    onStreamProgress: info => gmProgressEvents.push(info),
    gmRequest: opts => {
      assert.equal(typeof opts.onprogress, 'function', '流式请求必须注册 GM onprogress');
      const handle = { abort: () => { gmAbortedOnDone = true; opts.onabort?.(); } };
      queueMicrotask(() => {
        const chunk1 = 'data: {"choices":[{"delta":{"reasoning_content":"先分析"}}]}\n\n';
        opts.onprogress({ status: 200, responseText: chunk1 });
        const chunk2 = `${chunk1}data: {"choices":[{"delta":{"content":"{\\"summary\\":\\"结论清晰\\"}"}}]}\n\ndata: [DONE]\n\n`;
        opts.onprogress({ status: 200, responseText: chunk2 });
      });
      return handle;
    },
  });
  assert.deepEqual(parseStrictJsonContent(gmRes.content), { summary: '结论清晰' });
  assert.equal(gmAbortedOnDone, true, '收到 data: [DONE] 后应主动 abort 挂起的 Keep-Alive 连接');
  assert.ok(gmProgressEvents.some(e => e.done === true && e.chars > 0), '应收到完成态流式字数回调');

  // 2. GM Anthropic SSE: message_stop triggers early resolve
  let antAborted = false;
  const antRes = await invokeAiChat({
    settings: { provider: 'anthropic', baseUrl: 'https://api.anthropic.com/v1', model: 'claude-sonnet-4-20250514', apiKey: 'sk-ant', transport: 'gm' },
    messages: [{ role: 'user', content: 'hi' }],
    gmRequest: opts => {
      const handle = { abort: () => { antAborted = true; opts.onabort?.(); } };
      queueMicrotask(() => {
        const sse = [
          'event: content_block_delta',
          'data: {"type":"content_block_delta","delta":{"type":"text_delta","text":"{\\"ok\\":true}"}}',
          '',
          'event: message_stop',
          'data: {"type":"message_stop"}',
          '',
        ].join('\n');
        opts.onprogress({ status: 200, responseText: sse });
      });
      return handle;
    },
  });
  assert.deepEqual(parseStrictJsonContent(antRes.content), { ok: true });
  assert.equal(antAborted, true, 'Anthropic 收到 message_stop 后应提前收尾');

  // 3. fetch ReadableStream: reads chunks incrementally and cancels reader right after [DONE]
  const encoder = new TextEncoder();
  const fetchProgress = [];
  let readerCancelled = false;
  const chunks = [
    encoder.encode('data: {"choices":[{"delta":{"content":"{\\"summary\\":"}}]}\n\n'),
    encoder.encode('data: {"choices":[{"delta":{"content":"\\"流式结果\\"}"}}]}\n\ndata: [DONE]\n\n'),
    encoder.encode('data: {"choices":[{"delta":{"content":"should-not-read"}}]}\n\n'),
  ];
  let chunkIdx = 0;
  const fakeStreamFetch = async () => ({
    status: 200,
    body: {
      getReader: () => ({
        read: async () => (chunkIdx < chunks.length ? { value: chunks[chunkIdx++], done: false } : { value: undefined, done: true }),
        cancel: async () => { readerCancelled = true; },
        releaseLock: () => {},
      }),
    },
    text: async () => { throw new Error('ReadableStream 可用时不应回退 res.text()'); },
  });
  const fetchRes = await invokeAiChat({
    settings: { provider: 'custom', baseUrl: 'https://relay.example.com/v1', model: 'gemini-4.1-flash', apiKey: 'sk-test', transport: 'fetch' },
    messages: [{ role: 'user', content: 'hi' }],
    fetchFn: fakeStreamFetch,
    onStreamProgress: info => fetchProgress.push(info),
  });
  assert.deepEqual(parseStrictJsonContent(fetchRes.content), { summary: '流式结果' });
  assert.equal(readerCancelled, true, 'fetch 流式收到 [DONE] 后应提前取消 reader');
  assert.ok(fetchProgress.some(e => e.done === true && e.chars > 0));

  // 4. Split </think> across chunks + Anthropic trailing message_stop without newline + non-SSE / HTTP 500 guard
  const splitThinkProgress = [];
  const splitRes = await invokeAiChat({
    settings: { provider: 'deepseek', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-r1', apiKey: 'sk-test', transport: 'gm' },
    messages: [{ role: 'user', content: 'hi' }],
    onStreamProgress: info => splitThinkProgress.push(info),
    gmRequest: opts => {
      const handle = { abort: () => opts.onabort?.() };
      queueMicrotask(() => {
        const c1 = 'data: {"choices":[{"delta":{"content":"<think>草稿</"}}]}\n\n';
        opts.onprogress({ status: 200, responseText: c1 });
        const c2 = `${c1}data: {"choices":[{"delta":{"content":"think>{\\"summary\\":\\"正文\\"}"}}]}\n\ndata: [DONE]`;
        opts.onprogress({ status: 200, responseText: c2 });
      });
      return handle;
    },
  });
  assert.deepEqual(parseStrictJsonContent(splitRes.content), { summary: '正文' });
  assert.ok(splitThinkProgress.some(e => e.done === true && e.thinking === false && e.chars > 0), '跨分片 </think> 拆分后应正确切回正文计数');

  // Anthropic message_stop without trailing newline still resolves early
  let antNoNlAborted = false;
  const antNoNlRes = await invokeAiChat({
    settings: { provider: 'anthropic', baseUrl: 'https://api.anthropic.com/v1', model: 'claude-sonnet-4-20250514', apiKey: 'sk-ant', transport: 'gm' },
    messages: [{ role: 'user', content: 'hi' }],
    gmRequest: opts => {
      const handle = { abort: () => { antNoNlAborted = true; opts.onabort?.(); } };
      queueMicrotask(() => {
        const sse = 'data: {"type":"content_block_delta","delta":{"type":"text_delta","text":"{\\"k\\":1}"}}\ndata: {"type":"message_stop"}';
        opts.onprogress({ status: 200, responseText: sse });
      });
      return handle;
    },
  });
  assert.deepEqual(parseStrictJsonContent(antNoNlRes.content), { k: 1 });
  assert.equal(antNoNlAborted, true, 'Anthropic 无尾换行 message_stop 也应提前收尾');

  // Non-SSE protocol (Gemini) does NOT attach GM onprogress
  let geminiSawOnProgress = false;
  const geminiRes = await invokeAiChat({
    settings: { provider: 'gemini', baseUrl: 'https://generativelanguage.googleapis.com/v1beta', model: 'gemini-2.5-flash', apiKey: 'sk-gem', transport: 'gm' },
    messages: [{ role: 'user', content: 'hi' }],
    onStreamProgress: () => {},
    gmRequest: opts => {
      geminiSawOnProgress = typeof opts.onprogress === 'function';
      opts.onload({ status: 200, responseText: JSON.stringify({ candidates: [{ content: { parts: [{ text: '{"ok":true}' }] } }] }) });
      return { abort() {} };
    },
  });
  assert.equal(geminiSawOnProgress, false, '非 SSE 协议不应挂载 SSE onprogress 监听器');
  assert.deepEqual(parseStrictJsonContent(geminiRes.content), { ok: true });

  // HTTP 500 must NOT early-resolve even if body contains [DONE]; HTTP 200 non-SSE JSON resolves via onload
  let http500Aborted = false;
  await assert.rejects(
    invokeAiChat({
      settings: { provider: 'custom', baseUrl: 'https://relay.example.com/v1', model: 'demo', apiKey: 'sk-test', transport: 'gm' },
      messages: [{ role: 'user', content: 'hi' }],
      gmRequest: opts => {
        const handle = { abort: () => { http500Aborted = true; } };
        queueMicrotask(() => {
          opts.onprogress({ status: 500, responseText: 'data: [DONE]\n' });
          opts.onload({ status: 500, responseText: '{"error":{"message":"boom"}}' });
        });
        return handle;
      },
    }),
    /500|boom/u,
  );
  assert.equal(http500Aborted, false, 'HTTP 500 绝不能触发 SSE 提前收尾');

  let plainJsonAborted = false;
  const plainJsonRes = await invokeAiChat({
    settings: { provider: 'custom', baseUrl: 'https://relay.example.com/v1', model: 'demo', apiKey: 'sk-test', transport: 'gm' },
    messages: [{ role: 'user', content: 'hi' }],
    gmRequest: opts => {
      const handle = { abort: () => { plainJsonAborted = true; } };
      queueMicrotask(() => {
        const jsonBody = JSON.stringify({ choices: [{ message: { content: '{"plain":true}' } }] });
        opts.onprogress({ status: 200, responseText: jsonBody });
        opts.onload({ status: 200, responseText: jsonBody });
      });
      return handle;
    },
  });
  assert.equal(plainJsonAborted, false, 'HTTP 200 非 SSE 普通 JSON 不得误触发 SSE 提前 abort');
  assert.deepEqual(parseStrictJsonContent(plainJsonRes.content), { plain: true });
});

test('AI 导览提速链路：全局共享 3 路并发闸门、取消/降级保序、首包瘦身与字幕复用边界防护', async () => {
  assert.equal(WD_AI_DEFAULT_CONCURRENCY, 3);

  // 1. Prompt slimming: no redundant quiz field in guide prompt, while keeping complete-sentence & citation rules
  const secPrompt = buildSectionPrompt('网络运维', { sectionIndex: 1, title: '告警收敛' }, [{ segId: 'S01', text: '告警收敛减少无效工单。' }]);
  assert.doesNotMatch(secPrompt.system, /"quiz"\s*:/u, '导览首包 Prompt 不再重复要求生成自测题 quiz');
  assert.match(secPrompt.system, /"summary"/u);
  assert.match(secPrompt.system, /"keyPoints"/u);
  assert.match(secPrompt.system, /"outline"/u);
  assert.match(secPrompt.system, /"glossary"/u);
  const chunkAggPrompt = buildSectionChunkAggregationPrompt('网络运维', { title: '告警收敛' }, [{ summary: '要点', keyPoints: [], outline: [] }]);
  assert.doesNotMatch(chunkAggPrompt.system, /"quiz"\s*:/u);

  // 2. Shared concurrency gate across 3 long sections × 2 chunks each: maxInFlight MUST stay <= 3 (no 3x3=9 multiplication) + deterministic reverse completion keeps section order + partial section failure degrades cleanly
  const makeLongSec = idx => ({
    sectionId: `s${idx}`,
    sectionIndex: idx,
    title: `第${idx}节 专题${idx}`,
    hasSubtitle: true,
    segments: [
      { segId: 'S01', index: 1, startSec: 10, endSec: 30, timestamp: '00:10', text: `第${idx}节第一段核心原理说明。${'甲'.repeat(140)}` },
      { segId: 'S02', index: 2, startSec: 40, endSec: 60, timestamp: '00:40', text: `第${idx}节第二段实施要点说明。${'乙'.repeat(140)}` },
    ],
  });
  const longCourse = {
    courseId: 'c-concurrent',
    title: '长课并发限流测试',
    activeSectionId: 's1',
    sections: [makeLongSec(1), makeLongSec(2), makeLongSec(3), makeLongSec(4)],
  };
  let inFlight = 0;
  let maxInFlight = 0;
  const pendingGates = [];
  const progressEvents = [];
  const fakeGateFetch = async (_url, init) => {
    const body = JSON.parse(init.body);
    const userMsg = body.messages[1].content;
    inFlight += 1;
    if (inFlight > maxInFlight) maxInFlight = inFlight;
    const secMatch = /第 (\d+) 节/u.exec(userMsg);
    const secNum = secMatch ? Number(secMatch[1]) : 0;
    await new Promise(resolve => pendingGates.push({ secNum, resolve }));
    inFlight -= 1;
    if (secNum === 2) {
      return { status: 429, text: async () => '{"error":{"message":"rate_limit"}}' };
    }
    if (!secNum) {
      return {
        status: 200,
        text: async () => JSON.stringify({
          choices: [{ message: { content: JSON.stringify({ overview: '整门课知识串联完毕。', keyPoints: [], sections: [] }) } }],
        }),
      };
    }
    return {
      status: 200,
      text: async () => JSON.stringify({
        choices: [{
          message: {
            content: JSON.stringify({
              summary: `第${secNum}节核心结论已提炼完成。`,
              keyPoints: [{ text: `第${secNum}节掌握核心原理并完成落地。`, segId: 'S01', quote: '核心原理说明' }],
              outline: [{ name: `主题${secNum}`, points: [{ text: `落实第${secNum}节关键步骤。`, segId: 'S01', quote: '核心原理说明' }] }],
              glossary: [],
            }),
          },
        }],
      }),
    };
  };
  const sumPromise = summarizeCourseWithAi(
    longCourse,
    { provider: 'deepseek', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat', apiKey: 'sk-test', transport: 'fetch' },
    { scope: 'course', maxSectionChars: 180, fetchFn: fakeGateFetch, onProgress: p => progressEvents.push(p) },
  );
  // Drain deterministic gates in reverse order (LIFO) until promise settles
  let doneFlag = false;
  sumPromise.finally(() => { doneFlag = true; });
  for (let tick = 0; tick < 200 && !doneFlag; tick += 1) {
    while (pendingGates.length > 0) {
      const gate = pendingGates.pop();
      gate.resolve();
    }
    await new Promise(r => setImmediate(r));
  }
  const sumRes = await sumPromise;
  assert.equal(maxInFlight, 3, '多节×多分段并发时全局在飞 LLM 请求数必须严格限制为 3，不得平方放大');
  assert.deepEqual(sumRes.tree.sections.map(s => s.sectionId), ['s1', 's2', 's3', 's4'], '并发逆序完成时课节输出必须严格保序');
  assert.equal(sumRes.tree.sections[0].mode, 'ai');
  assert.equal(sumRes.tree.sections[1].mode, 'zero-ai', '第 2 节 429 应独立降级且不打断其他并发课节');
  assert.equal(sumRes.tree.sections[2].mode, 'ai');
  assert.equal(sumRes.tree.sections[3].mode, 'ai');
  assert.equal(sumRes.failedSections.length, 1);
  assert.equal(sumRes.failedSections[0].sectionId, 's2');
  assert.ok(progressEvents.some(p => p.stage === 'section' && p.activeCount >= 2), '进度回调应上报并行活跃课节数');
  assert.ok(!progressEvents.some(p => p.stage === 'section-aggregate'), '多节并发时课节二次聚合不应发出 section-aggregate 导致进度条回跳');

  // 2b. Mid-flight AbortSignal cleanly aborts both running and gate-queued concurrent chunks
  const abortPool = new AbortController();
  const abortedPoolPromise = summarizeCourseWithAi(
    longCourse,
    { provider: 'deepseek', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat', apiKey: 'sk-test', transport: 'fetch' },
    {
      scope: 'course',
      maxSectionChars: 180,
      signal: abortPool.signal,
      fetchFn: async (_u, { signal }) => new Promise((_res, rej) => {
        if (signal?.aborted) { rej(new Error('Aborted')); return; }
        signal?.addEventListener('abort', () => rej(new Error('Aborted')), { once: true });
      }),
    },
  );
  await new Promise(r => setImmediate(r));
  abortPool.abort();
  const abortedPoolRes = await abortedPoolPromise;
  assert.equal(abortedPoolRes.aborted, true, '并发池排队与运行中取消必须干净返回 aborted: true');

  // 3. Same-course subtitle cache reuse + strict safety boundaries
  const dom = new JSDOM(`
    <!doctype html><body>
      <div class="course-side-title-row"><span class="text-overflow" title="字幕复用测试课">字幕复用测试课</span></div>
      <div class="chapter-list chapter-all"><ul><li>
        <div class="list-title">第一章</div>
        <dl class="focus" id="D1show-sectionssec-r1" data-courseId="c-reuse" data-resourceId="att-r1"><dt><span class="qcontent" title="第1节">1</span></dt></dl>
        <dl id="D1show-sectionssec-r2" data-courseId="c-reuse" data-resourceId="att-r2"><dt><span class="qcontent" title="第2节无直链">2</span></dt></dl>
      </li></ul></div>
      <video></video>
    </body>
  `, {
    url: 'https://wangda.chinamobile.com/#/study/course/detail/c-reuse/6',
  });
  try {
    const win = dom.window;
    let attachSec2Vtt = false;
    win.app = {
      _modules: {
        'study/course/detail--c-reuse': {
          store: {
            models: {
              course: {
                data: {
                  id: 'c-reuse',
                  name: '字幕复用测试课',
                  courseChapters: [{
                    name: '第一章',
                    courseChapterSections: [
                      { id: 'sec-r1', name: '第1节', attachmentId: 'att-r1' },
                      { id: 'sec-r2', name: '第2节无直链', attachmentId: 'att-r2' },
                    ],
                  }],
                },
              },
              trackList: {
                get data() {
                  return attachSec2Vtt
                    ? [
                      { attachmentId: 'att-r1', captionVtt: 'https://wangda.chinamobile.com/sub/sec-r1.vtt' },
                      { attachmentId: 'att-r2', captionVtt: 'https://wangda.chinamobile.com/sub/sec-r2.vtt' },
                    ]
                    : [
                      { attachmentId: 'att-r1', captionVtt: 'https://wangda.chinamobile.com/sub/sec-r1.vtt' },
                    ];
                },
              },
            },
          },
        },
      },
    };
    saveAiSettings(win, { provider: 'deepseek', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat', apiKey: 'sk-reuse', transport: 'fetch' });
    let vttFetches = 0;
    let aiCalls = 0;
    let holdVttOnce = false;
    let releaseHeldVtt = null;
    const fakeFetch = async (url, init = {}) => {
      const u = String(url);
      if (u.includes('.vtt')) {
        vttFetches += 1;
        if (holdVttOnce && u.includes('sec-r2')) {
          holdVttOnce = false;
          await new Promise((resolve, reject) => {
            releaseHeldVtt = resolve;
            init.signal?.addEventListener?.('abort', () => reject(new Error('Aborted')), { once: true });
          });
        }
        return { status: 200, text: async () => 'WEBVTT\n\n00:00:01.000 --> 00:00:10.000\n云网融合需要统一编排与告警收敛。\n' };
      }
      if (!u.includes('api.deepseek.com')) {
        return { status: 200, text: async () => '{}' };
      }
      aiCalls += 1;
      return {
        status: 200,
        text: async () => JSON.stringify({
          choices: [{
            message: {
              content: JSON.stringify({
                summary: '云网融合需落地统一编排与告警收敛机制。',
                keyPoints: [{ text: '云网融合通过统一编排实现告警收敛。', segId: 'S01', quote: '统一编排与告警收敛' }],
                outline: [{ name: '云网编排', points: [{ text: '统一编排提升运维效率。', segId: 'S01', quote: '统一编排' }] }],
                glossary: [],
              }),
            },
          }],
        }),
      };
    };
    const svc = createKnowledgeService({ win, fetchFn: fakeFetch });

    // 3a. Open modal -> analyze section with explicit sectionId reuses subtitles (0 extra VTT fetches)
    const localRes = await svc.analyze({ scope: 'course', useAi: false, preferCacheOnOpen: true });
    assert.equal(localRes.usedAi, false);
    assert.equal(vttFetches, 1);

    const aiRes = await svc.analyze({ scope: 'section', sectionId: 'sec-r1', useAi: true, forceRefresh: false });
    assert.equal(aiRes.usedAi, true);
    assert.equal(vttFetches, 1, '打开弹窗刚抓完字幕后紧接着点 AI 解读应复用字幕，不重复拉 VTT');
    assert.equal(aiCalls, 1);

    // 3b. Calling section AI WITHOUT explicit sectionId must NOT blindly reuse stale activeSectionId
    await svc.analyze({ scope: 'section', sectionId: null, useAi: true, forceRefresh: false });
    assert.equal(vttFetches, 2, '未显式传 sectionId 时必须重新读取当前活动课节');

    // 3c. Section previously marked no-subtitle (sec-r2) MUST re-probe when user switches to it and requests AI
    attachSec2Vtt = true;
    const sec2Ai = await svc.analyze({ scope: 'section', sectionId: 'sec-r2', useAi: true, forceRefresh: false });
    assert.equal(sec2Ai.usedAi, true, '之前无字幕的课节在补齐字幕后点击 AI 解读必须重新抓取，不得误判无字幕');
    assert.ok(vttFetches >= 3);

    // 3d. Aborted collectCourseSubtitles MUST NOT poison 5-minute reuse cache
    holdVttOnce = true;
    const beforeAbortVtt = vttFetches;
    const abortedOpen = svc.analyze({ scope: 'course', useAi: false, preferCacheOnOpen: true });
    await new Promise(r => setImmediate(r));
    svc.abort();
    releaseHeldVtt?.();
    await abortedOpen;
    const afterAbortVtt = vttFetches;
    assert.ok(afterAbortVtt > beforeAbortVtt);
    // Subsequent course AI analyze MUST re-collect instead of reusing partial aborted data
    await svc.analyze({ scope: 'course', useAi: true, forceRefresh: false });
    assert.ok(vttFetches > afterAbortVtt, '中途取消的字幕采集不得写入复用缓存');

    // 3e. Explicit forceRefresh always re-collects subtitles
    const beforeForce = vttFetches;
    await svc.analyze({ scope: 'section', sectionId: 'sec-r1', useAi: true, forceRefresh: true });
    assert.ok(vttFetches > beforeForce, '显式重新生成（forceRefresh）应重新抓取最新字幕');

    // 3f. Per-video AI archive merging + cross-course offline single-video reopen preserves both videos without overwriting
    const archivedAfterTwo = svc.loadCourseArchive('c-reuse');
    assert.ok(archivedAfterTwo);
    assert.deepEqual(archivedAfterTwo.tree.sections.map(s => s.sectionId), ['sec-r1', 'sec-r2'], '逐个视频生成 AI 讲义后归档应同时保留全部视频');
    assert.ok(archivedAfterTwo.tree.sections.every(s => s.mode === 'ai'), '两个视频的 AI 讲义都应合并保存在归档中，互不覆盖');

    win.location.hash = '#/study/course/detail/c-other/6';
    const offlineSec1 = await svc.analyze({ courseId: 'c-reuse', scope: 'section', sectionId: 'sec-r1', useAi: false, preferCacheOnOpen: true });
    assert.equal(offlineSec1.isArchivedView, true);
    assert.equal(offlineSec1.usedAi, true);
    assert.deepEqual(offlineSec1.tree.sections.map(s => s.sectionId), ['sec-r1']);
    const offlineSec2 = await svc.analyze({ courseId: 'c-reuse', scope: 'section', sectionId: 'sec-r2', useAi: false, preferCacheOnOpen: true });
    assert.equal(offlineSec2.isArchivedView, true);
    assert.equal(offlineSec2.usedAi, true);
    assert.deepEqual(offlineSec2.tree.sections.map(s => s.sectionId), ['sec-r2']);
  } finally {
    dom.window.close();
  }
});

test('单视频归档合并与跨课回溯边界：未探测节不洗白、单节无字幕不锁整课、失败降级不污染、离线切换本地摘要生效', async () => {
  const dom = new JSDOM(`
    <!doctype html><body>
      <div class="course-side-title-row"><span class="text-overflow" title="单视频边界验证课">单视频边界验证课</span></div>
      <div class="chapter-list chapter-all"><ul><li>
        <div class="list-title">第一章</div>
        <dl class="focus" id="D1show-sectionssec-m1" data-courseId="c-sv" data-resourceId="att-m1"><dt><span class="qcontent" title="第1节 无字幕开场">1</span></dt></dl>
        <dl id="D1show-sectionssec-m2" data-courseId="c-sv" data-resourceId="att-m2"><dt><span class="qcontent" title="第2节 核心架构">2</span></dt></dl>
        <dl id="D1show-sectionssec-m3" data-courseId="c-sv" data-resourceId="att-m3"><dt><span class="qcontent" title="第3节 进阶实战">3</span></dt></dl>
      </li></ul></div>
      <video></video>
    </body>
  `, { url: 'https://wangda.chinamobile.com/#/study/course/detail/c-sv/6' });
  try {
    const win = dom.window;
    win.app = {
      _modules: {
        'study/course/detail--c-sv': {
          store: {
            models: {
              course: {
                data: {
                  id: 'c-sv',
                  name: '单视频边界验证课',
                  courseChapters: [{
                    name: '第一章',
                    courseChapterSections: [
                      { id: 'sec-m1', name: '第1节 无字幕开场', attachmentId: 'att-m1' },
                      { id: 'sec-m2', name: '第2节 核心架构', attachmentId: 'att-m2' },
                      { id: 'sec-m3', name: '第3节 进阶实战', attachmentId: 'att-m3' },
                    ],
                  }],
                },
              },
              trackList: {
                data: [
                  { attachmentId: 'att-m2', captionVtt: 'https://wangda.chinamobile.com/sub/sec-m2.vtt' },
                  { attachmentId: 'att-m3', captionVtt: 'https://wangda.chinamobile.com/sub/sec-m3.vtt' },
                ],
              },
            },
          },
        },
      },
    };
    saveAiSettings(win, { provider: 'deepseek', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat', apiKey: 'sk-sv', transport: 'fetch' });
    let failLlm = false;
    let llmCalls = 0;
    const fakeFetch = async url => {
      const u = String(url);
      if (u.includes('sec-m2.vtt')) {
        return { status: 200, text: async () => 'WEBVTT\n\n00:00:05.000 --> 00:00:15.000\n核心架构采用双活容灾设计保障业务连续性。\n' };
      }
      if (u.includes('sec-m3.vtt')) {
        return { status: 200, text: async () => 'WEBVTT\n\n00:00:10.000 --> 00:00:30.000\n进阶实战聚焦全链路灰度发布与一键回滚策略。同时需要建立实时监控告警闭环指标体系以确保生产稳定。\n' };
      }
      if (!u.includes('api.deepseek.com')) {
        return { status: 200, text: async () => '{}' };
      }
      llmCalls += 1;
      if (failLlm) return { status: 429, text: async () => '{"error":{"message":"rate limit"}}' };
      return {
        status: 200,
        text: async () => JSON.stringify({
          choices: [{
            message: {
              content: JSON.stringify({
                summary: `已完成单视频精读第${llmCalls}次总结。`,
                keyPoints: [{ text: '通过工程实践确保系统稳定与高可用。', segId: 'S01', quote: '保障业务连续性' }],
                outline: [{ name: '关键实践', points: [{ text: '落实标准操作与监控告警闭环。', segId: 'S01', quote: '保障业务连续性' }] }],
                glossary: [],
              }),
            },
          }],
        }),
      };
    };
    const svc = createKnowledgeService({ win, fetchFn: fakeFetch });

    // 1. Opening captionless sec-m1 while sec-m2/sec-m3 are unchecked MUST NOT lock whole course as no-subtitle
    const openM1 = await svc.analyze({ scope: 'section', sectionId: 'sec-m1', useAi: false, preferCacheOnOpen: true });
    assert.equal(openM1.noSubtitle, true);
    assert.equal(svc.getCourseArchiveSummary('c-sv'), null, '仅探测到单节无字幕而同课仍有未探测视频时不得写整课 no-subtitle 归档');

    // 2. Decode sec-m3 first (pure section mode) -> unchecked sec-m2 must stay hasSubtitle: null (never washed to true)
    const aiM3 = await svc.analyze({ scope: 'section', sectionId: 'sec-m3', useAi: true, forceRefresh: false });
    assert.equal(aiM3.usedAi, true);
    const archAfterM3 = svc.loadCourseArchive('c-sv');
    assert.equal(archAfterM3.status, 'ai');
    const secM2Stored = archAfterM3.courseData.sections.find(s => s.sectionId === 'sec-m2');
    assert.equal(secM2Stored.hasSubtitle, null, '未探测视频落盘后 hasSubtitle 必须保持 null 而非洗白为 true');
    assert.equal(secM2Stored.subtitleChecked, false);

    // 3. Decode sec-m2 next -> merges in sectionIndex order [sec-m2, sec-m3] and preserves both AI sections
    const aiM2 = await svc.analyze({ scope: 'section', sectionId: 'sec-m2', useAi: true, forceRefresh: false });
    assert.equal(aiM2.usedAi, true);
    const archAfterBoth = svc.loadCourseArchive('c-sv');
    assert.deepEqual(archAfterBoth.tree.sections.map(s => s.sectionId), ['sec-m2', 'sec-m3'], '先解第3节再解第2节合并后仍应按 sectionIndex 排序');
    assert.ok(archAfterBoth.tree.sections.every(s => s.mode === 'ai'));
    const cleanCachedAt = archAfterBoth.cachedAt;

    // 4. Subsequent failed fallback on sec-m2 MUST NOT pollute clean existing AI archive or overwrite cachedAt
    failLlm = true;
    const failedRegen = await svc.analyze({ scope: 'section', sectionId: 'sec-m2', useAi: true, forceRefresh: true });
    assert.equal(failedRegen.usedAi, false);
    assert.equal(failedRegen.fallback, true);
    const archAfterFail = svc.loadCourseArchive('c-sv');
    assert.equal(archAfterFail.status, 'ai');
    assert.equal(archAfterFail.fallback, false, '单节失败降级不得污染已有干净 AI 归档的 fallback 状态');
    assert.deepEqual(archAfterFail.failedSections, []);
    assert.equal(archAfterFail.cachedAt, cleanCachedAt, '失败或本地回退不得篡改已有 AI 归档的 cachedAt');

    // 5. Cross-course offline reopen AFTER clearing per-section LRU cache -> extracts AI section from archived.tree, aligns activeSectionId, respects "切换本地摘要", recalculates estimates, and hits cache on repeat AI click
    svc.clearCache();
    win.location.hash = '#/study/course/detail/c-other-page/6';
    failLlm = false;
    const beforeOfflineLlm = llmCalls;

    const offlineDefault = await svc.analyze({ courseId: 'c-sv', scope: 'section', sectionId: null, useAi: false, preferCacheOnOpen: true });
    assert.equal(offlineDefault.isArchivedView, true);
    assert.equal(offlineDefault.usedAi, true, '清空单节 LRU 后仍应从归档树抽出单节 AI 讲义');
    assert.equal(offlineDefault.tree.sections.length, 1);
    assert.equal(offlineDefault.tree.activeSectionId, offlineDefault.tree.sections[0].sectionId, '归档视图 activeSectionId 必须与展示视频严格一致');

    const offlineM2 = await svc.analyze({ courseId: 'c-sv', scope: 'section', sectionId: 'sec-m2', useAi: false, preferCacheOnOpen: true });
    const offlineM3 = await svc.analyze({ courseId: 'c-sv', scope: 'section', sectionId: 'sec-m3', useAi: false, preferCacheOnOpen: true });
    assert.equal(offlineM2.tree.activeSectionId, 'sec-m2');
    assert.equal(offlineM3.tree.activeSectionId, 'sec-m3');
    assert.notEqual(offlineM2.estimates.section.summaryText, offlineM3.estimates.section.summaryText, '跨课归档切换视频时应重算当前视频预估');

    // Explicit "切换本地摘要" (useAi: false, preferCacheOnOpen: false) MUST switch to local summary
    const switchedLocal = await svc.analyze({ courseId: 'c-sv', scope: 'section', sectionId: 'sec-m2', useAi: false, preferCacheOnOpen: false });
    assert.equal(switchedLocal.usedAi, false, '跨课归档点击「切换本地摘要」必须返回本地摘要');
    assert.equal(switchedLocal.tree.activeSectionId, 'sec-m2');

    // Repeat "解读当前视频" (useAi: true, forceRefresh: false) hits archived AI with 0 LLM calls
    const repeatAi = await svc.analyze({ courseId: 'c-sv', scope: 'section', sectionId: 'sec-m2', useAi: true, forceRefresh: false });
    assert.equal(repeatAi.usedAi, true);
    assert.equal(repeatAi.fromCache, true);
    assert.equal(llmCalls, beforeOfflineLlm, '跨课归档对已有同模型 AI 讲义的视频再次点击解读应直接命中归档不重复请求 LLM');
  } finally {
    dom.window.close();
  }
});

test('OpenAI 协议长对话默认关闭深度思考，遇到 400 不支持扩展字段时自动剥离并记忆降级', async () => {
  const sentBodies = [];
  const settings = {
    provider: 'custom',
    baseUrl: 'https://strict-no-think.example.com/v1',
    model: 'strict-model-v1',
    apiKey: 'sk-test-no-think',
    transport: 'fetch',
  };
  const fetchFn = async (_url, init) => {
    const body = JSON.parse(init.body);
    sentBodies.push(body);
    if ('reasoning_effort' in body || 'enable_thinking' in body) {
      return { status: 400, text: async () => '{"error":{"message":"Unknown parameter: enable_thinking"}}' };
    }
    return {
      status: 200,
      text: async () => 'data: {"choices":[{"delta":{"content":"{\\"ok\\":true}"}}]}\n\ndata: [DONE]\n',
    };
  };

  const r1 = await invokeAiChat({ settings, messages: [{ role: 'user', content: 'hi' }], fetchFn });
  assert.deepEqual(parseStrictJsonContent(r1.content), { ok: true });
  assert.equal(sentBodies.length, 2, '首次遇到 400 应自动去掉思考字段重发');
  assert.equal(sentBodies[0].reasoning_effort, 'none');
  assert.equal(sentBodies[0].enable_thinking, false);
  assert.equal('reasoning_effort' in sentBodies[1], false);
  assert.equal('enable_thinking' in sentBodies[1], false);

  const r2 = await invokeAiChat({ settings, messages: [{ role: 'user', content: 'hi2' }], fetchFn });
  assert.deepEqual(parseStrictJsonContent(r2.content), { ok: true });
  assert.equal(sentBodies.length, 3, '同端点同模型已记忆降级，第二次请求不再多发一次 400');
  assert.equal('reasoning_effort' in sentBodies[2], false);
  assert.equal('enable_thinking' in sentBodies[2], false);

  // Anthropic 协议不注入 OpenAI 思考字段
  let anthropicPayload = null;
  await invokeAiChat({
    settings: {
      provider: 'anthropic',
      baseUrl: 'https://api.anthropic.com/v1',
      model: 'claude-sonnet-4-20250514',
      apiKey: 'sk-ant-clean',
      transport: 'fetch',
    },
    messages: [{ role: 'user', content: 'hi' }],
    fetchFn: async (_url, init) => {
      anthropicPayload = JSON.parse(init.body);
      return {
        status: 200,
        text: async () => 'event: content_block_delta\ndata: {"type":"content_block_delta","delta":{"type":"text_delta","text":"ok"}}\n\nevent: message_stop\ndata: {}\n',
      };
    },
  });
  assert.equal('reasoning_effort' in anthropicPayload, false);
  assert.equal('enable_thinking' in anthropicPayload, false);

  // HTTP 422 校验错误同样自动剥离思考字段并记忆降级
  const sent422 = [];
  const settings422 = { ...settings, baseUrl: 'https://strict-422.example.com/v1', model: 'pydantic-v1' };
  const r422 = await invokeAiChat({
    settings: settings422,
    messages: [{ role: 'user', content: 'hi' }],
    fetchFn: async (_url, init) => {
      const body = JSON.parse(init.body);
      sent422.push(body);
      if ('enable_thinking' in body || 'reasoning_effort' in body) {
        return { status: 422, text: async () => '{"detail":[{"loc":["body","enable_thinking"],"msg":"Extra inputs are not permitted"}]}' };
      }
      return { status: 200, text: async () => 'data: {"choices":[{"delta":{"content":"{\\"ok\\":true}"}}]}\n\ndata: [DONE]\n' };
    },
  });
  assert.deepEqual(parseStrictJsonContent(r422.content), { ok: true });
  assert.equal(sent422.length, 2, 'HTTP 422 应剥离思考字段重试一次');

  // 400 为 invalid_key / model_not_found / rate_limited 时不重试且不污染降级缓存
  for (const [tag, errJson] of [
    ['key', '{"error":{"message":"Invalid API key provided"}}'],
    ['model', '{"error":{"message":"The model does not exist"}}'],
    ['quota', '{"error":{"message":"Rate limit exceeded / insufficient_quota"}}'],
  ]) {
    let tries = 0;
    await assert.rejects(
      invokeAiChat({
        settings: { ...settings, baseUrl: `https://err-${tag}.example.com/v1`, model: `m-${tag}` },
        messages: [{ role: 'user', content: 'hi' }],
        fetchFn: async () => { tries += 1; return { status: 400, text: async () => errJson }; },
      }),
    );
    assert.equal(tries, 1, `400 ${tag} 错误不应盲目剥离重试`);
  }

  // Gemini 协议不注入 OpenAI 思考字段
  let geminiPayload = null;
  await invokeAiChat({
    settings: { provider: 'gemini', baseUrl: 'https://generativelanguage.googleapis.com/v1beta', model: 'gemini-2.5-flash', apiKey: 'AIza-clean', transport: 'fetch' },
    messages: [{ role: 'user', content: 'hi' }],
    fetchFn: async (_url, init) => {
      geminiPayload = JSON.parse(init.body);
      return { status: 200, text: async () => JSON.stringify({ candidates: [{ content: { parts: [{ text: 'ok' }] } }] }) };
    },
  });
  assert.equal('reasoning_effort' in geminiPayload, false);
  assert.equal('enable_thinking' in geminiPayload, false);
});

test('发版回归：VTT 抓取中止不污染已有归档或锁死字幕态，且实时单视频页可无缝复用全课/持久 AI 归档', async () => {
  const dom = new JSDOM(`
    <!doctype html><body>
      <div class="course-side-title-row"><span class="text-overflow" title="发版回归课">发版回归课</span></div>
      <div class="chapter-list chapter-all"><ul><li>
        <div class="list-title">第一章</div>
        <dl class="focus" id="D1show-sectionssec-r1" data-courseId="c-reg" data-resourceId="att-r1"><dt><span class="qcontent" title="1. 第一节">1</span></dt></dl>
        <dl id="D1show-sectionssec-r2" data-courseId="c-reg" data-resourceId="att-r2"><dt><span class="qcontent" title="2. 第二节">2</span></dt></dl>
      </li></ul></div>
      <video></video>
    </body>
  `, { url: 'https://wangda.chinamobile.com/#/study/course/detail/c-reg/6' });
  const win = dom.window;
  try {
    const vttText = 'WEBVTT\n\n00:00:00.000 --> 00:00:25.000\nSA核心网采用服务化架构支持网络切片与UPF下沉。\n';
    win.app = {
      _modules: {
        'study/course/detail--c-reg': {
          store: {
            models: {
              course: {
                data: {
                  id: 'c-reg',
                  name: '发版回归课',
                  courseChapters: [{
                    name: '第一章',
                    courseChapterSections: [
                      { id: 'sec-r1', name: '1. 第一节', attachmentId: 'att-r1' },
                      { id: 'sec-r2', name: '2. 第二节', attachmentId: 'att-r2' },
                    ],
                  }],
                },
              },
              trackList: {
                data: [
                  { attachmentId: 'att-r1', captionVtt: 'https://wangda.chinamobile.com/vtt/r1.vtt' },
                  { attachmentId: 'att-r2', captionVtt: 'https://wangda.chinamobile.com/vtt/r2.vtt' },
                ],
              },
            },
          },
        },
      },
    };
    let holdVtt = false;
    let releaseVtt = null;
    let llmCalls = 0;
    const gmMem = new Map();
    const gmStorage = { get: k => gmMem.get(k), set: (k, v) => gmMem.set(k, v) };
    const fakeFetch = async (url, init = {}) => {
      const u = String(url);
      if (u.includes('.vtt')) {
        if (holdVtt) {
          holdVtt = false;
          return new Promise((resolve, reject) => {
            init.signal?.addEventListener?.('abort', () => { const e = new Error('aborted'); e.name = 'AbortError'; reject(e); }, { once: true });
            releaseVtt = () => resolve({ ok: true, status: 200, text: async () => vttText });
          });
        }
        return { ok: true, status: 200, text: async () => vttText };
      }
      llmCalls += 1;
      const bodyStr = JSON.stringify({
        summary: 'AI精读：SA服务化架构与UPF下沉要点。',
        outline: [{ name: '架构核心', points: [{ text: 'SA核心网支持切片与UPF下沉。', segId: 'S01' }] }],
        glossary: [{ term: 'UPF', definition: '用户面功能节点', segId: 'S01' }],
      });
      return {
        ok: true,
        status: 200,
        text: async () => `data: ${JSON.stringify({ choices: [{ delta: { content: bodyStr } }] })}\n\ndata: [DONE]\n`,
      };
    };
    saveAiSettings(win, {
      provider: 'custom',
      baseUrl: 'https://reg.example.com/v1',
      model: 'demo-flash',
      apiKey: 'sk-reg-test',
      transport: 'fetch',
      autoGenerateOnLearn: true,
    }, { gmStorage });

    const svc = createKnowledgeService({ win, pageWin: win, fetchFn: fakeFetch, gmStorage });

    // 1. 先正常捕获一次全课自动 AI 精读（scope: 'course'）并写入归档
    const cap = await svc.captureCurrentCourse({ triggerAutoAi: true });
    assert.equal(cap?.status, 'ai');
    assert.ok(llmCalls >= 2, '两节自动精读应至少调用 2 次 LLM');

    // 2. 在 VTT 抓取阶段中途 abort（模拟点停止或快切视频），绝不能把已有 AI 归档覆盖为 no-subtitle，也不能置 subtitleChecked=true
    holdVtt = true;
    const pendingAbort = svc.analyze({ scope: 'section', sectionId: 'sec-r1', useAi: true, forceRefresh: true });
    await new Promise(r => setImmediate(r));
    svc.abort();
    releaseVtt?.();
    const abortRes = await pendingAbort;
    assert.equal(abortRes.aborted, true, 'VTT 抓取阶段取消必须返回 aborted: true');
    assert.equal(abortRes.noSubtitle, false, '中止加载不得误判为无字幕');
    const secR1 = abortRes.courseData.sections.find(s => s.sectionId === 'sec-r1');
    assert.equal(Boolean(secR1?.subtitleChecked), false, '被中止的课节不得标为 subtitleChecked=true');
    assert.equal(svc.loadCourseArchive('c-reg')?.status, 'ai', 'VTT 中止绝不能覆盖原有 AI 归档');

    // 3. 实时课程页清空单节 LRU 后打开单视频（scope: 'section'），应直接回退命中 GM 持久 AI 归档（0 次 LLM 请求）
    svc.clearCache();
    const beforeReopenCalls = llmCalls;
    const liveOpen = await svc.analyze({ scope: 'section', sectionId: 'sec-r1', useAi: false, preferCacheOnOpen: true });
    assert.equal(liveOpen.usedAi, true, '实时单视频页应回退复用持久/全课 AI 归档');
    assert.equal(liveOpen.fromCache, true);
    assert.equal(liveOpen.tree.sections.length, 1);
    assert.equal(liveOpen.tree.sections[0].sectionId, 'sec-r1');
    assert.equal(llmCalls, beforeReopenCalls, '回退命中 AI 归档不得重复扣 LLM Token');

    // 4. 点「解读当前视频」（同模型）同样直接复用归档；换模型后则按新模型重新请求
    const liveAiSame = await svc.analyze({ scope: 'section', sectionId: 'sec-r1', useAi: true, forceRefresh: false });
    assert.equal(liveAiSame.usedAi, true);
    assert.equal(liveAiSame.fromCache, true);
    assert.equal(llmCalls, beforeReopenCalls);

    saveAiSettings(win, {
      provider: 'custom',
      baseUrl: 'https://reg.example.com/v1',
      model: 'demo-flash-v2',
      apiKey: 'sk-reg-test',
      transport: 'fetch',
      autoGenerateOnLearn: true,
    }, { gmStorage });
    const liveAiNewModel = await svc.analyze({ scope: 'section', sectionId: 'sec-r1', useAi: true, forceRefresh: false });
    assert.equal(liveAiNewModel.usedAi, true);
    assert.equal(liveAiNewModel.fromCache, false, '切换模型后不得误命中旧模型持久归档');
    assert.equal(llmCalls, beforeReopenCalls + 1);
  } finally {
    dom.window.close();
  }
});

test('从旧版升级时，已存 Anthropic/Gemini 中转配置平滑保留原生协议，且再次保存不丢失', () => {
  const dom = new JSDOM('<body></body>', { url: 'https://wangda.chinamobile.com/#/home' });
  try {
    const win = dom.window;
    const gmMap = new Map();
    const gmStorage = {
      get: (k, def) => (gmMap.has(k) ? gmMap.get(k) : def),
      set: (k, v) => { gmMap.set(k, v); },
    };

    // Legacy v0.2.0-beta.3 Anthropic custom relay config (no protocol field)
    gmMap.set(WD_AI_STORAGE_KEYS.config, {
      provider: 'anthropic',
      baseUrl: 'https://claude-relay.example.com/v1',
      model: 'claude-sonnet-4-20250514',
      transport: 'auto',
      updatedAt: 1000,
    });
    const loadedAnt = loadAiSettings(win, { gmStorage });
    assert.equal(loadedAnt.protocol, 'anthropic');
    assert.equal(resolveAiProtocol(loadedAnt), 'anthropic');
    // Modifying another field (e.g. autoGenerateOnLearn) must NOT downgrade protocol back to openai
    saveAiSettings(win, { autoGenerateOnLearn: true }, { gmStorage });
    assert.equal(loadAiSettings(win, { gmStorage }).protocol, 'anthropic');

    // Legacy Gemini custom relay config
    gmMap.set(WD_AI_STORAGE_KEYS.config, {
      provider: 'gemini',
      baseUrl: 'https://gemini-relay.example.com/v1beta',
      model: 'gemini-2.5-flash',
      transport: 'auto',
      updatedAt: 2000,
    });
    const loadedGem = loadAiSettings(win, { gmStorage });
    assert.equal(loadedGem.protocol, 'gemini');
    assert.equal(resolveAiProtocol(loadedGem), 'gemini');

    // Direct resolveAiProtocol calls without protocol preserve legacy provider, while explicit 'auto' uses URL detection
    assert.equal(resolveAiProtocol({ provider: 'anthropic', baseUrl: 'https://claude-relay.example.com/v1' }), 'anthropic');
    assert.equal(resolveAiProtocol({ provider: 'gemini', baseUrl: 'https://gemini-relay.example.com/v1beta' }), 'gemini');
    assert.equal(resolveAiProtocol({ provider: 'anthropic', protocol: 'auto', baseUrl: 'https://claude-relay.example.com/v1' }), 'openai');
  } finally {
    dom.window.close();
  }
});

test('本机回环模型（如 Ollama 无 API Key）全链路畅通：拉模型、测连接、导览、问答、出题与弹窗 UI 均不阻断', async () => {
  const seenUrls = [];
  const fakeFetch = async (url, init) => {
    seenUrls.push(url);
    if (url.endsWith('/models')) {
      return { status: 200, text: async () => JSON.stringify({ data: [{ id: 'qwen3:8b' }] }) };
    }
    const body = JSON.parse(init.body);
    const sys = body.messages?.[0]?.content || '';
    if (body.messages?.length === 1 && body.messages[0].content === 'hi') {
      return { status: 200, text: async () => JSON.stringify({ choices: [{ message: { content: 'ok' } }] }) };
    }
    if (sys.includes('出题') || sys.includes('questions')) {
      return {
        status: 200,
        text: async () => JSON.stringify({
          choices: [{
            message: {
              content: JSON.stringify({
                questions: [{
                  type: 'choice',
                  question: '零信任强调什么原则？',
                  options: ['A. 永不信任始终验证', 'B. 默认内网可信'],
                  correctIndex: 0,
                  explanation: '原字幕明确强调永不信任始终验证 [S01]。',
                  segId: 'S01',
                  quote: '永不信任始终验证原则',
                }],
              }),
            },
          }],
        }),
      };
    }
    if (sys.includes('答疑') || sys.includes('citations')) {
      return {
        status: 200,
        text: async () => JSON.stringify({
          choices: [{
            message: {
              content: JSON.stringify({
                answer: '零信任强调永不信任始终验证原则 [S01]。',
                citations: [{ segId: 'S01', quote: '永不信任始终验证原则', note: '核心原则' }],
              }),
            },
          }],
        }),
      };
    }
    return {
      status: 200,
      text: async () => JSON.stringify({
        choices: [{
          message: {
            content: JSON.stringify({
              summary: '零信任网络架构强调永不信任始终验证与微隔离。',
              keyPoints: [{ text: '零信任强调永不信任始终验证原则', segId: 'S01', quote: '永不信任始终验证原则' }],
              outline: [{ name: '核心原则', points: [{ text: '微隔离缩小横向移动攻击面', segId: 'S02', quote: '缩小横向移动攻击面' }] }],
              glossary: [],
            }),
          },
        }],
      }),
    };
  };

  const h = createPanelHarness({ fetchFn: fakeFetch });
  try {
    const { win, kg, root, flush } = h;
    const localCfg = { baseUrl: 'http://127.0.0.1:11434/v1', model: 'qwen3:8b', apiKey: '', protocol: 'auto', transport: 'fetch' };
    assert.equal(hasAiAuthConfigured(localCfg), true);

    const modelsRes = await fetchAiModels(localCfg, { fetchFn: fakeFetch });
    assert.equal(modelsRes.ok, true);
    const connRes = await testAiConnection(localCfg, { fetchFn: fakeFetch });
    assert.equal(connRes.ok, true);

    // Save via panel UI with empty key -> must NOT say "零 AI 档"
    root.querySelector('[name="ai-base-url"]').value = localCfg.baseUrl;
    root.querySelector('[name="ai-model"]').value = localCfg.model;
    root.querySelector('[name="ai-api-key"]').value = '';
    root.querySelector('[name="ai-transport"]').value = 'fetch';
    root.querySelector('[data-action="ai-save"]').click();
    assert.doesNotMatch(root.querySelector('[data-ai-save-status]').textContent, /零 AI 档/u);

    const guide = await kg.analyze({ scope: 'section', useAi: true });
    assert.equal(guide.usedAi, true, '本机回环模型留空 Key 应可正常生成 AI 讲义');

    const qa = await askSectionQuestion({
      win,
      courseTitle: '安全课',
      courseId: 'c-ai',
      section: guide.tree.sections[0],
      question: '零信任是什么？',
      settings: kg.getSettings(),
      fetchFn: fakeFetch,
    });
    assert.equal(qa.ok, true, '本机回环模型留空 Key 应可正常 AI 问答');

    const quiz = await generateSectionQuiz({
      win,
      courseTitle: '安全课',
      courseId: 'c-ai',
      section: guide.tree.sections[0],
      settings: kg.getSettings(),
      fetchFn: fakeFetch,
    });
    assert.equal(quiz.ok, true, '本机回环模型留空 Key 应可正常 AI 出题');

    // Open modal -> QA input & send button unlocked, no-AI warning hidden
    root.querySelector('[data-action="panel-tab-guides"]').click();
    root.querySelector('[data-action="knowledge-open"]').click();
    await flush(60);
    const modal = root.querySelector('[data-knowledge-modal]');
    assert.equal(modal.querySelector('[data-kg-qa-noai]').hidden, true);
    assert.equal(modal.querySelector('[data-action="kg-qa-send"]').disabled, false);
  } finally {
    h.close();
  }
});
