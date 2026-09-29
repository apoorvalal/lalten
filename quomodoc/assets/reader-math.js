/* Trusted parent-frame typesetting. Uploaded document scripts stay disabled. */
window.QuomodocMath = (() => {
  const rendered = new WeakSet();
  const sources = new WeakMap();
  const originals = new WeakMap();
  const formulas = new WeakMap();

  function ancestor(node, predicate) {
    for (let el = node.nodeType === 1 ? node : node.parentElement; el; el = el.parentElement) {
      if (predicate(el)) return el;
    }
    return null;
  }

  // KaTeX produces both visual HTML and accessibility MathML. Neither belongs
  // in annotation offsets: retain the exact original TeX as one hidden node.
  function textNodes(root) {
    const walker = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        return ancestor(node, el => rendered.has(el) || /^(SCRIPT|STYLE|NOSCRIPT)$/.test(el.tagName))
          ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT;
      }
    });
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    return nodes;
  }

  function render(doc, base) {
    if (!window.katex || formulas.has(doc)) return;
    const link = doc.createElement('link');
    link.rel = 'stylesheet';
    link.href = `${base}/assets/katex/katex.min.css`;
    doc.head.appendChild(link);
    const style = doc.createElement('style');
    style.textContent = '.quomodoc-math-rendered .katex-display{overflow-x:auto;overflow-y:hidden}';
    doc.head.appendChild(style);
    const items = [];
    for (const math of doc.querySelectorAll('.math')) {
      // Already typeset/static exports need no conversion.
      if (math.querySelector('.katex, math')) continue;
      const original = math.textContent;
      let tex = original.trim();
      if ((tex.startsWith('\\(') && tex.endsWith('\\)')) ||
          (tex.startsWith('\\[') && tex.endsWith('\\]')) ||
          (tex.startsWith('$$') && tex.endsWith('$$'))) tex = tex.slice(2, -2);
      else if (tex.startsWith('$') && tex.endsWith('$')) tex = tex.slice(1, -1);
      const visual = doc.createElement('span');
      visual.className = 'quomodoc-math-rendered';
      window.katex.render(tex, visual, {
        displayMode: math.classList.contains('display'),
        throwOnError: false, trust: false, maxExpand: 1000, maxSize: 100
      });
      const source = doc.createElement('span');
      source.hidden = true;
      source.style.setProperty('display', 'none', 'important');
      source.textContent = original;
      rendered.add(visual);
      sources.set(visual, source);
      originals.set(source, visual);
      math.replaceChildren(source, visual);
      items.push(visual);
    }
    formulas.set(doc, items);
    doc.documentElement.dataset.quomodocMathReady = 'true';
  }

  function boundary(root, container, offset, isEnd) {
    const visual = ancestor(container, el => rendered.has(el));
    if (visual) {
      container = sources.get(visual).firstChild;
      offset = isEnd ? container.data.length : 0;
    }
    const point = root.ownerDocument.createRange();
    point.setStart(container, offset);
    point.collapse(true);
    let total = 0;
    for (const node of textNodes(root)) {
      if (node === container) return total + offset;
      const other = root.ownerDocument.createRange();
      other.selectNodeContents(node);
      if (point.compareBoundaryPoints(Range.START_TO_START, other) <= 0) return total;
      total += node.data.length;
    }
    return total;
  }

  function absoluteRange(root, range) {
    return {
      start: boundary(root, range.startContainer, range.startOffset, false),
      end: boundary(root, range.endContainer, range.endOffset, true)
    };
  }

  function applyHighlights(root, comments, onClick) {
    const doc = root.ownerDocument;
    root.querySelectorAll('mark[data-quomodoc]').forEach(mark => {
      const parent = mark.parentNode;
      mark.replaceWith(...mark.childNodes);
      parent.normalize();
    });
    for (const visual of formulas.get(doc) || []) {
      delete visual.dataset.quomodoc;
      visual.style.background = '';
      visual.style.cursor = '';
      visual.onclick = null;
    }
    for (const comment of comments.filter(c => !c.orphaned).sort((a, b) => b.start_offset - a.start_offset)) {
      let total = 0;
      // Re-read after each highlight, as wrapping splits text nodes.
      for (const node of textNodes(root)) {
        const next = total + node.data.length;
        const start = Math.max(0, comment.start_offset - total);
        const end = Math.min(node.data.length, comment.end_offset - total);
        total = next;
        if (end <= start) continue;
        let mark = originals.get(node.parentElement);
        if (!mark) {
          const range = doc.createRange();
          range.setStart(node, start);
          range.setEnd(node, end);
          mark = doc.createElement('mark');
          range.surroundContents(mark);
        }
        mark.dataset.quomodoc = comment.id;
        mark.style.background = comment.resolved ? '#dce1e8' : '#ffe88b';
        mark.style.color = 'inherit';
        mark.style.cursor = 'pointer';
        mark.onclick = event => { event.stopPropagation(); onClick(comment.id); };
      }
    }
  }

  return {render, textNodes, absoluteRange, applyHighlights};
})();
