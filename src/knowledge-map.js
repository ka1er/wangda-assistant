import { parseSeekHref } from './knowledge-vtt.js';

const wdKmapCdnPairs = [
  ['https://cdn.jsdelivr.net/npm/markmap-lib@0.18.13/+esm', 'https://cdn.jsdelivr.net/npm/markmap-view@0.18.13/+esm'],
  ['https://fastly.jsdelivr.net/npm/markmap-lib@0.18.13/+esm', 'https://fastly.jsdelivr.net/npm/markmap-view@0.18.13/+esm'],
  ['https://esm.sh/markmap-lib@0.18.13', 'https://esm.sh/markmap-view@0.18.13'],
];

let wdKmapCachedEngine = null;

function wdKmapTimeout(promise, ms) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('CDN 加载超时')), ms);
    promise.then(
      value => { clearTimeout(timer); resolve(value); },
      err => { clearTimeout(timer); reject(err); },
    );
  });
}

export async function loadMarkmapEngine({ importer, timeoutMs = 4500 } = {}) {
  if (!importer && wdKmapCachedEngine) return wdKmapCachedEngine;
  const doImport = typeof importer === 'function' ? importer : (url => import(url));
  const tryPair = async ([libUrl, viewUrl]) => {
    const [lib, view] = await Promise.all([doImport(libUrl), doImport(viewUrl)]);
    if (typeof lib?.Transformer === 'function' && typeof view?.Markmap?.create === 'function') {
      return { Transformer: lib.Transformer, Markmap: view.Markmap, source: libUrl };
    }
    throw new Error('markmap 导出不完整');
  };
  try {
    const engine = await wdKmapTimeout(Promise.any(wdKmapCdnPairs.map(tryPair)), timeoutMs);
    if (!importer) wdKmapCachedEngine = engine;
    return engine;
  } catch {
    return null;
  }
}

