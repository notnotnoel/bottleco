"""Bug fix list (27 Oct) checks. Run: python3 fixes.py http://127.0.0.1:8000/
1. +10 min moves the clock 10 minutes, on desktop and phone.
2. KPI tiles keep one height while time moves (warnings come and go).
3. Every sparkline has its dashed warning line.
4. Time machine (13 Dec): one-row machine above the app window, speed and More menus, T folds the tape. Phone: compact machine; the page never scrolls sideways; the RCA sheet fits the screen.
5. Agent trace log (top right) lists each run in plain words, fits the phone.
6. Data Explorer: the answer leads with the direct answer, the chat snaps to its start; an aggregate question gets an aggregate answer; an off-topic question after a real one gets "not about Line 1 or Line 2".
"""
import sys

from playwright.sync_api import sync_playwright

U = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:8000/'
T = lambda d, h, m: (d - 1) * 1440 + h * 60 + m - 360  # noqa: E731
fails = []


def check(ok, what):
    print(('PASS ' if ok else 'FAIL ') + what)
    if not ok:
        fails.append(what)


def ask(pg, q):
    n = pg.locator('.msg.in').count()
    pg.fill('input[aria-label="Ask a question"]', q); pg.keyboard.press('Enter')
    pg.wait_for_function(f"document.querySelectorAll('.msg.in').length > {n} && !document.querySelector('.bub.typing')", timeout=90000)
    pg.wait_for_timeout(400)
    return pg.locator('.msg.in').last.inner_text()


