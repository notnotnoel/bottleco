"""Regression tests for the December 2026 security and integrity review."""
import pytest
from fastapi.testclient import TestClient

from bottleco import api as A
from bottleco import numcheck
from bottleco.alerts import scan
from bottleco.explorer_engine import Explorer, seen_comment, seen_minutes
from bottleco.rca import Engine
from bottleco.settings import defaults, validate


@pytest.fixture(scope='module')
def c():
    return TestClient(A.app)


@pytest.fixture(scope='module')
def ex(store):
    S = defaults()
    eng = Engine(store, S, scan(store, S))
    e = Explorer(eng)
    e.S = S
    return e


def ask(ex, q, now):
    P = ex.rule_plan(q, now)
    return ex.answer_plan(P, None if P.get('abstain') else ex.rule_intent(P), now, q)


# ---------------- answers never show data after the time bar
def test_ongoing_stop_is_cut_at_the_time_bar(store, ex):
    e = next(e for e in store.evL[0] if not e['planned'] and e['minutes'] >= 6 and e['comment'])
    now = e['start'] + 2
    assert seen_minutes(e, now) == 3 and seen_comment(e, now) == ''
    ans = ask(ex, 'What happened on Line 1 in the last hour?', now)
    rows = [r for r in ans['raw']['rows'] if r[0] == e['id']]
    assert rows and rows[0][3] == 3 and not rows[0][6]
    assert str(e['minutes']) + ' min' not in ans['text'] and e['comment'] not in ans['text']


def test_forged_chat_range_after_now_is_refused(ex):
    now = 3000
    hist = [{'lines': [0], 'measure': 'output', 'range': [now + 100, now + 500], 'label': 'later'}]
    P = ex.rule_plan('and Line 2?', now, hist)
    assert (P.get('abstain') or {}).get('why') == 'after' or (P.get('range') or [0, 0])[1] <= now


def test_forged_chat_range_is_clipped_to_now(ex):
    now = 3000
    hist = [{'lines': [0], 'measure': 'output', 'range': [now - 100, now + 500], 'label': 'span'}]
    P = ex.rule_plan('and Line 2?', now, hist)
    assert P.get('abstain') or P['range'][1] <= now


def test_past_days_exclude_the_unfinished_day(ex):
    now = 9 * 1440 + 7 * 60        # 10 Sep 13:00 (day blocks start 06:00)
    ans = ask(ex, 'What was the overall score of Line 1 this shift?', now)
    assert not any('10 Sep' in x for x in ans['lens']['past'])


# ---------------- number check
def test_numbers_swapped_between_lines_fail():
    ok, _ = numcheck.check('Line 1 lost 24 min. Line 2 lost 9 min.', 'Line 1 lost 9 min. Line 2 lost 24 min.')
    assert not ok


def test_duplicate_numbers_must_match_counts():
    assert not numcheck.check('Made 5 and 5.', 'Made 5.')[0]
    assert not numcheck.check('Made 5.', 'Made 5 and 5.')[0]
    assert numcheck.check('Line 1 lost 24 min. Line 2 lost 9 min.', 'Line 1 lost 24 minutes, and Line 2 lost 9 minutes.')[0]


# ---------------- API guards
def test_health_reveals_nothing(c):
    assert c.get('/api/health').json() == {'ok': True}


def test_bad_settings_are_400(c):
    for bad in ({'brain': 'x'}, {'brain': float('nan')}, {'nope': 1}, {'brain': True}):
        r = c.post('/api/scan', content=__import__('json').dumps({'settings': bad}, allow_nan=True), headers={'content-type': 'application/json'})
        assert r.status_code in (400, 422), bad


def test_settings_are_capped_for_public_visitors():
    S = A.public_settings(validate({'brain': 2, 'retries': 3}))
    assert S['brain'] <= A.MAX_BRAIN and S['retries'] <= A.MAX_RETRIES
    assert defaults()['brain'] == 0


def test_large_body_is_refused(c):
    r = c.post('/api/scan', content=b'{"settings":{},"x":"' + b'a' * (70 * 1024) + b'"}', headers={'content-type': 'application/json'})
    assert r.status_code == 413


def test_proxy_secret_blocks_direct_calls(c, monkeypatch):
    monkeypatch.setattr(A, 'PROXY_SECRET', 's3cret')
    assert c.get('/api/health').status_code == 404
    assert c.get('/api/health', headers={'x-bottleco-proxy-secret': 'wrong'}).status_code == 404
    assert c.get('/api/health', headers={'x-bottleco-proxy-secret': 's3cret'}).status_code == 200


def test_forwarded_ip_cannot_be_spoofed_without_the_proxy(monkeypatch):
    monkeypatch.setattr(A, 'PROXY_SECRET', '')

    class R:
        client = None
        headers = {'cf-connecting-ip': '1.1.1.1', 'x-forwarded-for': '9.9.9.9, 203.0.113.5'}
    assert A.visitor(R) == '203.0.113.5'
    monkeypatch.setattr(A, 'PROXY_SECRET', 'set')
    assert A.visitor(R) == '1.1.1.1'


def test_budget_reserves_before_spending(monkeypatch):
    monkeypatch.setattr(A, 'DAILY_USD', 1.0)
    s = A.Spend()
    assert s.reserve(0.6)
    assert not s.reserve(0.6)            # a parallel request cannot overshoot the cap
    s.settle(0.6, 0.1)
    assert abs(s.left() - 0.9) < 1e-9 and s.reserve(0.6)


def test_report_rate_limit_is_separate_from_polling():
    A._hits.clear()
    assert all(A.rate_ok('all', '198.51.100.1', 5) for _ in range(5))
    assert not A.rate_ok('all', '198.51.100.1', 5)
    assert A.rate_ok('model', '198.51.100.1', 5)
