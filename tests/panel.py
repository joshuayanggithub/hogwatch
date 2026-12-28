# Runs on the desktop; start it with panel.sh.
import sys,os,re,time
from concurrent.futures import ThreadPoolExecutor
from playwright.sync_api import sync_playwright as sp
K=sys.argv[1]; D=sys.argv[2]; U=f'http://127.0.0.1:8392/{K}/'; O='/tmp/hogui/'
def ok(n,c,x=''): print('PASS' if c else 'FAIL',n,x,flush=True)
def rows(g,n):
    for _ in range(80):
        if g.locator('#list .row').count()==n: return
        g.wait_for_timeout(250)
    raise AssertionError(f'rows: {g.locator("#list .row").count()}, not {n}')
def page(b,dark,store=''):
    c=b.new_context(viewport={'width':360,'height':720},device_scale_factor=2,color_scheme='dark' if dark else 'light'); g=c.new_page(); g.er=[]
    g.on('pageerror',lambda e:g.er.append(str(e))); g.on('console',lambda m:g.er.append(m.text) if m.type=='error' else None)
    if store: g.add_init_script(f"if(!localStorage.hogwatch)localStorage.hogwatch={store!r}")
    g.goto(U); g.wait_for_selector('#list .row',timeout=60000); g.wait_for_timeout(2500); return g
CARDS='"cards":{"gpu":true,"disk":true,"net":true,"cpu":true,"temp":true}'
def origins(g,n):
    """The view By origin: open the biggest origin, a session if there is one, and the details."""
    if g.locator('#view button[aria-pressed=true]').inner_text()!='By origin': g.click('#view button:has-text("By origin")')
    g.wait_for_timeout(300); g.screenshot(path=O+n+'-origin.png',full_page=True)
    first=g.locator('#list button[data-org]').first; name=first.inner_text(); first.click(); g.wait_for_timeout(300)
    ok(n+' origin opens',g.locator('#list .row.sub').count()>0,name)
    s=g.locator('#list button[data-ses]')
    if s.count(): s.first.click(); g.wait_for_timeout(300); ok(n+' session opens',g.locator('#list .row.d2').count()>0,s.first.inner_text())
    rows=g.locator('#list .row.d2 .pn') if g.locator('#list .row.d2 .pn').count() else g.locator('#list .row.sub .pn')
    rows.first.click(); g.wait_for_selector('.info >> text=Parents',timeout=8000)
    t=g.locator('.info').first.inner_text(); ok(n+' details show origin and parents','Origin' in t and 'Parents' in t,t.replace('\n',' | ')[:160])
    ok(n+' details: no panel key',K not in g.content())
    g.screenshot(path=O+n+'-info.png',full_page=True)
    ok(n+' width fits',g.evaluate('document.documentElement.scrollWidth')<=360); ok('no page errors '+n,not g.er,g.er)
def job(which):
    t=time.time()
    try: work(which)
    finally: print('time',which,round(time.time()-t),'s',flush=True)