with sync_playwright() as p:
    b = p.chromium.launch()
    pg = b.new_page(viewport={'width': 1360, 'height': 860}); pg.goto(U); pg.wait_for_selector('.lcard')
    pg.wait_for_function('window.__bottleco && window.__bottleco.clock.current.playing'); pg.evaluate('window.__bottleco.toggle(false)')  # the app autoplays on load
    pg.evaluate(f'window.__bottleco.seek({T(10, 9, 0)})'); pg.wait_for_timeout(1200)
    pg.click('.tmt button[aria-label="Forward 10 minutes"]'); pg.wait_for_timeout(500)
    check(pg.locator('.ht').inner_text() == '09:10', '+10 min on desktop')
    pg.evaluate('window.__bottleco.setRate(10); window.__bottleco.toggle(true)'); pg.wait_for_timeout(700)
    t0 = pg.evaluate('window.__bottleco.clock.current.t'); pg.click('.tmt button[aria-label="Forward 10 minutes"]'); t1 = pg.evaluate('window.__bottleco.clock.current.t')
    pg.evaluate('window.__bottleco.toggle(false)')
    check(9.5 <= t1 - t0 <= 12.5, '+10 min while playing (moved %.1f min)' % (t1 - t0))
    check(pg.locator('.tm').bounding_box()['y'] + pg.locator('.tm').bounding_box()['height'] < pg.locator('.win').bounding_box()['y'], 'time machine sits above the app window')
    pg.click('.spdk'); pg.locator('.menu [role=menuitemradio]', has_text='5×').click(); pg.wait_for_timeout(200)
    check(abs(pg.evaluate('window.__bottleco.clock.current.rate') - 5) < 1e-6 and pg.locator('.spdk').inner_text().startswith('5×'), 'speed menu sets 5x')
    pg.keyboard.press('t'); pg.wait_for_timeout(500)
    check(pg.locator('.tm.folded').count() == 1 and not pg.locator('.tape').is_visible(), 'T folds the time machine tape')
    pg.keyboard.press('t'); pg.wait_for_timeout(500)
    check(pg.locator('.tape').is_visible(), 'T unfolds the tape')
    hs = set()
    for k in range(40):
        pg.evaluate(f'window.__bottleco.seek({T(3, 9, 0)}+{k * 7})'); pg.wait_for_timeout(100)
        hs.add(tuple(round(x) for x in pg.evaluate("[...document.querySelectorAll('.lcard .tile')].map(e=>e.getBoundingClientRect().height)")))
    check(len(hs) == 1, 'tile heights stay the same (%d sets seen)' % len(hs))
    check(pg.locator('.tile svg line.lim').count() == pg.locator('.tile').count(), 'warning line on every sparkline')
    a1 = ask(pg, "What's happening on line 1 now?")
    a2 = ask(pg, 'why is red a color')
    check('not about Line 1 or Line 2' in a2, 'off-topic question after a real one: ' + a2[:70])
    a3 = ask(pg, 'Which day had the highest output on Line 2?')
    check('Highest bottles made per day' in a3 or 'highest' in a3.lower(), 'aggregate answer: ' + a3[:90])
    a4 = ask(pg, 'What incident had the highest impact on production?'); pg.wait_for_timeout(700)
    check(a4.startswith('The incident with the highest impact was RCA'), 'direct answer first: ' + a4[:70])
    gap = pg.evaluate("(()=>{const b=document.querySelector('.chat'), q=[...b.querySelectorAll('[data-q]')].pop(); return q.getBoundingClientRect().top-b.getBoundingClientRect().top})()")
    check(0 <= gap <= 20, 'chat snaps to the start of the answer (gap %d px)' % gap)
    pg.click('.tracebtn'); pg.wait_for_timeout(300)
    entries = pg.locator('.tracep .te').count()
    first = pg.locator('.tracep .te').first.inner_text()
    check(entries >= 5 and 'Read question' in first and 'Wrote answer' in first, 'trace log lists each run and its steps (%d entries)' % entries)
    pg.keyboard.press('Escape'); pg.wait_for_timeout(200)
    check(pg.locator('.tracep').count() == 0, 'trace panel closes with Esc')
    pg.evaluate("document.documentElement.setAttribute('data-theme','light')"); pg.click('button[aria-label="Appearance"]'); pg.wait_for_timeout(300)

    ph = b.new_page(viewport={'width': 390, 'height': 844}, device_scale_factor=2, has_touch=True, is_mobile=True)
    ph.goto(U); ph.wait_for_selector('.lcard', state='attached'); ph.wait_for_function('window.__bottleco && window.__bottleco.clock.current.playing'); ph.evaluate('window.__bottleco.toggle(false)'); ph.evaluate(f'window.__bottleco.seek({T(10, 9, 0)})'); ph.wait_for_timeout(1500)
    ph.tap('button[aria-label="More time controls"]'); ph.wait_for_timeout(300)
    ph.tap('.menu button[aria-label="Forward 10 minutes"]'); ph.wait_for_timeout(500)  # the menu stays open for more jumps
    check(ph.locator('.ht').inner_text() == '09:10', '+10 min on phone')
    dr = ph.locator('.tm').bounding_box()
    check(dr['height'] < 150, 'phone time machine is compact (%d px)' % dr['height'])
    check(ph.locator('.menu .mi').count() == 4, 'More menu has 4 rows')
    ph.locator('.menu .mi', has_text='Next warning').tap(); ph.wait_for_timeout(500)
    check(ph.locator('.ht').inner_text() != '09:10', 'Next warning from More moves the clock')
    ph.tap('.tracebtn'); ph.wait_for_timeout(300)
    bb = ph.locator('.tracep').bounding_box()
    check(bb['x'] >= 8 and bb['x'] + bb['width'] <= 390 - 8 and ph.evaluate('document.documentElement.scrollWidth') <= 390, 'trace panel fits the phone screen')
    ph.tap('.tracebtn'); ph.wait_for_timeout(200)
    ph.tap('nav.tabs button:nth-child(2)'); ph.wait_for_timeout(400); ph.locator('.rpill').first.tap(); ph.wait_for_selector('.sheet .blk'); ph.wait_for_timeout(800)
    sw = ph.evaluate("[document.querySelector('.sheet .sbody').scrollWidth, document.querySelector('.sheet .sbody').clientWidth, document.documentElement.scrollWidth, innerWidth]")
    check(sw[0] <= sw[1] and sw[2] <= sw[3], 'RCA sheet fits the phone screen %s' % sw)
    b.close()
print('ALL PASS' if not fails else '%d FAIL' % len(fails))
sys.exit(1 if fails else 0)
