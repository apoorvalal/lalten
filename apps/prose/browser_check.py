from playwright.sync_api import sync_playwright
import sys
url=sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:18796/prose/'
with sync_playwright() as lib:
    browser=lib.chromium.launch(executable_path='/usr/bin/google-chrome',headless=True)
    page=browser.new_page(viewport={'width':1260,'height':910})
    requests=[]; errors=[]
    page.on('request',lambda r:requests.append(r.post_data) if r.method=='POST' else None)
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.on('console',lambda msg:errors.append(msg.text) if msg.type=='error' and not msg.location['url'].endswith('/favicon.ico') else None)
    assert page.goto(url+'#how-scoring-works').ok
    assert page.locator('#walk').is_visible()
    page.click('#back')
    assert page.locator('#detector').is_visible()
    page.locator('#scoreTab').press('ArrowRight')
    assert page.locator('#walk').is_visible() and 'Score a passage' in page.inner_text('#walkIntro')
    assert not requests
    page.click('#back')
    page.click('#example')
    initial=page.input_value('#text')
    for key,part,pct in [('recht','-6.643','0.13%'),('pooled','1.411','80.39%'),('experts','5.94%','88.30%')]:
        if key=='recht': page.click('#run')
        else: page.select_option('#model',key)
        page.locator('#status strong').wait_for(state='visible',timeout=60000)
        page.click('#walkTab')
        assert part in page.inner_text('#walk') and pct in page.inner_text('#decision')
        assert page.inner_text('#segments')=='51 words · 58 tokens · 1 window'
        assert page.locator('#walk li').count()==5
        assert not page.locator('#detector').is_visible()
        print(key,page.inner_text('#decision'),page.inner_text('#fit'),flush=True)
        page.locator('#walkTab').press('Home')
        assert page.input_value('#text')==initial
    assert len(requests)==2
    page.fill('#text','A different passage.')
    page.click('#walkTab')
    assert not page.inner_text('#decision') and not page.inner_text('#segments')
    page.click('#back')
    page.select_option('#model','experts')
    page.fill('#text','The train left at noon.')
    page.click('#run')
    page.locator('#status strong').wait_for(state='visible',timeout=60000)
    page.click('#walkTab')
    assert page.inner_text('#sent').startswith('Requested Genre experts')
    assert len(requests)==3 and not errors,errors
    print('PASS',url,'walkthrough, API, in-page reuse, keyboard navigation and invalidation')
    browser.close()