def work(which):
    with sp() as p:
        b=p.chromium.launch(executable_path='/usr/bin/google-chrome',headless=True)
        if which=='mac':
            g=page(b,False); g.screenshot(path=O+'mac-light.png',full_page=True); x=g.locator('#swap').inner_text(); ok('swap: size, reason and graph',bool(re.search(r'Swap\s+(⚠ )?[\d.]+ (MB|GB)|Not used',x)) and g.locator('#g-swap canvas').count()==1,x.replace('\n',' | '))
            g.click('.open >> nth=0'); g.hover('#g-cpu .u-over'); g.wait_for_timeout(300); ok('graph shows value',g.locator('#g-cpu .tip').inner_text()!='',g.locator('#g-cpu .tip').inner_text())
            r=g.locator('#list .sub').nth(1); r.hover(); g.wait_for_timeout(300); g.screenshot(path=O+'mac-open.png',full_page=True)
            for s in ('12 h','30 days','1 h'): g.click(f'#spans button:has-text("{s}")'); g.wait_for_timeout(1200)
            g.click('#sort button:has-text("CPU")'); ok('sort by CPU','%' in g.locator('#list .r').first.inner_text(),g.locator('#list .r').first.inner_text())
            ok('width fits',g.evaluate('document.documentElement.scrollWidth')<=360); ok('no page errors (mac)',not g.er,g.er)
            g.click('#sort button:has-text("Memory")'); g.fill('#find','cmux'); g.wait_for_timeout(400)
            ok('search finds by origin',g.locator('#list .row').count()>0,g.locator('#list .lab').last.inner_text()); g.fill('#find',''); g.wait_for_timeout(300)
            origins(g,'mac')
        if which=='org-dark':
            g=page(b,True,'{"view":"org"}'); origins(g,'mac-dark')
        if which=='desk-light':
            g=page(b,False,'{"pc":"%s","view":"org"}'%D); ok('every disk is visible without a click',g.locator('#places .place').count()>=4 and 'RAIDZ1' in g.locator('#places').inner_text(),g.locator('#places').inner_text().replace('\n',' | ')[:300]); g.click('#places .place >> nth=1'); g.wait_for_timeout(500); ok('a click shows the drives',g.locator('#cards .drive').count()>=5); origins(g,'desk-light')
        if which=='cards':
            g=page(b,True,'{'+CARDS+'}'); g.locator('#cards').screenshot(path=O+'mac-cards-dark.png'); ok('no page errors (cards)',not g.er,g.er)
            c=g.locator('#cards').inner_text().replace('\n',' | '); ok('Mac: GPU and kinds of cores',bool(re.search(r'GPU cores.*Drawing.*\d+%.*Memory in use.*fast cores.*efficient cores.*Programs.*System.*Load',c)) and g.locator('.cores i').count()>=2,c[:330])
        if which=='desk':
            g=page(b,True,'{"pc":"'+D+'",'+CARDS+'}'); g.screenshot(path=O+'desk-dark.png',full_page=True); ok('no page errors (desktop)',not g.er,g.er)
            c=g.locator('#cards').inner_text().replace('\n',' | '); ok('desktop: GPU and CPU details',bool(re.search(r'Memory.* of .*Power.*Clock.*MHz.*Processes with GPU memory.*threads.*Waits for the disk',c)),c[:260])
        if which=='jobs':
            c=b.new_context(viewport={'width':1200,'height':800}); g=c.new_page(); g.er=[]; g.on('pageerror',lambda e:g.er.append(str(e)))
            g.goto(U+'?window#jobs'); g.wait_for_selector('#q-gpu',timeout=20000); ok('jobs: three queues',g.locator('.q').count()==3,g.locator('#qs').inner_text().replace('\n',' | '))
            g.fill('#ask','xcodebuild -scheme A'); g.wait_for_selector('.reply'); ok('jobs: a command shows its place','Mac' in g.locator('.reply').inner_text(),g.locator('.reply').inner_text())
            n=[int(x) for x in g.locator('.node:not(.l) b').all_inner_texts()]; k=[int(x) for x in g.locator('.node.l b').all_inner_texts()]; t=g.locator('#headline').inner_text()
            ok('jobs: the diagram counts each command one time',sum(n)==sum(k) and (not n or str(sum(n)) in t),f'{t} | {k} | {n}'); ok('jobs: a bar for each command on the clock',g.locator('#time rect').count()==sum(n),g.locator('#time .lane').all_inner_texts())
            times=g.locator('.old .when').all_inner_texts(); ok('jobs: each finished one shows its time',bool(times) and all(re.search(r'\d+:\d\d',x) for x in times),times[:3])
            if g.locator('#time rect.no').count(): g.locator('#time rect.no').last.click(); g.wait_for_timeout(300); x=g.locator('.det').inner_text(); ok('jobs: a click on a bar shows its times','Started' in x and 'Better' in x,x.replace('\n',' | ')[:200])
            g.click('#which button:has-text("Not balanced")'); no=g.locator('.old .where').all_inner_texts(); ok('jobs: filter',all('not balanced' in x for x in no),len(no)); g.locator('#which button').nth(1).click()
            g.set_viewport_size({'width':360,'height':720}); g.wait_for_timeout(400); ok('jobs: the narrow panel fits, with the diagram',g.evaluate('document.documentElement.scrollWidth')<=360 and g.locator('.flow svg').count()==1); g.screenshot(path=O+'jobs-small.png',full_page=True); g.set_viewport_size({'width':1200,'height':800})
            if g.locator('.old').count(): g.locator('.old').first.click(); g.locator('[data-jobdo=log]').click(); g.wait_for_timeout(1500); ok('jobs: reason and output of an old job',g.locator('.kvs').count()==1 and len(g.locator('#log').inner_text())>3)
            g.screenshot(path=O+'jobs.png'); g.click('#gear'); g.wait_for_selector('[data-limit]',timeout=20000)
            f=g.locator('[data-limit=cooldown_min]').first; v=f.input_value(); f.fill('99999'); f.blur(); g.wait_for_selector('#saved.flag'); ok('settings: a wrong number is refused','1440' in g.locator('#saved').inner_text(),g.locator('#saved').inner_text())
            f.fill(v); f.blur(); g.wait_for_selector('#saved:text("Saved.")'); ok('settings: a number is saved',True,v); ok('settings: disk and swap',g.locator('[data-limit=disk_free_gb]').count()==2 and g.locator('[data-limit=swap_used_gb]').count()==1 and g.locator('[data-limit=swap_used_percent]').count()==1); ok('settings: job limits',g.locator('[data-queue]').count()==3); ok('settings: the hook is on',g.locator('[data-hook]').is_checked()); g.screenshot(path=O+'settings.png'); ok('no page errors (jobs)',not g.er,g.er)
        if which.startswith('stop'):
            pc='This Mac' if which=='stop-mac' else D; n=which
            g=page(b,False,'{"pc":"%s"}'%pc)
            for k in range(40):
                g.fill('#find','hogtest'); g.wait_for_timeout(500)
                if g.locator('#list .row').count()>=2: break
                g.wait_for_timeout(3000)
            c=g.locator('#list .row').count(); ok(n+' search finds both',c==2,c)
            r=g.locator('#list .row').first; r.hover(); r.locator('text=Force quit').click(); g.wait_for_selector('.sheet'); g.screenshot(path=O+n+'.png')
            g.click('.sheet >> text=Cancel'); ok(n+' cancel keeps it',g.locator('.sheet').count()==0 and g.locator('#list .row').count()==2)
            r=g.locator('#list .row').first; r.hover(); r.locator('text=Force quit').click(); g.click('.sheet .red'); rows(g,1); ok(n+' force quit',True)
            r=g.locator('#list .row').first; r.hover(); r.locator('button:text-is("Quit")').click(); rows(g,0); ok(n+' quit',True,g.locator('#say').inner_text())
            ok('no page errors '+n,not g.er,g.er)
        b.close()
def safe(w):
    try: job(w)
    except Exception as e: ok(w,False,str(e)[:400])
with ThreadPoolExecutor(8) as x: list(x.map(safe,['mac','org-dark','desk-light','cards','desk','jobs','stop-mac','stop-desk']))