export function parseMarkdownOutline(markdown) {
  const lines = String(markdown ?? '').replace(/\r\n?/gu, '\n').split('\n');
  const root = { label: '课程导览', depth: 0, seek: null, children: [] };
  const stack = [root];
  const parsePoint = raw => {
    const match = /^(.*?)\s*\[([0-9:]+)\]\((#wd-seek-[^)]+)\)\s*$/u.exec(raw);
    if (!match) return { label: raw.trim(), seek: null, timeText: '' };
    return { label: match[1].trim(), timeText: match[2], seek: parseSeekHref(match[3]) };
  };
  let rootUsed = false;
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    const hMatch = /^(#{1,6})\s+(.+)$/u.exec(line);
    if (hMatch) {
      const depth = hMatch[1].length;
      const text = hMatch[2].trim();
      if (depth === 1 && !rootUsed) {
        root.label = text;
        rootUsed = true;
        stack.length = 1;
        continue;
      }
      while (stack.length > 1 && stack.at(-1).depth >= depth) stack.pop();
      const node = { label: text, depth, seek: null, timeText: '', children: [] };
      stack.at(-1).children.push(node);
      stack.push(node);
      continue;
    }
    const liMatch = /^[-*+]\s+(.+)$/u.exec(line);
    if (liMatch) {
      const info = parsePoint(liMatch[1]);
      const depth = (stack.at(-1)?.depth || 1) + 1;
      stack.at(-1).children.push({ label: info.label, timeText: info.timeText, seek: info.seek, depth, children: [] });
    }
  }
  return root;
}

function wdKmapRenderFallbackSvg(svg, markdown, onSeek) {
  const doc = svg.ownerDocument;
  const NS = 'http://www.w3.org/2000/svg';
  const createSvg = (tag, attrs = {}) => {
    const node = doc.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
    return node;
  };
  const tree = parseMarkdownOutline(markdown);
  const collapsed = new Set();
  let scale = 1;
  let panX = 28;
  let panY = 28;
  let dragging = false;
  let startX = 0;
  let startY = 0;

  const charPx = (ch, fontSize) => (/[\u2e80-\uffff]/u.test(ch) ? fontSize * 1.02 : fontSize * 0.62);
  const textPx = (str, fontSize) => {
    let w = 0;
    for (const ch of str) w += charPx(ch, fontSize);
    return w;
  };
  const noLineStartRe = /^[\s·>→、，。：；）\]》\-—]+/u;
  const wrapLabelLines = (str, maxWidthPx, fontSize) => {
    const cleanJoin = (firstRaw, secondRaw) => {
      let first = firstRaw.trim();
      let second = secondRaw.trim();
      const lead = noLineStartRe.exec(second);
      if (lead) {
        const sep = lead[0].trim();
        second = second.slice(lead[0].length).trim();
        if (sep && sep !== '·') first = `${first} ${sep}`.trim();
        else if (sep === '·') first = `${first} ·`.trim();
      }
      return second ? [first, second] : [first];
    };
    const greedy = limit => {
      const out = [];
      let cur = '';
      let width = 0;
      const chars = [...str];
      for (let i = 0; i < chars.length; i += 1) {
        const ch = chars[i];
        const w = charPx(ch, fontSize);
        if (cur && width + w > limit) {
          // Never leave separator/punctuation at the start of the next line
          if (noLineStartRe.test(ch)) {
            cur += ch;
            width += w;
            continue;
          }
          out.push(cur.trim());
          cur = ch.trim() ? ch : '';
          width = cur ? w : 0;
        } else {
          cur += ch;
          width += w;
        }
      }
      if (cur.trim()) out.push(cur.trim());
      return out.length ? out : [str];
    };
    const lines = greedy(maxWidthPx);
    // Avoid 1-3 char Chinese orphan on the final line by balancing two-line wraps cleanly
    if (lines.length === 2) {
      const total = textPx(str, fontSize);
      const shouldBalance = textPx(lines[1], fontSize) < maxWidthPx * 0.42 || noLineStartRe.test(lines[1]);
      if (shouldBalance) {
        const half = total * 0.52;
        const chars = [...str];
        let bestIdx = -1;
        let bestScore = Infinity;
        let acc = 0;
        for (let i = 0; i < chars.length - 1; i += 1) {
          acc += charPx(chars[i], fontSize);
          const nextCh = chars[i + 1];
          // Do not split right before punctuation/separators (keeps them on line 1)
          if (noLineStartRe.test(nextCh) && !/\s/u.test(nextCh)) continue;
          const dist = Math.abs(acc - half);
          const isBreak = /[\s·、，：:>→\-—]/u.test(chars[i]);
          const score = dist - (isBreak ? fontSize * 2.5 : 0);
          if (acc <= maxWidthPx && total - acc <= maxWidthPx && score < bestScore) {
            bestScore = score;
            bestIdx = i + 1;
          }
        }
        if (bestIdx > 1 && bestIdx < chars.length - 1) {
          const balanced = cleanJoin(chars.slice(0, bestIdx).join(''), chars.slice(bestIdx).join(''));
          if (balanced.length === 2 && textPx(balanced[0], fontSize) <= maxWidthPx + fontSize * 1.5 && textPx(balanced[1], fontSize) <= maxWidthPx + fontSize * 1.5) {
            return balanced;
          }
        }
      }
    }
    return lines.length === 2 ? cleanJoin(lines[0], lines[1]) : lines;
  };

  const measureNode = (node, level, idPath) => {
    const rawLabel = String(node.label || '').replace(/(?:\u2026|\.{2,})\s*$/u, '').trim() || node.label || '';
    const fontSize = level === 0 ? 13.5 : 12.5;
    const maxTextPx = level === 0 ? 236 : (level === 1 ? 256 : 284);
    const labelLines = wrapLabelLines(rawLabel, maxTextPx, fontSize);
    const maxLinePx = Math.max(...labelLines.map(line => [...line].reduce((sum, ch) => sum + charPx(ch, fontSize), 0)), 56);
    const hasTime = Boolean(node.seek && node.timeText);
    const timeBadgeWidth = hasTime ? Math.max(46, node.timeText.length * 7.6 + 10) : 0;
    const padX = 12;
    const timeGap = hasTime ? 14 : 0;
    const boxWidth = Math.ceil(padX * 2 + maxLinePx + timeGap + timeBadgeWidth);
    const lineHeight = level === 0 ? 19 : 18;
    const boxHeight = Math.max(30, labelLines.length * lineHeight + 14);
    const isCollapsed = collapsed.has(idPath);
    const kids = isCollapsed ? [] : (node.children || []);
    const measuredKids = kids.map((child, idx) => measureNode(child, level + 1, `${idPath}.${idx}`));
    return {
      node,
      level,
      idPath,
      isCollapsed,
      labelLines,
      fontSize,
      lineHeight,
      boxWidth,
      boxHeight,
      hasTime,
      timeBadgeWidth,
      hasChildren: Boolean(node.children?.length),
      children: measuredKids,
    };
  };

  const draw = () => {
    svg.replaceChildren();
    const viewport = createSvg('g', { transform: `translate(${panX},${panY}) scale(${scale})` });
    svg.append(viewport);

    const measuredRoot = measureNode(tree, 0, '0');
    const colMaxWidth = [];
    const colLeafBoxMax = [];
    const collectColWidths = m => {
      const toggleExtra = m.hasChildren ? 18 : 0;
      colMaxWidth[m.level] = Math.max(colMaxWidth[m.level] || 0, m.boxWidth + toggleExtra);
      if (!m.hasChildren) colLeafBoxMax[m.level] = Math.max(colLeafBoxMax[m.level] || 0, m.boxWidth);
      for (const child of m.children) collectColWidths(child);
    };
    collectColWidths(measuredRoot);
    // Align leaf node boxes cleanly in the same depth column so right edges & timestamps line up
    const normalizeLeafWidths = m => {
      if (!m.hasChildren && colLeafBoxMax[m.level] && m.level >= 2) {
        m.boxWidth = colLeafBoxMax[m.level];
      }
      for (const child of m.children) normalizeLeafWidths(child);
    };
    normalizeLeafWidths(measuredRoot);

    const colGap = 52;
    const colX = [];
    let accX = 0;
    for (let i = 0; i < colMaxWidth.length; i += 1) {
      colX[i] = accX;
      accX += colMaxWidth[i] + colGap;
    }

    const rowGap = 12;
    let cursorY = 18;

    const place = m => {
      m.x = colX[m.level] || 0;
      if (!m.children.length) {
        m.y = cursorY + m.boxHeight / 2;
        cursorY += m.boxHeight + rowGap;
      } else {
        m.children.forEach((child, idx) => {
          place(child);
          if (idx < m.children.length - 1) {
            // Distinct breathing gap between section branches (level 0 -> 1) and topic groups (level 1 -> 2)
            if (m.level === 0) cursorY += 26;
            else if (m.level === 1) cursorY += 10;
          }
        });
        const firstY = m.children[0].y;
        const lastY = m.children.at(-1).y;
        m.y = (firstY + lastY) / 2;
      }
      return m;
    };
    place(measuredRoot);

    const renderNode = m => {
      const startEdgeX = m.x + m.boxWidth + (m.hasChildren ? 16 : 2);
      for (const child of m.children) {
        const endEdgeX = child.x - 2;
        const ctrlOffset = Math.max(24, (endEdgeX - startEdgeX) * 0.5);
        const path = createSvg('path', {
          d: `M ${startEdgeX} ${m.y} C ${startEdgeX + ctrlOffset} ${m.y}, ${endEdgeX - ctrlOffset} ${child.y}, ${endEdgeX} ${child.y}`,
          fill: 'none',
          stroke: 'var(--map-edge, #B8AEA0)',
          'stroke-width': '1.4',
        });
        viewport.append(path);
        renderNode(child);
      }

      const group = createSvg('g', {
        class: 'wd-fallback-node',
        'data-node-id': m.idPath,
        transform: `translate(${m.x},${m.y})`,
      });
      const isRoot = m.level === 0;
      const isBranch = m.level === 1;
      const rect = createSvg('rect', {
        x: 0,
        y: -Math.round(m.boxHeight / 2),
        width: m.boxWidth,
        height: m.boxHeight,
        rx: 4,
        fill: isRoot
          ? 'var(--map-root-bg, #1E3A5F)'
          : isBranch
            ? 'var(--map-branch-bg, #F2EFE8)'
            : 'var(--map-node-bg, #FAF8F4)',
        stroke: isRoot
          ? 'var(--map-root-bg, #1E3A5F)'
          : isBranch
            ? 'var(--map-branch-border, #B8AEA0)'
            : 'var(--map-node-border, #D5CEC2)',
        'stroke-width': isRoot ? '0' : '1',
      });

      const firstLineY = m.labelLines.length === 1
        ? 4.5
        : -Math.round(((m.labelLines.length - 1) * m.lineHeight) / 2) + 4.5;
      const text = createSvg('text', {
        x: 12,
        y: firstLineY,
        fill: isRoot ? 'var(--map-root-text, #FAF8F4)' : 'var(--map-text, #1C1B19)',
        'font-size': String(m.fontSize),
        'font-weight': isRoot ? '600' : (isBranch ? '600' : '400'),
        'font-family': isRoot
          ? '"Songti SC","Noto Serif SC","STSong",Georgia,serif'
          : '-apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif',
      });
      if (m.labelLines.length === 1) {
        text.textContent = m.labelLines[0];
      } else {
        m.labelLines.forEach((line, idx) => {
          const tspan = createSvg('tspan', { x: 12, dy: idx === 0 ? 0 : m.lineHeight });
          tspan.textContent = line;
          text.append(tspan);
        });
      }
      group.append(rect, text);

      if (m.hasTime) {
        const link = createSvg('a', {
          href: `#wd-seek-${encodeURIComponent(m.node.seek.sectionId)}-${m.node.seek.seconds}`,
          'data-seek-time': m.node.timeText,
        });
        const badge = createSvg('text', {
          x: m.boxWidth - 12,
          y: 4,
          'text-anchor': 'end',
          fill: 'var(--map-link, #1E3A5F)',
          'font-size': '11.5',
          'font-weight': '600',
          'font-family': 'ui-monospace,SFMono-Regular,Menlo,monospace',
          style: 'cursor:pointer;text-decoration:underline;',
        });
        badge.textContent = m.node.timeText;
        link.append(badge);
        link.addEventListener('click', ev => {
          ev.preventDefault();
          ev.stopPropagation();
          onSeek?.(m.node.seek);
        });
        group.append(link);
      }

      if (m.hasChildren) {
        const toggle = createSvg('circle', {
          cx: m.boxWidth + 9,
          cy: 0,
          r: 5.5,
          fill: m.isCollapsed ? 'var(--map-link, #1E3A5F)' : 'var(--map-node-bg, #FAF8F4)',
          stroke: 'var(--map-link, #1E3A5F)',
          'stroke-width': '1.4',
          style: 'cursor:pointer;',
          'data-toggle-node': m.idPath,
        });
        toggle.addEventListener('click', ev => {
          ev.stopPropagation();
          if (collapsed.has(m.idPath)) collapsed.delete(m.idPath);
          else collapsed.add(m.idPath);
          draw();
        });
        group.append(toggle);
      }
      viewport.append(group);
    };
    renderNode(measuredRoot);

    const totalWidth = Math.max(820, accX + 24);
    const totalHeight = Math.max(360, cursorY + 40);
    svg.setAttribute('viewBox', `0 0 ${totalWidth} ${totalHeight}`);
  };

  const onWheel = ev => {
    ev.preventDefault();
    scale = Math.min(2.2, Math.max(0.45, scale * (ev.deltaY > 0 ? 0.9 : 1.1)));
    draw();
  };
  const onPointerDown = ev => {
    if (ev.target?.closest?.('a,circle')) return;
    dragging = true; startX = ev.clientX - panX; startY = ev.clientY - panY;
  };
  const onPointerMove = ev => {
    if (!dragging) return;
    panX = ev.clientX - startX; panY = ev.clientY - startY; draw();
  };
  const onPointerUp = () => { dragging = false; };
  svg.addEventListener('wheel', onWheel, { passive: false });
  svg.addEventListener('mousedown', onPointerDown);
  svg.addEventListener('mousemove', onPointerMove);
  svg.addEventListener('mouseup', onPointerUp);
  svg.addEventListener('mouseleave', onPointerUp);
  draw();
  return {
    engine: 'fallback-svg',
    fit() { scale = 1; panX = 28; panY = 28; draw(); },
    zoomIn() { scale = Math.min(2.2, Number((scale * 1.15).toFixed(2))); draw(); },
    zoomOut() { scale = Math.max(0.45, Number((scale / 1.15).toFixed(2))); draw(); },
    destroy() {
      svg.removeEventListener('wheel', onWheel);
      svg.removeEventListener('mousedown', onPointerDown);
      svg.removeEventListener('mousemove', onPointerMove);
      svg.removeEventListener('mouseup', onPointerUp);
      svg.removeEventListener('mouseleave', onPointerUp);
    },
  };
}

export async function renderKnowledgeMindmap({ svg, markdown, onSeek, importer, skipCdn = false } = {}) {
  if (!svg) return { engine: 'none', fit() {}, zoomIn() {}, zoomOut() {}, destroy() {} };
  const handleLinkClick = ev => {
    const anchor = ev.target?.closest?.('a[href^="#wd-seek-"]');
    if (!anchor) return;
    const parsed = parseSeekHref(anchor.getAttribute('href'));
    if (!parsed) return;
    ev.preventDefault();
    ev.stopPropagation();
    onSeek?.(parsed);
  };

  if (!skipCdn) {
    const engine = await loadMarkmapEngine({ importer });
    if (engine) {
      try {
        svg.replaceChildren();
        const transformer = new engine.Transformer();
        const { root } = transformer.transform(String(markdown ?? ''));
        const mm = engine.Markmap.create(svg, { autoFit: true, duration: 200 }, root);
        svg.addEventListener('click', handleLinkClick);
        return {
          engine: 'markmap',
          source: engine.source,
          fit() { try { mm?.fit?.(); } catch { /* ignore */ } },
          zoomIn() { try { mm?.rescale?.(1.15); } catch { /* ignore */ } },
          zoomOut() { try { mm?.rescale?.(1 / 1.15); } catch { /* ignore */ } },
          destroy() {
            svg.removeEventListener('click', handleLinkClick);
            try { mm?.destroy?.(); } catch { /* ignore */ }
          },
        };
      } catch {
        // Fall through to built-in SVG fallback
      }
    }
  }
  return wdKmapRenderFallbackSvg(svg, markdown, onSeek);
}
