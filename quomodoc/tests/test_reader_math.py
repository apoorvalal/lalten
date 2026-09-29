"""Browser regressions: rendering, stable annotations, and script isolation.

Run with: uv run --with pytest --with playwright python -m pytest tests -q
Uses installed Chrome. QUOMODOC_TEST_PAPER optionally exercises a real export.
"""
import os
import sys
import threading
from pathlib import Path

import pytest
from playwright.sync_api import sync_playwright
from werkzeug.serving import make_server

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import main


HTML = r'''<!doctype html><html><head><title>Math fixture</title></head><body>
<script>window.uploadedScriptRan=true;parent.uploadedScriptRan=true</script>
<p id="before">Before the equation.</p>
<p id="mixed">A coefficient <span class="math inline">\(\hat{\beta}=2\)</span> and its interpretation.</p>
<p><span class="math display">\[p_j=\frac{\exp(V_j)}{\sum_k\exp(V_k)}\]</span></p>
<p id="after">After the equation: a stable annotation.</p>
<button id="untrusted" onclick="parent.uploadedScriptRan=true">Untrusted event</button>
</body></html>'''


@pytest.fixture
def site(tmp_path, monkeypatch):
    monkeypatch.setattr(main, 'DB_PATH', tmp_path / 'test.db')
    main.save_document('Math fixture', 'math', HTML)
    if os.environ.get('QUOMODOC_TEST_PAPER'):
        main.save_document('Paper', 'paper', Path(os.environ['QUOMODOC_TEST_PAPER']).read_text())
    server = make_server('127.0.0.1', 0, main.app, threaded=True)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    yield f'http://127.0.0.1:{server.server_port}'
    server.shutdown()
    thread.join()


@pytest.fixture(scope='module')
def browser():
    with sync_playwright() as p:
        instance = p.chromium.launch(channel='chrome', headless=True)
        yield instance
        instance.close()


@pytest.fixture
def page(browser, site):
    context = browser.new_context()
    page = context.new_page()
    page.goto(site + '/quomodoc/docs/math', wait_until='load')
    page.wait_for_function("document.getElementById('docframe').contentDocument.documentElement.dataset.quomodocMathReady === 'true'")
    yield page
    context.close()


def canonical(page):
    return page.evaluate("QuomodocMath.textNodes(document.getElementById('docframe').contentDocument.body).map(n=>n.data).join('')")


def test_typesetting_preserves_source_and_script_sandbox(page, site):
    doc = page.frames[1]
    assert doc.locator('.math .katex').count() == 2
    assert doc.locator('.katex-error').count() == 0
    assert page.locator('iframe').get_attribute('sandbox') == 'allow-same-origin'
    before = canonical(page)
    raw = page.context.new_page()
    raw.goto(site + '/quomodoc/raw/math')
    original = raw.evaluate("""() => {
      const walker=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT,{acceptNode:n=>n.parentElement.closest('script,style,noscript')?NodeFilter.FILTER_REJECT:NodeFilter.FILTER_ACCEPT});
      let text='';while(walker.nextNode())text+=walker.currentNode.data;return text;
    }""")
    assert before == original
    doc.locator('#untrusted').click()
    assert page.evaluate('window.uploadedScriptRan || false') is False
    assert doc.evaluate('window.uploadedScriptRan || false') is False
    raw.close()
    css = page.request.get(site + '/quomodoc/assets/katex/katex.min.css')
    assert css.ok
    assert page.request.get(site + '/quomodoc/assets/katex/fonts/KaTeX_Main-Regular.woff2').ok
    csp = page.request.get(site + '/quomodoc/raw/math').headers['content-security-policy']
    script_policy = next(p for p in csp.split(';') if p.strip().startswith('script-src'))
    assert "'self'" not in script_policy and "'unsafe-inline'" not in script_policy
    assert page.request.get(site + '/quomodoc/assets/katex/%2e%2e/main.py').status == 404


