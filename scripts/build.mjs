import { readFile, mkdir, writeFile } from 'node:fs/promises';
const wdBuildRoot = new URL('../', import.meta.url);
const wdBuildPackage = JSON.parse(await readFile(new URL('package.json', wdBuildRoot), 'utf8'));
const wdBuildChannel = process.env.WD_CHANNEL || 'main';
const wdBuildUpdateUrl = `https://raw.githubusercontent.com/ka1er/wangda-assistant/refs/heads/${wdBuildChannel}/dist/wangda-assistant.user.js`;
const wdBuildFiles = ['core', 'adapter', 'queue', 'playback-log', 'controller', 'knowledge-storage', 'knowledge-vtt', 'knowledge-citations', 'knowledge-ai', 'knowledge-tutor', 'knowledge-map', 'panel', 'main'];
const wdBuildSources = await Promise.all(wdBuildFiles.map(async name => {
  const source = await readFile(new URL(`src/${name}.js`, wdBuildRoot), 'utf8');
  return source.replace(/^import\s+[\s\S]*?;\r?$/gmu, '').replace(/^export\s+(?=(?:async\s+)?(?:function|const|let|class)\b)/gmu, '')
    .replace("const wdMainVersion = '__WD_VERSION__';", `const wdMainVersion = ${JSON.stringify(wdBuildPackage.version)};`);
}));
const wdBuildMetadata = `// ==UserScript==
// @name         网大助手
// @namespace    wangda-assistant
// @version      ${wdBuildPackage.version}
// @updateURL    ${wdBuildUpdateUrl}
// @downloadURL  ${wdBuildUpdateUrl}
// @description  网大课程 AI 学习助手：字幕导览、强引用问答、自测与可选连续学习队列
// @match        https://wangda.chinamobile.com/*
// @run-at       document-idle
// @noframes
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// @grant        GM_notification
// @grant        GM_xmlhttpRequest
// @grant        unsafeWindow
// @connect      *
// ==/UserScript==
`;
await mkdir(new URL('dist/', wdBuildRoot), { recursive: true });
await writeFile(new URL('dist/wangda-assistant.user.js', wdBuildRoot), `${wdBuildMetadata}\n(function () {\n'use strict';\n${wdBuildSources.join('\n')}\n})();\n`, 'utf8');
console.log(`已构建 dist/wangda-assistant.user.js (${wdBuildPackage.version})`);