@pytest.mark.parametrize('selection,expected', [
    ('after', 'After the equation: a stable annotation.'),
    ('math', r'\(\hat{\beta}=2\)'),
    ('mixed', r'A coefficient \(\hat{\beta}=2\) and its interpretation.'),
])
def test_comment_selection_save_reload_and_resolution(page, selection, expected):
    source = canonical(page)
    page.evaluate("""which => {
      const doc=document.getElementById('docframe').contentDocument;
      const range=doc.createRange();
      if(which==='math') {
        // A visual selection inside KaTeX maps to the complete source formula.
        const node=doc.querySelector('.quomodoc-math-rendered .katex-html .mord').firstChild;
        range.selectNodeContents(node);
      } else range.selectNodeContents(doc.getElementById(which));
      const selection=doc.getSelection();selection.removeAllRanges();selection.addRange(range);
      captureSelection();
    }""", selection)
    pending = page.evaluate('pending')
    assert pending['quote'] == expected
    assert source[pending['start']:pending['end']] == expected
    page.locator('#selectionbar').click()
    page.locator('#body').fill('An anchored mathematical comment.')
    with page.expect_response(lambda r: r.request.method == 'POST' and r.url.endswith('/comments')) as response:
        page.locator('#commentForm button[type=submit]').click()
    saved = response.value.json()
    page.reload(wait_until='load')
    doc = page.frames[1]
    doc.locator(f'[data-quomodoc="{saved["id"]}"]').first.wait_for()
    assert canonical(page) == source
    assert page.locator('.comment .quote').inner_text() == '“' + expected + '”'
    assert doc.locator('.math .katex').count() == 2
    with page.expect_response(lambda r: r.url.endswith('/resolve')):
        page.get_by_role('button', name='Resolve', exact=True).click()
    page.locator('.comment.resolved').wait_for()
    with page.expect_response(lambda r: r.url.endswith('/resolve')):
        page.get_by_role('button', name='Reopen', exact=True).click()
    assert canonical(page) == source


def test_multiple_overlapping_comments_do_not_change_offsets(page):
    source = canonical(page)
    page.evaluate("""() => {
      const doc=document.getElementById('docframe').contentDocument;
      const all=QuomodocMath.textNodes(doc.body).map(n=>n.data).join('');
      const phrases=['Before the equation.','the equation.','A coefficient','After the equation: a stable annotation.'];
      const items=phrases.map((quote,id)=>({id,start_offset:all.indexOf(quote),end_offset:all.indexOf(quote)+quote.length}));
      QuomodocMath.applyHighlights(doc.body,items,()=>{});
      QuomodocMath.applyHighlights(doc.body,items,()=>{});
    }""")
    assert canonical(page) == source
    assert page.frames[1].locator('[data-quomodoc="3"]').count() == 1


@pytest.mark.skipif(not os.environ.get('QUOMODOC_TEST_PAPER'), reason='optional real Quarto export')
@pytest.mark.parametrize('size', [{'width':1440,'height':1000}, {'width':390,'height':844}])
def test_real_paper_desktop_and_mobile(browser, site, size):
    page = browser.new_page(viewport=size)
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.goto(site + '/quomodoc/docs/paper', wait_until='load')
    page.wait_for_function("document.getElementById('docframe').contentDocument.querySelectorAll('.math .katex').length===197")
    doc = page.frames[1]
    assert doc.locator('.katex-error').count() == 0
    assert doc.locator('.katex-display').count() == 35
    assert not errors
    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
    assert doc.evaluate('document.fonts.ready.then(()=>document.fonts.check("16px KaTeX_Main"))')
    original = page.evaluate("""html => {
      const doc=new DOMParser().parseFromString(html,'text/html');
      return QuomodocMath.textNodes(doc.body).map(n=>n.data).join('');
    }""", Path(os.environ['QUOMODOC_TEST_PAPER']).read_text())
    assert canonical(page) == original
    page.close()
