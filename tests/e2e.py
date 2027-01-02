# 브라우저 테스트 (Playwright, Chromium). 실행: python3 tests/e2e.py
# 3100: 로그인 켜진 Vercel 흉내 / 3101: 환경변수 없는 Vercel 흉내 / 3102: 정적 파일만 (로그인 서버 없음)
import json, os, re, subprocess, sys, time, urllib.request
from urllib.parse import urlparse, parse_qs, unquote
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
APP, NOENV, STATIC, GH = 'http://localhost:3100', 'http://localhost:3101', 'http://localhost:3102', 'http://127.0.0.1:3200'
APPX = 'http://localhost:3103'  # GitHub App 방식
APPD = 'http://localhost:3104'  # 마감일 저장소까지 연결
OUT = os.environ.get('E2E_OUT', '/tmp/e2e-shots'); os.makedirs(OUT, exist_ok=True)
APPP = 'http://localhost:3105'  # PR 알림까지 설정
results = []
def check(name, ok, detail=''):
    results.append((name, bool(ok), detail)); print(('PASS ' if ok else 'FAIL ') + name + ('' if ok else '  -> ' + str(detail)))

# ---------- 테스트 데이터 ----------
def issue(n, title, who, state='open', body='', labels=()):
    return {'number': n, 'title': title, 'state': state, 'state_reason': 'completed' if state == 'closed' else None, 'body': body,
            'assignees': [{'login': w, 'avatar_url': 'https://avatars.githubusercontent.com/u/%d?v=4' % (1 if w == 'alice' else 2)} for w in who],
            'labels': [{'name': l} for l in labels]}
ISSUES = [issue(1, '[Feature] 로그인 API', ['alice'], 'closed'), issue(2, '[Feature] 이슈 조회', ['alice'], body='## 선행\n- #1'),
          issue(3, '[Feature] 노선 화면', ['bob'], body='## 선행\n- #2'), issue(4, '<img src=x onerror="window.__xss=1">', ['bob'], body='선행: #3'),
          issue(5, '[Feature] 브랜치 감지', ['alice'], body='## 선행\n- 없음'), issue(6, '문서 정리', [])]
ISSUES.append({**issue(7, 'PR: 이슈 조회', ['alice']), 'pull_request': {'url': 'x'}, 'body': 'Closes #2'})
BRANCHES = [{'name': 'main'}, {'name': '5-branch-detect'}]
def ctl(**c):
    urllib.request.urlopen(urllib.request.Request(GH + '/__control', data=json.dumps(c).encode(), method='POST')).read()
def mstate(): return json.loads(urllib.request.urlopen(GH + '/__state').read())

# ---------- 서버 띄우기 ----------
procs = []
def spawn(cmd, env=None):
    p = subprocess.Popen(cmd, cwd=ROOT, env={**os.environ, **(env or {})}, stdout=subprocess.PIPE, stderr=subprocess.STDOUT); procs.append(p); return p
spawn(['node', 'tests/mock-github.mjs'], {'MOCK_PORT': '3200'})
spawn(['node', 'tools/dev-server.mjs'], {'PORT': '3100', 'GITHUB_CLIENT_ID': 'test-client-id', 'GITHUB_CLIENT_SECRET': 'test-client-secret',
      'SESSION_SECRET': 'e2e-session-secret-0123456789-abcdefghijk', 'APP_BASE_URL': APP, 'GITHUB_WEB_BASE_URL': GH, 'GITHUB_API_BASE_URL': GH})
spawn(['node', 'tools/dev-server.mjs'], {'PORT': '3103', 'GITHUB_CLIENT_ID': 'test-client-id', 'GITHUB_CLIENT_SECRET': 'test-client-secret', 'GITHUB_APP_SLUG': 'issuro-e2e',
      'SESSION_SECRET': 'e2e-session-secret-0123456789-abcdefghijk', 'APP_BASE_URL': APPX, 'GITHUB_WEB_BASE_URL': GH, 'GITHUB_API_BASE_URL': GH})
spawn(['node', 'tools/dev-server.mjs'], {'PORT': '3104', 'GITHUB_CLIENT_ID': 'test-client-id', 'GITHUB_CLIENT_SECRET': 'test-client-secret', 'KV_REST_API_URL': GH + '/__redis', 'KV_REST_API_TOKEN': 'test-redis-token',
      'SESSION_SECRET': 'e2e-session-secret-0123456789-abcdefghijk', 'APP_BASE_URL': APPD, 'GITHUB_WEB_BASE_URL': GH, 'GITHUB_API_BASE_URL': GH})
# 시험용으로만 만든 열쇠
VAPID = json.loads(subprocess.check_output(['node', '-e', "console.log(JSON.stringify(require('web-push').generateVAPIDKeys()))"], cwd=ROOT))
spawn(['node', 'tools/dev-server.mjs'], {'PORT': '3105', 'GITHUB_CLIENT_ID': 'test-client-id', 'GITHUB_CLIENT_SECRET': 'test-client-secret', 'GITHUB_APP_SLUG': 'issuro-e2e', 'KV_REST_API_URL': GH + '/__redis', 'KV_REST_API_TOKEN': 'test-redis-token',
      'VAPID_PUBLIC_KEY': VAPID['publicKey'], 'VAPID_PRIVATE_KEY': VAPID['privateKey'], 'GITHUB_WEBHOOK_SECRET': 'e2e-webhook-secret-0123456789',
      'SESSION_SECRET': 'e2e-session-secret-0123456789-abcdefghijk', 'APP_BASE_URL': APPP, 'GITHUB_WEB_BASE_URL': GH, 'GITHUB_API_BASE_URL': GH})
spawn(['node', 'tools/dev-server.mjs'], {'PORT': '3101'})
spawn([sys.executable, '-m', 'http.server', '3102', '--bind', '127.0.0.1'])
time.sleep(1.5)
ctl(repo={'name': 't/r', 'issues': ISSUES, 'branches': BRANCHES}); ctl(repo={'name': 'acme/app', 'org': True, 'issues': [], 'branches': []}); ctl(privateOrgs=['u-swagger']); ctl(repo={'name': 'acme/hidden', 'org': True, 'issues': [], 'branches': [], 'private': True}); ctl(repo={'name': 't/secret', 'issues': [issue(1, '비공개 이슈', ['alice'])], 'branches': [], 'private': True})

# ---------- 브라우저가 직접 부르는 api.github.com 흉내 (로그인 안 함 · 개인 토큰) ----------
direct = {'used': 0, 'log': [], 'force': None}
REPOS = {'t/r': (ISSUES, BRANCHES, False), 't/due': (ISSUES, BRANCHES, False), 't/secret': ([issue(1, '비공개 이슈', ['alice'])], [], True)}
CORS = {'access-control-allow-origin': '*', 'access-control-expose-headers': 'ETag, X-RateLimit-Limit, X-RateLimit-Remaining, X-RateLimit-Reset, X-RateLimit-Used, Retry-After'}
RESET = int(time.time()) + 1800
def gh_route(route):
    req = route.request
    if req.method == 'OPTIONS':
        return route.fulfill(status=204, headers={**CORS, 'access-control-allow-headers': 'Authorization, If-None-Match, Accept', 'access-control-allow-methods': 'GET, POST'})
    u = urlparse(req.url); m = re.match(r'^/repos/([^/]+)/([^/]+)/(issues|branches)$', u.path)
    auth = req.headers.get('authorization'); inm = req.headers.get('if-none-match')
    if u.path == '/graphql':  # 개인 토큰: 승인 안 된 PR + 승인된 내 PR
        return route.fulfill(status=200, headers={**CORS, 'content-type': 'application/json'}, body=json.dumps({'data': {'wait': {'issueCount': 0, 'nodes': []}, 'mine': {'issueCount': 2}}}))
    if u.path == '/search/issues':  # 승인 안 된 PR 검색 (일반 조회 한도와 따로)
        return route.fulfill(status=200, headers={**CORS, 'content-type': 'application/json', 'x-ratelimit-limit': '10', 'x-ratelimit-remaining': '9'}, body=json.dumps({'total_count': 0, 'items': []}))
    direct['log'].append({'auth': auth, 'path': u.path, 'inm': inm})
    limit = 5000 if auth else 60
    if not auth: direct['used'] += 1
    rh = {**CORS, 'x-ratelimit-limit': str(limit), 'x-ratelimit-remaining': str(max(0, limit - direct['used'])) if not auth else '4990', 'x-ratelimit-reset': str(RESET)}
    if direct['force'] == 'primary': return route.fulfill(status=403, headers={**rh, 'x-ratelimit-remaining': '0', 'content-type': 'application/json'}, body='{"message":"API rate limit exceeded"}')
    if direct['force'] == 'secondary': return route.fulfill(status=403, headers={**rh, 'retry-after': '30', 'content-type': 'application/json'}, body='{"message":"secondary"}')
    key = m.group(1) + '/' + m.group(2) if m else ''
    if key not in REPOS or (REPOS[key][2] and auth != 'Bearer pat-ok'): return route.fulfill(status=404, headers={**rh, 'content-type': 'application/json'}, body='{"message":"Not Found"}')
    page = int(parse_qs(u.query).get('page', ['1'])[0]); data = (REPOS[key][0] if m.group(3) == 'issues' else REPOS[key][1])[(page - 1) * 100: page * 100]
    etag = '"%x"' % (hash(json.dumps(data)) & 0xffffffff)
    if inm == etag: return route.fulfill(status=304, headers={**rh, 'etag': etag})
    route.fulfill(status=200, headers={**rh, 'etag': etag, 'content-type': 'application/json'}, body=json.dumps(data))

PNG = bytes.fromhex('89504e470d0a1a0a0000000d4948445200000001000000010806000000' '1f15c4890000000d49444154789c6360f8cfc0f01f0005000201e2a3f4' '0000000049454e44ae426082')
def setup_ctx(browser, vp=(1440, 900), bypass=True, **more):
    # 테스트 도구(wait_for_function)가 문자열 평가를 쓰므로 테스트에서만 CSP를 우회한다. CSP 자체는 아래에서 따로 확인한다.
    ctx = browser.new_context(viewport={'width': vp[0], 'height': vp[1]}, permissions=['clipboard-read', 'clipboard-write'], bypass_csp=bypass, **more)
    # 1분마다 도는 자동 확인이 다른 시험의 요청 수에 끼어들지 않게 멈춰 둔다. 자동 확인 시험은 주소에 #auto를 붙여 켠다
    ctx.add_init_script("{const si=window.setInterval;window.setInterval=(f,t,...a)=>t===60000&&location.hash!=='#auto'?0:si(f,t,...a)}")
    # 지하철 화면을 4초 보여 주는 것도 시험마다 기다리지 않게 건너뛴다. 그 시험은 주소에 #ride를 붙인다
    ctx.add_init_script("{const st=window.setTimeout,on=location.hash==='#ride';window.setTimeout=(f,t,...a)=>st(f,f&&f.name==='rideDone'&&!on?0:t,...a)}")
    # 처음 한 번 나오는 튜토리얼은 이미 본 것으로 둔다. 그 시험은 주소에 #tour를 붙인다
    ctx.add_init_script("try{if(location.hash!=='#tour')localStorage.setItem('issue-map:tour:','1')}catch{}")
    ctx.route('https://api.github.com/**', gh_route)
    ctx.route('https://avatars.githubusercontent.com/**', lambda r: r.fulfill(status=200, body=PNG, headers={'content-type': 'image/png'}))
    ctx.route('https://cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, body='', headers={'content-type': 'text/css'}))
    return ctx
def watch(page):
    page._errs, page._reqs = [], []
    page.on('pageerror', lambda e: page._errs.append(str(e)))
    page.on('console', lambda m: m.type == 'error' and page._errs.append(m.text))
    page.on('request', lambda r: page._reqs.append(r.url))
    return page
def loaded(page): page.wait_for_function("document.getElementById('status').textContent.includes('업데이트했어요')||document.getElementById('status').textContent.includes('방금 불러왔어요')||document.getElementById('status').textContent.includes('확인했어요')||document.getElementById('status').classList.contains('error')", timeout=15000)
def settled(page):
    # 열 때 한 번 도는 자동 확인과 PR 개수 조회까지 끝날 때까지 기다린다
    loaded(page)
    for _ in range(2):  # 막 시작한 요청은 바로 안 보일 수 있어 조금 뒤에 한 번 더 본다
        page.wait_for_function("async()=>{const q=await navigator.locks.query();return !loading&&!checking&&!q.held.length&&!q.pending.length}", timeout=15000); page.wait_for_timeout(250)
def press(page):
    # 로그인하지 않았으면 화면의 버튼. 로그인 · 개인 토큰이면 화면에 버튼이 없으니 새로 불러오기를 직접 부른다
    if page.locator('#refresh').is_visible(): return page.click('#refresh')
    page.evaluate('void refresh(true)')
def sync_profile(page):
    if not page.locator('#auth-slot .menu-sync').is_visible(): page.click('#auth-slot .profile')
    page.click('#auth-slot .menu-sync')
def no_hscroll(page): return page.evaluate('document.documentElement.scrollWidth<=window.innerWidth+1')

try:
  with sync_playwright() as pw:
    br = pw.chromium.launch()

    # ===== CSP를 켠 채로 실제 화면이 정상 동작하는지 =====
    ctx = setup_ctx(br, bypass=False); pg = watch(ctx.new_page())
    pg.goto(APP + '/?repo=t/r&due=2099-12-31'); pg.wait_for_selector('.line-row', timeout=15000); pg.wait_for_selector('#auth-slot .gh-login')
    csp = [e for e in pg._errs if 'Content Security Policy' in e]
    check('CSP 적용 상태에서 화면 · 로그인 버튼 정상, CSP 위반 없음', not csp and pg.locator('.line-row').count() >= 2, csp[:2])
    ctx.close()

    # ===== 정적 파일만: /api가 없다 =====
    ctx = setup_ctx(br); pg = watch(ctx.new_page())
    pg.goto(STATIC + '/?repo=t/r&due=2099-12-31'); loaded(pg)
    me_calls = [u for u in pg._reqs if '/api/auth/me' in u]
    check('정적 호스팅: 로그인 서버 확인은 한 번만 시도', len(me_calls) == 1, me_calls)
    check('정적 호스팅: 로그인 버튼 없음', pg.locator('.gh-login').count() == 0)
    check('정적 호스팅: 노선도 정상', pg.locator('.line-row').count() >= 2 and pg.evaluate('list.length') == 6, pg.text_content('#status'))
    check('정적 호스팅: 조회 한도 표시(응답 헤더 값)', re.search(r'남은 GitHub 조회\s*\d+ / 60회', pg.inner_text('#rate')) and '초기화 예정' in pg.inner_text('#rate'), pg.inner_text('#rate'))
    check('정적 호스팅: 같은 네트워크 안내 + 개인 토큰 안내', '같은 네트워크' in pg.inner_text('#rate') and '개인 토큰' in pg.inner_text('#rate'))
    check('로그인하지 않으면 글자 버튼 「GitHub에서 업데이트」', pg.locator('#refresh').is_visible() and 'GitHub에서 업데이트' in pg.inner_text('#refresh'), pg.inner_text('#refresh'))
    n0 = len(pg._reqs); pg.evaluate('checkedAt=0;autoCheck()'); pg.wait_for_timeout(300)
    check('로그인하지 않으면 자동 확인을 하지 않음', len(pg._reqs) == n0, pg._reqs[n0:])
    pg._reqs.clear(); pg.reload(); loaded(pg)
    check('정적 호스팅: 새로고침 뒤 /api 요청 반복 없음', not [u for u in pg._reqs if '/api/' in u], [u for u in pg._reqs if '/api/' in u])
    check('정적 호스팅: 404 외 오류 없음', all('404' in e for e in pg._errs), pg._errs)
    ctx.close()

    # ===== 환경변수 없는 Vercel =====
    ctx = setup_ctx(br); pg = watch(ctx.new_page())
    pg.goto(NOENV + '/?repo=t/r'); loaded(pg)
    check('환경변수 없음: 로그인 버튼 없이 기존 기능', pg.locator('.gh-login').count() == 0 and pg.locator('.line-row').count() >= 2)
    check('환경변수 없음: 콘솔 오류 없음', not pg._errs, pg._errs)
    ctx.close()

    # ===== 로그인 켜진 Vercel =====
    ctx = setup_ctx(br); pg = watch(ctx.new_page())
    pg.goto(APP + '/?repo=t/r&due=2099-12-31'); loaded(pg)
    check('비로그인: 상단 GitHub로 로그인 버튼', pg.locator('#auth-slot .gh-login').count() == 1)
    check('비로그인: 공개 저장소를 브라우저가 직접 조회', any('api.github.com/repos/t/r/issues' in u for u in pg._reqs))
    check('비로그인: 조회 한도 안내 + 로그인 안내', '같은 네트워크' in pg.inner_text('#rate') and pg.locator('#rate .rate-login').count() >= 1, pg.inner_text('#rate'))
    check('XSS: 이슈 제목의 HTML이 실행되지 않음', pg.evaluate('window.__xss===undefined'))
    check('담당자 배지에 GitHub 프로필 사진 (미배정은 ?)', pg.locator('.line-row .badge.has-photo img').count() == 2 and pg.locator('.line-row .badge:not(.has-photo)').inner_text() == '?')
    check('프로필 사진은 GitHub 이미지 서버에서 직접 (서버 함수 · API 호출 없음)', any('avatars.githubusercontent.com/u/1' in u for u in pg._reqs) and not any('/api/' in u and 'avatar' in u for u in pg._reqs))
    pg.screenshot(path=OUT + '/1-anon-desktop.png')
    direct_before = len(direct['log'])

    pg.click('#auth-slot .gh-login'); pg.wait_for_url(re.compile(r'localhost:3100/(\?repo=|t/r)'), timeout=15000); loaded(pg)
    check('로그인 후 같은 저장소 · 마감일로 복귀, 주소는 /owner/repo로 짧게', pg.url == APP + '/t/r' and pg.evaluate('due') == '2099-12-31', pg.url)
    check('로그인 성공 안내', '로그인했어요' in pg.text_content('#auth-notice'))
    check('로그인 상태: @아이디 + 프로필 사진', pg.inner_text('#auth-slot .profile').startswith('@alice') and pg.locator('#auth-slot .profile img').count() == 1, pg.inner_text('#auth-slot'))
    check('상단 프로필: 사진만 보이고 드롭다운 삼각형 없음 · 아이디는 메뉴 안에', pg.locator('#auth-slot .profile .pf-av').count() == 1 and pg.locator('#auth-slot .profile .caret').count() == 0 and not pg.locator('#auth-slot .profile .who-name').evaluate('e => e.getBoundingClientRect().width > 2'))
    check('로그인 후 조회는 서버(/api/github)를 거침', any('/api/github/issues' in u for u in pg._reqs) and len(direct['log']) == direct_before, (len(direct['log']), direct_before))
    pg.click('#auth-slot .profile'); pg.wait_for_timeout(150)
    check('저장소 바로가기: 글자로 표시하고 저장소로 이동', '저장소 바로가기' in pg.inner_text('#repo-link') and pg.get_attribute('#repo-link', 'href') == 'https://github.com/t/r')
    check('로그인 후 조회 한도: 프로필 메뉴에만 표시', re.search(r'남은 GitHub 조회\s*[\d,]+ / 5,000회', pg.inner_text('#auth-slot .menu-rate')) and not pg.inner_text('#rate').strip(), pg.inner_text('#rate'))
    pg.keyboard.press('Escape'); pg.mouse.click(5, 300); pg.wait_for_timeout(100)
    off = pg.locator('.line-row:not(.on)').first; k = off.get_attribute('data-k'); before = pg.evaluate('person'); bb = off.locator('.left').bounding_box()
    spot = "()=>[document.getElementById('lines').classList.contains('focus'),(document.querySelector('.line-row.hl')||{dataset:{}}).dataset.k||'']"
    pg.mouse.move(bb['x'] + 5, bb['y'] + 5); pg.wait_for_timeout(150); area = pg.evaluate(spot)
    pg.mouse.click(bb['x'] + 5, bb['y'] + 5); kept = pg.evaluate('person') == before
    check('담당자: 줄의 다른 곳에 올리거나 눌러도 반응 없음', area == [False, ''] and kept, (area, kept))
    row = pg.locator('.line-row[data-k="%s"]' % k); row.locator('.who').hover(); pg.wait_for_timeout(300)
    check('담당자: 프로필+이름에 올리면 그 줄만 스포트라이트', pg.evaluate(spot) == [True, k] and pg.evaluate("getComputedStyle(document.querySelector('.line-row:not(.hl) .who')).opacity") == '0.55', pg.evaluate(spot))
    row.locator('.who').click(); pg.mouse.move(5, 5); pg.wait_for_timeout(200)
    check('담당자: 누르면 그 줄이 골라지고, 벗어나면 스포트라이트는 꺼진다', pg.evaluate('person') == k and pg.evaluate(spot) == [False, ''], pg.evaluate(spot))
    pg.evaluate('p=>selectPerson(p)', before)
    check('D-Day 유지', 'D-' in pg.text_content('#due-btn') and '12월 31일 마감' in pg.text_content('#due-btn'), pg.text_content('#due-btn'))
    # 마감일 고치기 · 지우기 (다시 불러오지 않고 주소만 바뀜)
    n_api = len(pg._reqs)
    b = pg.evaluate("(()=>{const r=s=>document.querySelector(s).getBoundingClientRect(),c=r('#tot-card'),t=r('.track-bar'),n=r('.bar-train'),d=r('#due-btn'),v=+document.querySelector('.track-bar').getAttribute('aria-valuenow')/100;return {inCard:d.right<=c.right&&d.top>=c.top&&d.bottom<=c.bottom,after:d.left>=t.right,train:n.left>=t.left-1&&n.right<=t.right+1,p:+document.querySelector('.track-bar').style.getPropertyValue('--p')===v}})()")
    check('마감일은 진행률 끝에, 열차는 진행률 자리에', all(b.values()), b)
    pg.click('#due-btn'); check('마감일 팝업 열림', pg.locator('#due-pop').is_visible() and pg.input_value('#due-edit') == '2099-12-31')
    pg.fill('#due-edit', '2027-01-10'); pg.click('#due-save')
    check('마감일 저장: 주소 · 표시 갱신', pg.url == APP + '/t/r' and pg.evaluate("store.get(DUEKEY+'t/r')") == '2027-01-10' and '1월 10일 마감' in pg.text_content('#due-btn') and pg.locator('#due-pop').is_hidden(), pg.url)
    pg.click('#due-btn'); pg.click('#due-clear')
    check('마감일 지우기', pg.evaluate("due===''&&!store.get(DUEKEY+'t/r')") and '마감일 추가' in pg.text_content('#due-btn'), pg.url)
    pg.click('#due-btn'); pg.keyboard.press('Escape'); check('Esc로 마감일 팝업 닫힘', pg.locator('#due-pop').is_hidden())
    pg.click('#due-btn'); pg.fill('#due-edit', '2099-12-31'); pg.keyboard.press('Enter')
    check('마감일 바꿔도 GitHub 다시 조회 안 함', not any('/api/github' in u or 'api.github.com' in u for u in pg._reqs[n_api:]))
    check('역 상태가 구분됨 (완료 체크 · 진행 중 열차 · 담당자별 SVG 노선)', pg.locator('.track-svg .st.work .s-train').count() >= 1 and pg.locator('.track-svg .st.done .s-chk').count() >= 1 and pg.locator('.track-svg .track-line').count() >= 2)
    pg.locator('.track-svg .st').first.hover(); pg.wait_for_timeout(150)
    check('역 Hover: 흰 말풍선 툴팁 (상태 · 번호 · 제목 · 담당자)', pg.locator('#tip').is_visible() if pg.locator('#tip').count() else pg.locator('.tip').is_visible())
    check('로그인한 본인 노선 강조', pg.locator('.line-row.me').count() == 1 and pg.locator('.line-row.me').get_attribute('data-k') == 'alice')
    check('로그인하면 내 노선부터 열기', 'alice' in pg.inner_text('#person h3') and pg.locator('#tabs .me-tag').count() == 1)
    leak = pg.evaluate("JSON.stringify({c:document.cookie,l:{...localStorage},s:{...sessionStorage}})")
    check('토큰이 브라우저 JS에 노출되지 않음 (쿠키 · 저장소)', not re.search(r'ghu_|ghr_|inr_session', leak), leak[:300])
    n_auth = len(mstate()['authorizeLog'])
    pg.reload(); loaded(pg)
    check('새로고침 후 로그인 유지 (다시 인증하지 않음)', pg.inner_text('#auth-slot .profile').startswith('@alice') and len(mstate()['authorizeLog']) == n_auth)
    pg.click('#auth-slot .profile'); pg.wait_for_timeout(150)
    check('프로필 메뉴: 인증 상태 · 조회 한도 · 로그아웃', '로그인으로 조회' in pg.inner_text('#auth-slot .auth-menu') and '로그아웃' in pg.inner_text('#auth-slot .auth-menu') and '5,000회' in pg.inner_text('#auth-slot .auth-menu'), pg.inner_text('#auth-slot .auth-menu'))
    pg.screenshot(path=OUT + '/2-login-menu-desktop.png'); pg.keyboard.press('Escape')
    check('로그인하면 업데이트 버튼은 없고, 1분마다 갱신된다고 알려 준다', not pg.locator('#refresh').is_visible() and '1분마다 자동으로 갱신' in pg.text_content('#auth-slot .auth-menu') and re.search(r'^오[전후] \d+:\d\d에 업데이트했어요\. 1분마다 자동으로 불러와요\.$', pg.text_content('#status')) is not None, pg.text_content('#status'))
    pg.click('#auth-slot .profile'); tipv = "getComputedStyle(document.querySelector('#auth-slot .sync-tip')).visibility"
    hid = pg.evaluate(tipv); pg.hover('#auth-slot .menu-sync'); pg.wait_for_timeout(250)
    check('새로고침 아이콘에 마우스를 올리면 언제 누르는지 알려 준다', hid == 'hidden' and pg.evaluate(tipv) == 'visible' and '프로필 사진을 바꿨을 때' in pg.inner_text('#auth-slot .sync-tip'), hid)
    pg.screenshot(path=OUT + '/8-sync-tip.png')
    pg._reqs.clear(); sync_profile(pg); pg.wait_for_function("document.querySelector('#auth-slot .sync-tip').textContent.includes('이미 최신')", timeout=8000)
    check('새로고침은 프로필만 가져온다 (이슈는 다시 받지 않음)', any('check=1' in u for u in pg._reqs) and not any('/api/github/issues' in u for u in pg._reqs), pg._reqs)
    pg.keyboard.press('Escape'); pg.mouse.move(5, 300)
    # 초기화 시각이 지나면 다시 불러오지 않아도 가득 찬 한도를 보여 준다
    keep = pg.evaluate("(()=>{const k=RATE+identity(),v=store.get(k),r=rate;rate=null;store.set(k,JSON.stringify({id:identity(),remaining:12,limit:5000,reset:Date.now()-1000}));renderRate();const t=document.querySelector('#auth-slot .menu-rate').textContent,low=document.querySelector('#auth-slot .menu-rate').classList.contains('low');rate=r;store.set(k,v);renderRate();return [t,low]})()")
    check('조회 한도: 초기화 시각이 지나면 5,000회로 표시', '5,000 / 5,000회' in keep[0] and '다시 채워졌어요' in keep[0] and not keep[1], keep)
    # 승인 안 된 PR: 없으면 0개, 있으면 개수 · 시간 · GitHub 목록 링크
    check('승인 안 된 PR이 없으면 0개로 표시 (시간은 없음)', '0개' in pg.inner_text('#lay-pr .pr-pill:not(.is-ok)') and not pg.locator('#lay-pr .pr-ago').is_visible(), pg.inner_text('#lay-pr'))
    check('승인된 내 PR이 없으면 0개로 표시', '승인된 내 PR' in pg.inner_text('#lay-pr .is-ok') and '0개' in pg.inner_text('#lay-pr .is-ok') and pg.locator('#lay-pr .pr-sep').count() == 1, pg.inner_text('#lay-pr'))
    pg.route('**/api/github/open-prs**', lambda r: r.fulfill(status=502, content_type='application/json', body='{}'))
    pg.evaluate('lastFetchAt=0'); press(pg)
    try: pg.wait_for_function("document.getElementById('lay-pr').textContent.includes('확인 못 함')", timeout=8000)
    except Exception: pass
    check('PR을 확인하지 못하면 0개가 아니라 「확인 못 함」', '확인 못 함' in pg.inner_text('#lay-pr') and '0개' not in pg.inner_text('#lay-pr'), pg.inner_text('#lay-pr'))
    settled(pg); pg.unroute('**/api/github/open-prs**')
    ago = time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime(time.time() - 12 * 60 - 5))
    ctl(repo={'name': 't/r', 'issues': ISSUES, 'branches': BRANCHES, 'openPrs': [{'created_at': '2026-12-01T00:00:00Z'}, {'created_at': ago}, {'created_at': time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime()), 'by': 'alice'}], 'approved': {'alice': 1}})
    pg.evaluate('lastFetchAt=0'); press(pg); pg.wait_for_selector('#lay-pr .pr-ago', timeout=8000)
    href = parse_qs(urlparse(pg.get_attribute('#lay-pr .pr-pill:not(.is-ok)', 'href')).query).get('q', [''])[0]
    mine = pg.locator('#lay-pr .is-ok'); mq = parse_qs(urlparse(mine.get_attribute('href')).query).get('q', [''])[0]
    check('승인된 내 PR: 개수 · GitHub 목록 링크', '1개' in mine.inner_text() and mq == 'is:pr is:open draft:false review:approved author:@me' and not mine.get_attribute('title'), (mine.inner_text(), mq))
    tipv = lambda q: pg.evaluate("q=>getComputedStyle(document.querySelector(q)).visibility", q)
    pg.mouse.move(2, 2); pg.wait_for_timeout(250); t0 = tipv('#pr-tip-mine'); mine.hover(); pg.wait_for_timeout(450); t1 = tipv('#pr-tip-mine'); t2 = tipv('#pr-tip-wait'); pg.mouse.move(2, 2)
    check('PR 버튼 말풍선: 마우스를 올린 버튼만 · 언제 줄어드는지 설명', (t0, t1, t2) == ('hidden', 'visible', 'hidden') and '머지하거나 닫으면 줄어들어요' in pg.text_content('#pr-tip-mine') and '내가 올린 PR은 빼고' in pg.text_content('#pr-tip-wait'), (t0, t1, t2))
    check('승인해야 할 PR: 개수 · 시간은 버튼 밖 · GitHub 목록 링크', '승인해야 할 PR' in pg.inner_text('.pr-pill:not(.is-ok)') and '2개' in pg.inner_text('.pr-pill:not(.is-ok)') and '전' not in pg.inner_text('.pr-pill:not(.is-ok)') and pg.inner_text('.pr-ago') == '가장 최근 12분 전' and href == 'is:pr is:open draft:false -review:approved -author:@me', (pg.inner_text('#lay-pr'), href))
    check('승인 안 된 PR 조회가 남은 조회 횟수를 바꾸지 않음', pg.evaluate('currentRate().limit') == 5000)
    # 칸은 그대로 두고 숫자만 바꾼다. 저장된 노선도가 보이면 PR 개수를 이슈보다 먼저 묻는다
    settled(pg); pg.evaluate("window.keepPr=[...document.querySelectorAll('#lay-pr .pr-pill')]")
    ctl(repo={'name': 't/r', 'issues': ISSUES, 'branches': BRANCHES, 'openPrs': [{'created_at': ago}], 'approved': {'alice': 3}})
    pg._reqs.clear(); pg.evaluate('lastFetchAt=0'); press(pg); pg.wait_for_function("document.querySelector('#lay-pr .is-ok b').textContent==='3개'", timeout=8000); settled(pg)
    order = [k for u in pg._reqs for k in ['open-prs', '/issues'] if k in u]
    same = pg.evaluate("[...document.querySelectorAll('#lay-pr .pr-pill')].every((e,i)=>e===keepPr[i])")
    check('PR 개수: 칸은 그대로 두고 숫자만 바뀌고, 이슈보다 먼저 확인한다', same and pg.inner_text('#lay-pr .pr-pill:not(.is-ok) b') == '1개' and order[:1] == ['open-prs'] and order.count('open-prs') == 1, (same, order))
    first = pg.evaluate("(()=>{const old=prInfo;prInfo=null;drawPrs();const b=[...document.querySelectorAll('#lay-pr .pr-pill b')],r=[b.length,b.every(x=>x.classList.contains('is-wait')&&x.textContent==='확인 중'),[...document.querySelectorAll('#lay-pr .pr-pill')].map(x=>x.offsetWidth)];prInfo={count:0,newest:null,mine:0};drawPrs();r.push([...document.querySelectorAll('#lay-pr .pr-pill')].map(x=>x.offsetWidth));prInfo=old;drawPrs();return r})()")
    check('PR 개수를 아직 몰라도 칸은 미리 있고, 숫자가 나와도 칸 너비가 그대로다', first[0] == 2 and first[1] and first[2] == first[3], first)
    ctl(repo={'name': 't/r', 'issues': ISSUES, 'branches': BRANCHES, 'openPrs': [{'created_at': '2026-12-01T00:00:00Z'}, {'created_at': ago}], 'approved': {'alice': 1}})
    pg.reload(); loaded(pg)
    check('새로고침해도 저장된 PR 개수를 바로 표시', pg.locator('#lay-pr .pr-pill').count() == 2)
    pg.locator('.lay-hrow').scroll_into_view_if_needed(); pg.screenshot(path=OUT + '/6-open-prs.png'); pg.evaluate('scrollTo(0,0)'); pg.wait_for_timeout(200); pg.screenshot(path=OUT + '/7-refresh-icon.png')
    # 1분마다 자동 확인: 바뀐 게 없으면 그대로 두고, 바뀌면 버튼을 누르지 않아도 새로 그린다
    ap = watch(ctx.new_page()); ap.clock.install(); ap.goto(APP + '/?repo=t/r#auto'); settled(ap); ap.clock.run_for(35000); ap.wait_for_timeout(300)
    ap.evaluate("document.querySelector('.line-row').dataset.keep='1'"); ap._reqs.clear(); ap.clock.run_for(61000); ap.wait_for_timeout(700)
    kinds = [u.split('/api/github/')[1].split('?')[0] for u in ap._reqs if '/api/github/' in u]
    check('자동 확인: 바뀐 게 없으면 이슈를 다시 받지 않고 화면도 그대로', 'latest' in kinds and 'branches' in kinds and 'issues' not in kinds and ap.locator('.line-row[data-keep]').count() == 1 and '업데이트했어요' in ap.text_content('#status'), (kinds, ap.text_content('#status')))
    ctl(repo={'name': 't/r', 'issues': ISSUES + [issue(90, '자동으로 들어온 이슈', ['alice'])], 'branches': BRANCHES})
    ap._reqs.clear(); ap.clock.run_for(61000)
    try: ap.wait_for_function("list.length===7&&!loading", timeout=8000)
    except Exception: pass
    check('자동 확인: 바뀌면 버튼 없이 새 이슈가 보인다', ap.evaluate('list.length') == 7 and '자동으로 들어온 이슈' in ap.content(), ap.text_content('#status'))
    check('자동 확인은 GitHub 아이디를 묻지 않음', not any('check=1' in u for u in ap._reqs))
    ap.evaluate("Object.defineProperty(document,'hidden',{value:true,configurable:true})"); ap._reqs.clear(); ap.clock.run_for(180000); ap.wait_for_timeout(300)
    check('자동 확인: 탭을 보고 있지 않으면 쉰다', not any('/api/github/' in u for u in ap._reqs), ap._reqs[:3])
    ap.evaluate("Object.defineProperty(document,'hidden',{value:false,configurable:true});document.dispatchEvent(new Event('visibilitychange'))"); ap.wait_for_timeout(500)
    check('자동 확인: 돌아오면 바로 확인한다', any('/api/github/latest' in u for u in ap._reqs), ap._reqs[:3])
    ap.close(); ctl(repo={'name': 't/r', 'issues': ISSUES, 'branches': BRANCHES})
    # PR 알림: 서버에 알림 설정이 없으면 스위치가 없다 (켠 서버는 아래에서 따로 확인)
    check('PR 알림을 설정하지 않은 서버에서는 스위치를 보여 주지 않는다', pg.locator('.alert-btn').count() == 0)
    # GitHub에서 아이디를 바꾼 뒤: 열 때는 확인하지 않고, 프로필 새로고침을 누르면 바로 반영된다
    ctl(rename={'user': 'alice', 'login': 'alice-new'}); pg._reqs.clear(); pg.reload(); loaded(pg); pg.wait_for_timeout(500)
    check('페이지를 열 때는 아이디를 GitHub에 다시 묻지 않음', not any('check=1' in u for u in pg._reqs) and pg.text_content('#auth-slot .menu-user') == '@alice', pg.text_content('#auth-slot .menu-user'))
    pg.evaluate('lastFetchAt=0'); sync_profile(pg)
    pg.wait_for_function("document.querySelector('#auth-slot .menu-user').textContent==='@alice-new'", timeout=8000)
    check('프로필 새로고침을 누르면 바꾼 아이디 표시 · 예전 아이디 저장 내용 삭제', pg.evaluate("Object.keys(localStorage).every(k=>!/oauth:alice(:|$)/.test(k))"), pg.evaluate('Object.keys(localStorage)'))
    ctl(rename={'user': 'alice', 'login': 'alice'}); pg.evaluate('lastFetchAt=0'); sync_profile(pg)
    pg.wait_for_function("document.querySelector('#auth-slot .menu-user').textContent==='@alice'", timeout=8000); pg.reload(); loaded(pg)

    # 중복 클릭 · 30초 안 다시 누르기 · ETag 304
    pg.evaluate('lastFetchAt=0'); ctl(reset=True); pg._reqs.clear()
    press(pg); press(pg); loaded(pg)
    calls = [u for u in pg._reqs if '/api/github/issues' in u]
    check('업데이트 연속 클릭: 요청 한 번만', len(calls) == 1, calls)
    press(pg); pg.wait_for_timeout(200)
    check('30초 안에 다시 누르면 기다리라고 안내', '방금 불러왔어요' in pg.text_content('#status'), pg.text_content('#status'))
    check('변경 없으면 ETag로 304 (조회 한도 아낌)', mstate()['counts']['api304'] >= 1, mstate()['counts'])

    # 저장소 바꾸기 · 링크 복사
    pg.click('#share'); pg.wait_for_timeout(200)
    check('링크 복사 동작', '복사했어요' in pg.text_content('#share') and pg.evaluate('navigator.clipboard.readText()').startswith(APP + '/t/r'))

    # 만료 토큰 자동 갱신 + 두 탭 동시 업데이트
    ctl(accessTtl=60, reset=True)
    pg.click('#auth-slot .profile'); pg.click('#auth-slot .menu-item.danger'); pg.wait_for_selector('#gh-login', timeout=8000)
    left = pg.evaluate("Object.keys(localStorage).filter(k=>k.includes('oauth:alice')&&/^issue-map:(v2|prs|rate|retry)/.test(k))")
    check('로그아웃: 보던 저장소에 남지 않고 첫 화면으로, 저장한 내용도 지움', pg.url == APP + '/' and not pg.locator('#dash').is_visible() and left == [], (pg.url, left))
    check('로그인 전 첫 화면: 최근에 본 저장소를 보여 주지 않고 기록도 지움, 티켓은 제자리에서 나타남', pg.locator('#recent-wrap').is_hidden() and pg.evaluate('recent().length') == 0 and pg.evaluate("getComputedStyle(document.querySelector('.h-stage')).animationName") == 'settle')
    check('로그아웃: 서버에서 토큰 폐기', mstate()['counts']['revoke'] == 1, mstate()['counts'])
    pg.goto(APP + '/t/r'); loaded(pg)
    pg.click('#auth-slot .gh-login'); pg.wait_for_url(re.compile(r'(\?repo=|/t/r(\?|$))'), timeout=15000); loaded(pg)
    pg2 = watch(ctx.new_page()); pg2.goto(APP + '/?repo=t/r'); settled(pg2); settled(pg)
    # 갱신으로 새로 받는 토큰은 실제처럼 길게(8시간) 두고, 지금 토큰만 만료시킨다
    ctl(accessTtl=28800); ctl(expireAccessOf='alice'); ctl(reset=True)
    pg.evaluate('lastFetchAt=0'); pg2.evaluate('lastFetchAt=0')
    press(pg); press(pg2); loaded(pg); loaded(pg2); pg.wait_for_timeout(300)
    c = mstate()['counts']
    check('만료된 Access Token을 자동 갱신 (재로그인 없음)', c['refresh'] >= 1 and '업데이트했어요' in pg.text_content('#status') and '업데이트했어요' in pg2.text_content('#status'), (c, pg.text_content('#status'), pg2.text_content('#status')))
    check('두 탭 동시 업데이트: 갱신 충돌 없음', c['refreshRejected'] == 0 and c['refresh'] == 1, c)
    pg2.close(); ctl(accessTtl=28800)

    # Refresh Token까지 폐기 → 그때만 재로그인 안내
    ctl(revokeUser='alice', expireAccessOf='alice')
    pg.evaluate('lastFetchAt=0'); press(pg); loaded(pg)
    check('Refresh Token 폐기 시 재로그인 안내', '로그인이 만료' in pg.text_content('#status') and pg.locator('#auth-slot .gh-login').count() == 1, pg.text_content('#status'))
    check('만료돼도 기존 데이터 유지', pg.locator('.line-row').count() >= 2)

    # 로그인 취소
    ctl(deny=True); pg.click('#auth-slot .gh-login'); pg.wait_for_url(re.compile(r'(\?repo=|/t/r(\?|$))'), timeout=15000); pg.wait_for_timeout(300)
    check('로그인 취소: 안내 + 저장소 유지 + 비로그인', '취소' in pg.text_content('#auth-notice') and '/t/r' in pg.url and pg.locator('#auth-slot .gh-login').count() == 1, pg.text_content('#auth-notice'))
    ctl(deny=False)

    # 개인 토큰과 충돌 방지: 저장된 토큰은 로그아웃 뒤 저절로 쓰지 않는다
    pg.evaluate("localStorage.setItem('issue-map:token','pat-ok')")
    pg.click('#auth-slot .gh-login'); pg.wait_for_url(re.compile(r'(\?repo=|/t/r(\?|$))'), timeout=15000); loaded(pg)
    check('토큰이 있어도 방금 로그인하면 GitHub 로그인 사용', pg.inner_text('#auth-slot .profile').startswith('@alice'))
    pg.click('#auth-slot .profile'); pg.click('#auth-slot .menu-item.danger'); pg.wait_for_selector('#gh-login', timeout=8000); pg.goto(APP + '/t/r'); loaded(pg)
    check('로그아웃 뒤 개인 토큰 자동 적용 안 함', pg.locator('#auth-slot .gh-login').count() == 1 and pg.locator('#rate >> text=저장된 개인 토큰 쓰기').count() == 1, pg.inner_text('#rate'))
    direct['log'].clear(); pg.evaluate('lastFetchAt=0'); press(pg); loaded(pg)
    check('로그아웃 뒤 요청에 토큰 없음', direct['log'] and all(x['auth'] is None for x in direct['log']), direct['log'][:2])
    pg.click('#rate >> text=저장된 개인 토큰 쓰기'); pg.wait_for_timeout(100)
    check('개인 토큰을 직접 고르면 상단에 「개인 토큰」 표시', '개인 토큰' in pg.inner_text('#auth-slot'), pg.inner_text('#auth-slot'))
    ctx.close()

    # ===== 개인 토큰으로 비공개 저장소 (기존 기능) =====
    ctx = setup_ctx(br); pg = watch(ctx.new_page())
    pg.goto(APP + '/'); pg.wait_for_selector('#setup:not([hidden])')
    check('시작 화면: GitHub로 로그인 버튼', pg.locator('#gh-login').is_visible() and pg.inner_text('#gh-login').strip() == 'GitHub로 로그인')
    check('시작 화면: 로그인을 쓸 수 있으면 주소 입력 없이 GitHub 로그인만', '우리 팀의 이슈를' in pg.inner_text('.h-title') and not pg.locator('#repo-input').is_visible() and not pg.locator('#token-box').is_visible() and pg.locator('#gh-login').is_visible())
    check('시작 화면: 헤더에 로그인 버튼 중복 없음 · 예시 보기 링크 · 움직임 멈추기 버튼 없음', pg.locator('.h-top .gh-login').count() == 0 and pg.locator('.h-nav a[href="/?example=1"]').count() == 0 and pg.locator('#map-pause').count() == 0)
    check('시작 화면: 스크롤 없이 한 화면', pg.evaluate('document.documentElement.scrollHeight <= innerHeight + 1'), pg.evaluate('[document.documentElement.scrollHeight, innerHeight]'))
    check('승차권 로고: GM 글자 대신 로고 심볼 · 로그인 전에도 같은 승차권 모양', pg.locator('.t-gm svg').count() == pg.locator('.t-gm').count() >= 1 and not any('GM' in t for t in pg.locator('.t-gm').all_text_contents()))
    check('IssuRO 브랜드: 탭 제목 · 로고 글자', pg.title() == 'IssuRO — GitHub 이슈 노선도' and pg.locator('.h-logo .brand-name').inner_text() == 'IssuRO' and pg.locator('.h-logo .brand-accent').inner_text() == 'RO')
    check('IssuRO 브랜드: 로고 RO 색 (흰 배경 보라 · 승차권 위 전부 흰색)', pg.evaluate("getComputedStyle(document.querySelector('.h-logo .brand-accent')).color") == 'rgb(88, 53, 237)' and pg.evaluate("getComputedStyle(document.querySelector('.t-brand .brand-accent')).color") == 'rgb(255, 255, 255)' and pg.evaluate("getComputedStyle(document.querySelector('.t-brand .brand-name')).color") == 'rgb(255, 255, 255)')
    check('IssuRO 브랜드: 설명 · 공유 메타데이터', 'GitHub 이슈를 지하철 노선도처럼' in pg.get_attribute('meta[name=description]', 'content') and pg.get_attribute('meta[property="og:title"]', 'content') == 'IssuRO — GitHub 이슈 노선도' and pg.get_attribute('meta[name="twitter:card"]', 'content') == 'summary')
    check('시작 화면: 하단 예시 노선도 (API 호출 없음)', pg.locator('#map-svg .st').count() >= 10 and not any('api.github.com' in u or '/api/github' in u for u in pg._reqs))
    pg.wait_for_timeout(1700)
    check('예시 노선도: 기본 툴팁 #9 검색 기능', '#9 검색 기능' in pg.inner_text('#map-tip'))
    pg.locator('#map-svg .st.k-xfer').hover(); pg.wait_for_timeout(200)
    check('예시 노선도: 병목 역 Hover 툴팁', '기다려요' in pg.inner_text('#map-tip'))
    pg.screenshot(path=OUT + '/3-setup-desktop.png')
    ex = watch(ctx.new_page()); ex.goto(APP + '/?example=1'); ex.wait_for_selector('.line-row')
    check('탭 줄은 위아래로 스크롤되지 않는다', ex.evaluate("(()=>{const n=document.querySelector('.lay-nav');n.scrollTop=50;return n.scrollTop===0})()"))
    # 이슈가 많은 노선: 진행 중인 역이 가운데, 옆으로 넘기는 버튼, 다시 그려도 보던 자리 유지
    lg = watch(ctx.new_page()); lg.goto(APP + '/?example=1'); lg.wait_for_selector('.track-svg')
    lg.evaluate("()=>{const s=list.find(i=>group(i).includes('jiwoo'));for(let j=0;j<26;j++)list.push({...s,number:900+j,title:'추가 '+j,state:j<16?'closed':'open',body:''});render()}")
    LQ = "()=>{const r=[...document.querySelectorAll('.line-row')].find(r=>r._k==='jiwoo'),t=r.querySelector('.track'),b=t.getBoundingClientRect(),w=t.querySelector('.st.work').getBoundingClientRect(),z=e=>(e.left+e.right)/2;return {off:Math.abs(z(b)-z(w)),x:t.scrollLeft,btn:r.querySelectorAll('.slide:not([hidden])').length,short:document.querySelectorAll('.track.is-long').length}}"
    a = lg.evaluate(LQ); check('긴 노선은 진행 중인 역을 가운데에', a['off'] < 12 and a['btn'] == 2 and a['short'] == 1, a)
    lg.click('.slide-r:not([hidden])'); lg.wait_for_timeout(900); b1 = lg.evaluate(LQ)['x']; lg.evaluate('render()'); b2 = lg.evaluate(LQ)['x']
    check('옆으로 넘긴 자리는 다시 그려도 유지', b1 > a['x'] + 50 and abs(b1 - b2) < 2, [a['x'], b1, b2]); lg.close()
    check('예시 보기: GitHub 조회 없이 예시 노선도', '예시 노선도' in ex.inner_text('#title') and ex.locator('.line-row').count() >= 3 and not any('api.github.com' in u or '/api/github' in u for u in ex._reqs) and ex.locator('.track-svg .st.done').count() and ex.locator('.track-svg .st.work').count() and ex.locator('.track-svg .st.blocked').count())
    ic = [ctx.request.get(u) for u in ex.evaluate("[...document.querySelectorAll('link[rel=icon],link[rel=apple-touch-icon]')].map(l=>l.href)")]
    check('탭 아이콘: IssuRO 로고 파일 3개가 열린다', len(ic) == 3 and all(r.ok and r.headers['content-type'].startswith('image/') for r in ic), [(r.url, r.status, r.headers.get('content-type')) for r in ic])
    check('IssuRO 브랜드: 노선도 화면 탭 제목 · 로고', ex.title() == '예시 노선도 | IssuRO' and ex.locator('#brand .brand-name').inner_text() == 'IssuRO')
    order = ex.evaluate("[...document.querySelectorAll('#lay-brief,.lines-card')].map(e=>e.id||e.className)")
    check('「지금 확인할 것」은 노선도 바로 위', order == ['lay-brief', 'lines-card'], order)
    vis = lambda: ex.locator('#lay-brief .rank-list li:visible').count()
    a = vis(); ex.click('#brief-more'); b = vis(); ex.screenshot(path=OUT + '/9-brief-open.png'); ex.click('#brief-more')
    ex.click('#brief-more'); ys = ex.evaluate("(()=>{document.querySelectorAll('#lay-brief .first-list li:nth-child(n+2)').forEach(e=>e.remove());return [...document.querySelectorAll('.rank-list li:first-child,.first-list li:first-child,.brief-check')].map(e=>e.getBoundingClientRect().top)})()"); ex.evaluate('drawBrief()'); ex.click('#brief-more')
    check('요약 카드: 펼쳤을 때 줄 수가 달라도 첫 줄 높이가 같다', len(ys) == 3 and max(ys) - min(ys) < 2, ys)
    check('요약 카드: 한 줄만 보이다가 「전체 보기」로 펼치고 다시 접는다', a == 1 and b > 1 and vis() == 1, (a, b))
    ex.set_viewport_size({'width': 390, 'height': 844}); ex.wait_for_timeout(200); over = ex.evaluate("[...document.querySelectorAll('#lay-brief .brief-card')].some(c=>c.getBoundingClientRect().right>innerWidth)"); ex.set_viewport_size({'width': 1440, 'height': 900})
    check('요약 카드: 휴대폰에서 화면 밖으로 넘치지 않는다', not over)
    # 이슈 제목 · 닉네임이 길고 기다리는 사람이 많아도 「N개 대기」가 카드 안에 다 보인다
    ex.click('#brief-more'); cut = {}
    ex.evaluate("document.querySelectorAll('#lay-brief .first-list li').forEach(l=>{l.querySelector('.b-who').textContent='@very-long-nickname';l.querySelector('b').textContent='12개 대기';const w=l.querySelector('.f-wait'),b=w.querySelector('.badge');while(w.querySelectorAll('.badge').length<3)w.prepend(b.cloneNode(true));const m=document.createElement('span');m.className='f-more';m.textContent='+2';w.append(m)})")
    ex.evaluate("document.querySelectorAll('#lay-brief .rank-list li').forEach(l=>{l.querySelector('.b-title').textContent='#128 관리자 대시보드에서 회원별 주문 내역과 결제 상태를 한 번에 조회하는 기능 추가';l.querySelector('b').textContent='12개 대기'})")
    for w in (320, 360, 390, 768, 1440):
        ex.set_viewport_size({'width': w, 'height': 844}); ex.wait_for_timeout(150)
        cut[w] = ex.evaluate("[...document.querySelectorAll('#lay-brief .brief-list b')].filter(b=>{const r=b.getBoundingClientRect(),c=b.closest('.brief-card').getBoundingClientRect();return r.right>c.right-8||b.scrollWidth>b.clientWidth+1||r.height>30}).length")
    ex.evaluate('drawBrief()'); ex.click('#brief-more'); ex.set_viewport_size({'width': 1440, 'height': 900})
    check('요약 카드: 제목 · 닉네임이 길어도 기다리는 개수가 칸을 넘지 않는다', not any(cut.values()), cut)
    check('요약 카드: 무슨 뜻인지 설명이 그대로 보인다', all(t in ex.inner_text('#lay-brief') for t in ['가장 많이 기다리는 이슈', '왼쪽 사람이 끝내야', '고쳐야 할 이슈', '선행 번호가 틀렸거나 담당자가 없으면']))
    check('기본 화면: 요약 카드 3개 + 탭 3개', ex.locator('#lay-brief .brief-card').count() == 3 and ex.locator('.lay-tab').count() == 3 and not ex.locator('#sec-ranks').is_visible())
    ex.evaluate("selectPerson('minsu',undefined,false)"); ex.wait_for_timeout(200)
    check('같은 노선의 선행이 바로 위 역이면 카드로 다시 그리지 않음', ex.locator('#detail .xrow[data-n="12"] .feed').count() == 0 and ex.locator('#detail .xrow').evaluate_all('rs=>rs.map(r=>r.dataset.n)')[:2] == ['8', '12'])
    ex.evaluate("document.querySelector('[data-guide]').click()"); ex.click('#guide [data-copy]'); ex.wait_for_timeout(150); got = ex.evaluate('navigator.clipboard.readText()'); said = ex.inner_text('#guide [data-copy]')
    check('이슈 만드는 법: 접힌 채로도 프롬프트 전체가 복사된다', got == ex.evaluate("document.querySelector('#tpl-prompt').textContent") and '[이슈 본문 형식]' in got and said == '복사했어요' and not ex.locator('#tpl-prompt').is_visible(), said)
    ex.click('#guide-peek'); opened = ex.locator('#tpl-prompt').is_visible(); ex.click('#guide-peek'); h = ex.locator('#guide').bounding_box()['height']; ex.click('#guide-tab-self')
    check('이슈 만드는 법: 내용 보기로 펼치고, 탭을 바꿔도 창 크기가 그대로다', opened and ex.locator('#guide-self').is_visible() and not ex.locator('#guide-ai').is_visible() and ex.locator('#guide').bounding_box()['height'] == h)
    ex.click('#guide-close')
    ex.evaluate("selectPerson('jiwoo',undefined,false)"); soft = ex.inner_text('#detail .xrow[data-n="16"] .dcard'); ex.evaluate('selectIssue(16,false)')
    check('추천 선행: 바로 시작 그대로 두고 안내만 한다', all(t in soft for t in ['바로 시작', '추천 선행', '#14']) and '필수 선행' not in soft and '관리자 대시보드' in soft and '추천 선행' in ex.inner_text('#chain-body') and ex.evaluate("document.querySelector('.stn[data-code=\"#16\"]').dataset.soft").startswith('추천 선행'), soft)
    ex.evaluate("selectPerson('seoyeon',undefined,false)"); ex.wait_for_timeout(200); both = ex.evaluate("(()=>{const r=document.querySelector('#detail .xrow[data-n=\"6\"]'),n=q=>[...r.querySelectorAll(q)].map(x=>x.textContent).join();return [n('.feed .top b'),n('.order.must b'),n('.order.must .is-done b'),r.querySelectorAll('.wires [stroke-dasharray]').length]})()")
    check('필수 선행: 왼쪽 그림과 카드에 같은 이슈가 나오고, 끝난 것은 완료로 보인다', both == ['#5,#4', '#5,#4', '#4', 0], both)
    ex.evaluate("selectPerson('minsu',undefined,false)")
    ex.evaluate("(()=>{const x=list.find(i=>i.number===14);x.assignees=[{login:'minsu'}];x.labels=['in progress'];render();selectPerson('minsu',undefined,false)})()"); ex.wait_for_timeout(200)
    check('사이에 다른 역이 끼면 선행을 카드로 보여 줌', '#8' in ex.locator('#detail .xrow[data-n="12"] .feed').first.inner_text())
    ex.reload(); ex.wait_for_selector('.line-row')
    nums = ex.evaluate("[...document.querySelectorAll('.bc-sum span')].map(s=>[getComputedStyle(s).whiteSpace,/\\d/.test(s.textContent)])"); check('고쳐야 할 이슈 카드: 줄이 넘쳐도 숫자만 떨어지지 않는다', len(nums) >= 3 and all(n == ['nowrap', True] for n in nums), nums)
    check('예시: 이슈 정리 체크 (번호 못 찾음 · 서로 기다림 · 담당자 없음 · 선행 전 진행)', all(t in ex.inner_text('#check') for t in ['번호 오류', '서로 기다림', '담당자 없음', '선행보다 먼저 시작']))
    ex.click('.lay-tab[data-id="check-sec"]'); ex.wait_for_timeout(150); check('고쳐야 할 이슈 탭: 자동으로 펼침 · 이슈 #99 · #18 ↔ #19 표시', '#99' in ex.inner_text('#check') and '#18 ↔ #19' in ex.inner_text('#check'))
    check('고쳐야 할 이슈 탭: 접기 없이 늘 펼쳐 둔다', '접기' not in ex.inner_text('#check') and ex.locator('#check .check-body').is_visible() and ex.locator('#check button.check-head').count() == 0)
    bg = lambda q: ex.evaluate("q=>getComputedStyle(document.querySelector(q)).backgroundColor", q)
    hov = []
    for q in ['#lay-brief .rank-list li', '#lay-brief .first-list li', '#lay-brief .brief-check']:
        ex.mouse.move(2, 2); b0 = bg(q); ex.locator(q).first.hover(); hov.append(b0 == bg(q))
    check('요약 카드: 마우스를 올려도 배경이 바뀌지 않는다', all(hov), hov)
    op = lambda: ex.evaluate("getComputedStyle(document.querySelector('.scroll-rail i')).opacity")
    ex.mouse.move(300, 300); ex.evaluate("scrollTo(0,0)"); ex.wait_for_timeout(1500); ex.wait_for_function("getComputedStyle(document.querySelector('.scroll-rail i')).opacity==='0'", timeout=5000); o0 = op(); ex.mouse.wheel(0, 300); ex.wait_for_timeout(400); o1 = op()
    r = ex.locator('.scroll-rail i').bounding_box(); y0 = ex.evaluate('scrollY'); ex.mouse.move(r['x'] + r['width'] / 2, r['y'] + r['height'] / 2); ex.mouse.down(); ex.mouse.move(r['x'] + r['width'] / 2, 2000, steps=4); ex.mouse.up()
    left = ex.evaluate('document.documentElement.scrollHeight-innerHeight-scrollY')
    check('스크롤 막대: 스크롤할 때만 보이고 끌어서 끝까지 옮길 수 있다', o0 == '0' and o1 == '1' and y0 > 0 and abs(left) < 2, (o0, o1, y0, left))
    ex.evaluate("scrollTo(0,0)")
    ex.evaluate("(()=>{window.__open=list.filter(i=>i.state==='open'&&group(i).includes('seoyeon'));for(const i of __open)i.state='closed';render();selectPerson('seoyeon',undefined,false)})()"); ex.wait_for_timeout(100)
    fin = ex.evaluate("({tab:[...document.querySelectorAll('#tabs .tab')].some(t=>t.textContent.includes('seoyeon')&&t.getAttribute('aria-pressed')==='true'),head:document.querySelector('#detail h3')?.textContent,open:!!document.querySelector('#detail .donebox')?.open,links:document.querySelectorAll('#detail .donebox a').length,all:list.filter(i=>group(i).includes('seoyeon')).length,rows:document.querySelectorAll('#detail .xrow,#detail .nextup').length})")
    check('이슈를 모두 끝낸 사람도 버튼에 남고, 누르면 끝낸 이슈가 펼쳐진다', fin['tab'] and 'seoyeon' in fin['head'] and fin['open'] and fin['links'] == fin['all'] > 0 and fin['rows'] == 0, fin)
    ex.evaluate("(()=>{for(const i of __open)i.state='open';render()})()"); ex.wait_for_timeout(100)
    part = ex.evaluate("(()=>{const k=people.find(k=>{const a=list.filter(i=>group(i).includes(k));return a.some(completed)&&a.some(i=>i.state==='open')});if(!k)return null;selectPerson(k,undefined,false);return {k,rows:document.querySelectorAll('#detail .xrow').length,box:document.querySelectorAll('#detail .donebox').length}})()")
    check('남은 이슈가 있는 사람의 노선에는 끝낸 이슈 목록이 없다', part and part['rows'] > 0 and part['box'] == 0, part)
    ex.evaluate("selectPerson('dohyun',undefined,false)"); ex.wait_for_timeout(100); st = lambda n: ex.inner_text('#detail .xrow[data-n="%d"] .d-state' % n)
    check('진행 중인 이슈: 연결된 PR 번호를 상태 옆에 보여 준다 (PR이 없으면 상태만)', 'PR #20' in st(14) and '진행 중' in st(14) and 'PR' not in st(11), (st(14), st(11)))
    ex.evaluate("(()=>{const x=list.find(i=>i.number===8);x.w=[{pr:21},{pr:23,draft:true},{pr:22}];render();selectPerson('dohyun',undefined,false)})()"); ex.wait_for_timeout(100)
    ex.set_viewport_size({'width': 390, 'height': 844}); ex.wait_for_timeout(150); over = ex.evaluate("[...document.querySelectorAll('.feed .top,.dcard .top')].filter(e=>e.scrollWidth>e.clientWidth+1).length"); ex.set_viewport_size({'width': 1440, 'height': 900})
    check('PR 번호가 여러 개여도 카드 밖으로 넘치지 않는다', over == 0, over)
    check('선행 카드에도 PR 번호 (여러 개면 가장 최신 하나만)', (lambda t: '진행 중 · PR #23 (초안)' in t and '#22' not in t and '외 ' not in t)(ex.inner_text('#detail .xrow[data-n="11"] .feed')), ex.inner_text('#detail .xrow[data-n="11"] .feed'))
    top = lambda q: ex.evaluate("q=>rectOf(document.querySelector(q)).top", q)
    bot = lambda q: ex.evaluate("q=>rectOf(document.querySelector(q)).bottom", q)
    ex.click('.lay-tab[data-id="person"]'); ex.evaluate("document.querySelector('#detail').scrollIntoView({block:'start'})"); ex.evaluate("scrollBy(0,150)"); ex.wait_for_timeout(200)
    a = top('#detail') < top('#tabs') and abs(top('#tabs') - bot('#lay-nav')) < 3
    ex.locator('#tabs .tab').nth(1).click(); ex.wait_for_timeout(200); b = abs(top('#detail') - bot('#tabs')) < 4
    check('스크롤하면 탭 아래에 담당자 버튼도 고정되고, 다른 사람을 고르면 그 노선 처음으로 간다', a and b, (a, b, top('#detail'), top('#tabs'), bot('#tabs'), bot('#lay-nav')))
    ex.click('.lay-tab[data-id="check-sec"]'); ex.wait_for_timeout(200)
    check('탭이 고정된 채로 다른 탭을 누르면 그 내용의 처음부터 보인다', abs(top('#check-sec') - bot('#lay-nav')) < 4, (top('#check-sec'), bot('#lay-nav')))
    ex.set_viewport_size({'width': 390, 'height': 844}); m = ex.evaluate("getComputedStyle(document.querySelector('#tabs')).position"); ex.set_viewport_size({'width': 1440, 'height': 900})
    check('휴대폰에서는 담당자 버튼을 고정하지 않는다', m == 'static', m)
    ex.evaluate("scrollTo(0,0)")
    ex.click('.lay-tab[data-id="chain"]'); ex.locator('#pick-ui .pk-chip', has_text='@minsu').click(); ex.wait_for_timeout(100)
    check('이슈 고르기: 담당자 거르기 · 눌러서 고르기', ex.locator('#pick-ui .pk-item').count()>0 and all('MI' in t or 'minsu' in t for t in [ex.locator('#pick-ui .pk-item').nth(k).inner_text() for k in range(ex.locator('#pick-ui .pk-item').count())]) and (ex.locator('#pick-ui .pk-item', has_text='#12').click() or ex.input_value('#pick')=='12'))
    check('가는 길: 쉬운 문구 (한 걸음 문구 없음)', '한 걸음' not in ex.inner_text('#chain'))
    ex.fill('#pick-q', '알림'); ex.locator('#pick-ui .pk-chip', has_text='전체').first.click(); ex.wait_for_timeout(100)
    check('이슈 찾기: 제목으로 거르기', ex.locator('#pick-ui .pk-item').count()>0 and all('알림' in ex.locator('#pick-ui .pk-item').nth(k).inner_text() for k in range(ex.locator('#pick-ui .pk-item').count())))
    ex.fill('#pick-q', '#12'); ex.wait_for_timeout(100); check('이슈 찾기: 번호로 거르기', '#12' in ex.inner_text('#pick-ui .pk-grid'))
    ex.fill('#pick-q', '')
    ex.locator('.track-svg .st.work').first.hover(); ex.wait_for_timeout(150)
    check('말풍선은 짧게 (4줄 이하)', ex.locator('#tip > *').count() <= 5, ex.inner_text('#tip'))
    ex.close()
    pg.goto(STATIC + '/'); pg.wait_for_selector('#setup:not([hidden])')
    check('로그인이 없는 곳(정적 호스팅)에서는 주소 입력 · 개인 토큰 그대로', pg.locator('#repo-input').is_visible() and pg.locator('#token-box').is_visible() and pg.get_attribute('#repo-input', 'placeholder').startswith('GitHub 저장소 주소를 넣어'))
    pg.fill('#repo-input', 't/secret'); pg.click('#token-box summary'); pg.fill('#token-input', 'pat-ok'); pg.click('#setup-form .go-btn'); loaded(pg)
    try: pg.wait_for_selector('#lay-pr .is-ok', timeout=5000)
    except Exception: pass
    check('개인 토큰: 승인된 내 PR도 한 번에 확인', pg.locator('#lay-pr .is-ok').count() == 1 and '2개' in pg.inner_text('#lay-pr .is-ok'), pg.inner_text('#lay-pr'))
    check('개인 토큰: 비공개 저장소 조회', pg.evaluate('list.length') == 1 and all(x['auth'] == 'Bearer pat-ok' for x in direct['log'][-2:]), pg.text_content('#status'))
    check('개인 토큰: 인증 방식 표시', '개인 토큰' in pg.inner_text('#auth-slot'))
    ctx.close()

    # ===== 로그인하면 내 저장소 목록에서 골라 열기 =====
    ctx = setup_ctx(br); pg = watch(ctx.new_page())
    ctl(nextUser='alice', reset=True)
    pg.goto(APP + '/?due=2099-12-31'); pg.wait_for_selector('#gh-login')
    pg.click('#gh-login'); pg.wait_for_selector('#ticket:not([hidden])', timeout=15000)
    check('로그인 후 같은 홈에서 승차권으로 바뀜', pg.locator('#setup-form').is_hidden() and '@alice' in pg.inner_text('#t-login'))
    check('홈에서는 마감일을 고르지 않음 (노선도 화면에서 정함)', pg.locator('#ticket .due-field, #setup-form .due-field').count() == 0)
    pg.wait_for_timeout(1200)
    pg.click('#dd-btn'); pg.wait_for_selector('.dd-item', timeout=15000)
    names = pg.locator('.dd-item .dd-name').all_inner_texts()
    check('저장소 드롭다운: 내 저장소 목록 (비공개 제외)', any('t / r' in n for n in names) and not any('secret' in n for n in names), names)
    check('내 저장소 탭에는 조직 저장소가 섞이지 않음', not any('acme' in n for n in names), names)
    pg.click('.dd-src-b[data-src="org"]'); pg.wait_for_selector('.dd-org:has-text("u-swagger")', timeout=15000)
    check('조직 저장소 탭: read:org로 비공개 멤버십 조직까지 자동으로', 'acme' in pg.inner_text('#dd-orgs') and 'u-swagger' in pg.inner_text('#dd-orgs') and pg.locator('.dd-relogin:not(.dd-help)').count() == 0 and pg.locator('.dd-help').count() == 1)
    pg.locator('.dd-org', has_text='acme').click(); pg.wait_for_selector('.dd-item', timeout=15000)
    check('조직을 누르면 그 조직 저장소 (공개만)', any('acme / app' in n.replace('\n',' ') for n in pg.locator('.dd-item .dd-name').all_inner_texts()) and pg.locator('.dd-item', has_text='hidden').count() == 0)
    olog = [x for x in mstate()['apiLog'] if x['kind'] in ('user-orgs-all', 'org-repos')]
    check('조직 목록 · 조직 저장소는 서버가 사용자 토큰으로 조회', any(x['kind'] == 'user-orgs-all' for x in olog) and any(x['kind'] == 'org-repos' and x['org'] == 'acme' and 'type=public' in x['q'] for x in olog), olog)
    pg.locator('.dd-item', has_text='app').first.click()
    check('조직 저장소 고르기', 'acme / app' in pg.inner_text('#dd-val').replace('\n', ' '))
    pg.evaluate("setPicked('')"); pg.click('#dd-btn'); pg.click('.dd-src-b[data-src="mine"]'); pg.wait_for_selector('.dd-item')
    log = [x for x in mstate()['apiLog'] if x['kind'] == 'user-repos']
    check('저장소 목록은 서버가 사용자 토큰으로 1번 조회 (공개만 · 최근 작업 순)', len(log) == 1 and 'sort=pushed' in log[0]['q'] and 'affiliation=' in log[0]['q'], log)
    pg.fill('#dd-q', 'zzz'); check('검색 결과 없음 안내', pg.locator('.dd-item').count() == 0 and 'zzz' in pg.inner_text('#dd-list'))
    pg.fill('#dd-q', ''); pg.keyboard.press('Escape'); check('ESC로 드롭다운 닫힘', pg.locator('#dd-pop').is_hidden())
    pg.click('#ticket .go-btn'); check('저장소를 안 고르면 안내', '골라 주세요' in pg.inner_text('#ticket-error') and pg.locator('#dd-pop').is_visible())
    pg.fill('#dd-manual', 'https://github.com/t/r'); pg.click('#dd-manual-go')
    check('주소 직접 입력으로 고르기', 't / r' in pg.inner_text('#dd-val').replace('\n', ' '))
    pg.reload(); pg.wait_for_selector('#ticket:not([hidden])')
    check('새로고침하면 발급 효과는 다시 안 함 · 목록 재조회 없음', pg.locator('#ticket.issuing').count() == 0 and len([x for x in mstate()['apiLog'] if x['kind'] == 'user-repos']) == 1)
    pg.screenshot(path=OUT + '/5-ticket-desktop.png')
    pg.click('#dd-btn'); pg.locator('.dd-item', has_text='t / r').first.click(); pg.click('#ticket .go-btn'); loaded(pg)
    check('승차권에서 노선도 보기 → 실제 노선도 (마감일 유지)', pg.url == APP + '/t/r' and pg.evaluate('due') == '2099-12-31' and pg.locator('.line-row').count() >= 2, pg.url)
    # 짧은 주소: 바로 열기 · 새로고침 · 저장소 바꾸기 · 공유 링크 · 없는 파일은 그대로 404
    pu = watch(ctx.new_page()); pu.goto(APP + '/t/r'); loaded(pu); u1 = pu.url; pu.reload(); loaded(pu); pu.click('#share'); pu.wait_for_timeout(150); copied = pu.evaluate('navigator.clipboard.readText()')
    check('짧은 주소로 바로 열리고 새로고침해도 그대로, 복사한 링크에는 마감일도', u1 == pu.url == APP + '/t/r' and pu.locator('.line-row').count() >= 2 and copied == APP + '/t/r?due=2099-12-31' and not pu._errs, (u1, copied, pu._errs))
    pu.goto(APP + '/?repo=t%2Fr'); loaded(pu); check('저장소 추가는 저장소 탭 옆에 · 위쪽 메뉴에는 없음', pu.locator('#repo-tabs .rt-add').is_visible() and not pu.locator('#change').is_visible()); old = pu.url; pu.click('.rt-add'); pu.wait_for_selector('#ticket:not([hidden])'); ch = pu.url
    check('예전 링크도 열리고 짧은 주소로 바뀐다 · 저장소 바꾸기', old == APP + '/t/r' and urlparse(ch).path == '/' and 'change=1' in ch, (old, ch))
    st = [ctx.request.get(APP + p).status for p in ('/js/none.js', '/api/none/x', '/server/proxy.js', '/js/main.js')]; check('짧은 주소가 다른 파일 · API 주소를 가로채지 않는다', st == [404, 404, 404, 200], st); pu.close()
    # 처음 여는 저장소: 불러오는 동안 「없어요」로 보이지 않고, 실패하면 기다리는 화면을 끝낸다
    fl = watch(ctx.new_page()); hold = []; go_on = []
    fl.route('**/api/github/issues**', lambda r: r.continue_() if go_on else hold.append(r)); fl.add_init_script("for(const k of Object.keys(localStorage))if(/^issue-map:(v2|prs)/.test(k))localStorage.removeItem(k)")
    fl.goto(APP + '/?repo=t/r'); fl.wait_for_selector('#dash.is-first', timeout=8000); fl.wait_for_timeout(400); tx = fl.inner_text('#dash main'); fl.screenshot(path=OUT + '/10-first-load.png')
    check('처음 불러오는 동안: 지하철 화면만 보이고 「없어요」 문구는 없음', '이슈를 불러오는 중이에요' in tx and fl.locator('#ride .ride-train').count() == 1 and fl.inner_text('.ride-steps .now') == '이슈' and not fl.locator('.lines-card').is_visible() and not fl.locator('#lay-brief').is_visible() and '이슈가 없어요' not in tx and '모두 잘 적혀' not in tx, tx[:400])
    fl.set_viewport_size({'width': 390, 'height': 844}); check('지하철 화면: 휴대폰에서 옆으로 넘치지 않는다', no_hscroll(fl)); fl.set_viewport_size({'width': 1440, 'height': 900})
    fl.evaluate("rideTo(1,'확인')"); check('지하철 화면: 불러온 만큼 정거장이 채워진다', fl.inner_text('.ride-steps .done') == '이슈' and fl.inner_text('.ride-steps .now') == '브랜치')
    t0 = time.time()
    while not hold and time.time() - t0 < 5: fl.wait_for_timeout(100)
    go_on.append(1)
    for r in hold: r.continue_()
    loaded(fl); fl.wait_for_timeout(200)
    check('다 불러오면 기다리는 화면이 사라지고 노선도가 나온다', fl.locator('.is-first').count() == 0 and fl.locator('#ride').count() == 0 and fl.locator('.lines-card').is_visible() and fl.locator('.line-row').count() >= 2 and fl.get_attribute('#dash main', 'aria-busy') == 'false'); fl.close()
    # 이슈가 많은 저장소: 첫 묶음은 혼자, 나머지는 세 묶음씩 함께. 요청 수 · 순서 · 토큰 갱신은 그대로
    ctl(repo={'name': 't/big', 'issues': [issue(n, '이슈 %d' % n, ['alice' if n % 2 else 'bob']) for n in range(650, 0, -1)], 'branches': []}); ctl(expireAccessOf='alice'); c0 = mstate()['counts']
    fb = watch(ctx.new_page()); fb.add_init_script("{const f=window.fetch;window.flight=[0,0];window.fetch=async(u,o)=>{const big=String(u).includes('/issues?');if(big){flight[0]++;flight[1]=Math.max(flight[1],flight[0])}try{const r=await f(u,o);if(big)await new Promise(k=>setTimeout(k,60));return r}finally{if(big)flight[0]--}}}")
    fb.goto(APP + '/?repo=t/big'); loaded(fb); c1 = mstate()['counts']; nums = fb.evaluate('list.map(i=>i.number)'); asked = [parse_qs(urlparse(u).query)['page'][0] for u in fb._reqs if '/api/github/issues' in u]
    check('이슈 650개: 빠짐없이 순서대로, 세 묶음씩 함께 받고 요청은 7번', nums == list(range(650, 0, -1)) and fb.evaluate('flight[1]') == 3 and asked == [str(k) for k in range(1, 8)], (len(nums), fb.evaluate('flight'), asked))
    check('함께 받아도 토큰 갱신은 한 번', c1['refresh'] - c0['refresh'] == 1 and c1['refreshRejected'] == c0['refreshRejected'], (c0, c1))
    fb.evaluate('lastFetchAt=0'); fb.evaluate('refresh(true)'); settled(fb); c2 = mstate()['counts']
    check('이슈 650개를 다시 불러오면 바뀐 게 없어 한도를 쓰지 않는다', c2['api304'] - c1['api304'] >= 7 and fb.evaluate('list.length') == 650, (c1, c2)); fb.close()
    fr = watch(ctx.new_page()); fr.add_init_script("for(const k of Object.keys(localStorage))if(/^issue-map:(v2|prs)/.test(k))localStorage.removeItem(k)"); fr.goto(APP + '/?repo=t/r#ride'); fr.wait_for_selector('#ride'); t0 = time.time()
    fr.wait_for_function("document.querySelectorAll('.ride-steps .done').length===2", timeout=8000); kept = fr.evaluate("!!readCache()"); fr.wait_for_selector('.line-row', timeout=8000); took = time.time() - t0; ready = fr.evaluate("!!prInfo&&Number.isInteger(prInfo.count)")
    check('지하철 화면: 빨리 불러와도 4초쯤 보이고, 그사이 내용 저장 · PR 개수 확인을 끝낸다', 3.5 <= took <= 5 and kept and ready, (took, kept, ready)); fr.close()
    fe = watch(ctx.new_page()); fe.add_init_script("for(const k of Object.keys(localStorage))if(/^issue-map:(v2|prs)/.test(k))localStorage.removeItem(k)"); fe.route('**/api/github/issues**', lambda r: r.fulfill(status=502, content_type='application/json', body='{}'))
    fe.goto(APP + '/?repo=t/r'); fe.wait_for_function("document.getElementById('status').textContent.includes('불러오지 못했어요')", timeout=8000); fe.wait_for_timeout(200)
    check('처음 불러오기에 실패하면 기다리는 화면을 끝낸다', fe.locator('.is-first').count() == 0 and fe.locator('#ride').count() == 0 and '아직 불러온 이슈가 없어요' in fe.inner_text('#lede')); fe.close()
    pg.goto(APP + '/?repo=t/r'); loaded(pg)
    check('같은 저장소를 다시 열면 기억해 둔 마감일 복원', pg.evaluate('due') == '2099-12-31' and 'D-' in pg.text_content('#due-btn'), pg.url)
    links = pg.evaluate("(()=>{const i=list.find(x=>x.state==='open'&&openPrs(x).length);if(!i)return null;selectPerson(group(i)[0],undefined,false);return [openPrs(i)[0].pr,[...document.querySelectorAll('#detail .d-pr')].map(a=>a.href)]})()")
    check('진행 중인 이슈의 PR 번호를 누르면 그 PR로 간다', bool(links) and any(h.endswith('/t/r/pull/%d' % links[0]) for h in links[1]), links)
    pg.click('.lay-tab[data-id="check-sec"]'); pg.wait_for_timeout(150)
    check('이슈 정리 체크: 열린 이슈 기준으로 표시', pg.locator('#check').is_visible() and ('고쳐야 할 이슈' in pg.inner_text('#check') or '깔끔하게' in pg.inner_text('#check')))
    pg.goto(APP + '/'); pg.wait_for_selector('#ticket:not([hidden])'); had = pg.evaluate("Object.keys(sessionStorage).filter(k => /^issue-map:(repos|orgs|orgrepos):/.test(k)).length"); pg.click('#t-logout'); pg.wait_for_selector('#setup-form:not([hidden])')
    check('로그아웃하면 입력 카드로 돌아오고 계정 정보 비움', pg.locator('#ticket').is_hidden() and pg.inner_text('#t-login') == '' and pg.locator('.dd-item').count() == 0)
    check('로그아웃하면 이 탭에 둔 저장소 · 조직 목록도 지움', had > 0 and pg.evaluate("Object.keys(sessionStorage).filter(k => /^issue-map:(repos|orgs|orgrepos):/.test(k)).length") == 0, had)
    ctx.close()

    # ===== 사용자 격리 =====
    ctxA, ctxB = setup_ctx(br), setup_ctx(br)
    ctl(nextUser='alice'); a = watch(ctxA.new_page()); a.goto(APP + '/api/auth/login?return=' + '/%3Frepo%3Dt/r'); loaded(a)
    ctl(nextUser='bob'); b = watch(ctxB.new_page()); b.goto(APP + '/api/auth/login?return=' + '/%3Frepo%3Dt/r'); loaded(b)
    check('사용자 격리: 각자 자기 계정', a.inner_text('#auth-slot .profile').startswith('@alice') and b.inner_text('#auth-slot .profile').startswith('@bob'))
    keysA = a.evaluate("Object.keys(localStorage).filter(k=>k.startsWith('issue-map:v2:'))")
    check('사용자 격리: 캐시를 계정별로 따로 보관', keysA == ['issue-map:v2:oauth:alice:t/r'], keysA)
    ctxA.close(); ctxB.close()

    # ===== 조회 한도 초과 (비로그인) =====
    ctx = setup_ctx(br); pg = watch(ctx.new_page())
    pg.goto(STATIC + '/?repo=t/r'); loaded(pg)
    direct['force'] = 'primary'; pg.evaluate('lastFetchAt=0'); press(pg); pg.wait_for_timeout(400)
    st = pg.text_content('#status')
    check('기본 한도 초과: 초기화 시각 · 남은 시간 안내', '조회 한도를 다 썼어요' in st and '초기화돼요' in st and '남음' in st, st)
    check('한도 초과에도 기존 데이터 유지', pg.locator('.line-row').count() >= 2)
    pg.evaluate("localStorage.removeItem('issue-map:retry:anon');localStorage.removeItem('issue-map:retry:anon:kind')")
    direct['force'] = 'secondary'; press(pg); pg.wait_for_timeout(400)
    check('일시적 요청 제한: 따로 안내 (약 30초)', '잠시 조회를 막았어요' in pg.text_content('#status') and '30초' in pg.text_content('#status'), pg.text_content('#status'))
    direct['force'] = None
    ctx.close()

    # ===== GitHub App 방식 =====
    ctl(repo={'name': 'acme/priv', 'org': True, 'issues': ISSUES[:6], 'branches': [], 'private': True})
    ctl(installs=[{'id': 11, 'account': 'alice', 'type': 'user', 'selection': 'all', 'repos': ['t/r']},
                  {'id': 22, 'account': 'acme', 'type': 'org', 'selection': 'selected', 'repos': ['acme/priv'], 'members': ['alice']},
                  {'id': 33, 'account': 'other', 'type': 'org', 'repos': ['t/secret'], 'members': ['bob']}])
    ctl(nextUser='alice')
    ctx = setup_ctx(br); pg = watch(ctx.new_page())
    pg.goto(APPX + '/api/auth/login?return=/'); pg.wait_for_selector('#dd-btn', state='visible', timeout=15000)
    pg.click('#dd-btn'); pg.wait_for_selector('.dd-inst:has-text("acme") ~ .dd-item', timeout=15000)
    pg.wait_for_selector('.dd-pub-title', timeout=15000)
    check('App 방식: 연결 안 한 조직(공개 멤버십)의 공개 저장소도 함께 나온다', pg.locator('.dd-pub-title ~ .dd-item:has-text("u-swagger"), .dd-pub-title ~ .dd-item:has-text("acme / app")').count() >= 1, pg.inner_text('#dd-list')[-300:])
    txt = pg.inner_text('#dd-list')
    groups = pg.locator('.dd-inst:not(.dd-pub)').all_inner_texts()
    check('App 방식: 설치한 계정 · 조직별로 저장소가 묶여 나온다', len(groups) == 2 and 'alice' in groups[0] and 'acme' in groups[1] and pg.locator('.dd-item:has-text("priv")').count() == 1 and pg.locator('.dd-item').count() >= 2, groups)
    check('App 방식: 내가 속하지 않은 설치는 안 보인다', 'other' not in txt and 'secret' not in txt)
    pub = pg.evaluate("homePub.filter(g=>g.type==='user').map(g=>[g.avatar_url===auth.avatar,!!safeAvatar(g.avatar_url)])"); check('App 방식: 내 계정의 공개 저장소에도 내 프로필 사진', pub == [[True, True]], pub)
    check('App 방식: 비공개 저장소 표시', pg.locator('.dd-item:has-text("priv") .dd-private').count() == 1)
    href = pg.get_attribute('.dd-app-foot .dd-install', 'href') or ''
    check('App 방식: 「조직 · 저장소 더 가져오기」는 설치(+로그인) 흐름으로', href.startswith('/api/auth/install?return='), href)
    check('App 방식: 내 저장소/조직 저장소 탭은 숨김, 주소 직접 입력은 남김', not pg.is_visible('.dd-src') and pg.is_visible('#dd-manual'))
    pg.screenshot(path=OUT + '/9-app-dropdown.png')
    check('저장소 목록: 최근 선택을 따로 되풀이하지 않는다', '최근 선택' not in pg.inner_text('#dd-list') and len(set(pg.locator('.dd-item .dd-name').all_inner_texts())) == pg.locator('.dd-item').count(), pg.inner_text('#dd-list')[:200])
    pg.evaluate("(()=>{store.set(RECENT,JSON.stringify(['facebook/react','acme/priv']));setPicked('acme/priv');homeInstalls[0].repos=[...Array(30)].map((_,i)=>({full_name:'alice/r'+i,description:''}));closeDd()})()"); pg.click('#dd-btn'); pg.wait_for_timeout(150)
    seen = pg.evaluate("(()=>{const l=rectOf($('dd-list')),o=rectOf(document.querySelector('.dd-item.on'));const f=rectOf(document.querySelector('.dd-app-foot'));return [o.top>=l.top&&o.bottom<=f.top,l.top,l.bottom,f.top,o.top,o.bottom,$('dd-list').scrollTop]})()"); tx = pg.inner_text('#dd-list')
    pg.screenshot(path=OUT + '/11-dd-picked.png')
    check('저장소 목록: 지금 고른 저장소가 바로 보이고, 목록에 없는 저장소만 맨 아래에 남는다', seen[0] and '주소로 연 다른 저장소' in tx and pg.locator('.dd-item:has-text("react")').count() == 1 and pg.locator('.dd-item:has-text("priv")').count() == 1, (seen, tx[-200:]))
    pg.click('.dd-item:has-text("priv")'); pg.click('#ticket .go-btn'); loaded(pg)
    check('App 방식: 설치로 허용된 비공개 저장소 노선도', 'acme/priv' in unquote(pg.url) and pg.locator('#map-svg .st').count() > 0 and not pg.evaluate("document.getElementById('status').classList.contains('error')"), pg.url)
    pg.goto(APPX + '/?installation_id=22&setup_action=update'); loaded(pg)
    check('App 방식: 설치 후 돌아오면 주소의 설치 정보는 지운다', 'installation_id' not in pg.url and 'setup_action' not in pg.url, pg.url)
    pg.goto(APPX + '/'); pg.wait_for_selector('#dd-btn', state='visible', timeout=15000)
    pg.click('#dd-btn'); pg.wait_for_selector('.dd-inst', timeout=15000)
    # 목록 새로고침: 그사이 GitHub에서 바꾼 아이디 · 저장소 이름이 새로고침 한 번으로 바뀐다
    ctl(repo={'name': 'acme/priv', 'id': 77, 'org': True, 'issues': ISSUES[:6], 'branches': [], 'private': True}); pg.click('.dd-refresh'); pg.wait_for_function("ddNote==='새로고침했어요'", timeout=15000)
    p0 = pg.evaluate("[picked,auth.login]"); pg.evaluate("store.set(DUEKEY+'acme/priv','2099-12-31')")
    ctl(repo={'name': 'acme/renamed', 'id': 77, 'org': True, 'issues': ISSUES[:6], 'branches': [], 'private': True}); ctl(rename={'user': 'alice', 'login': 'alice-new'})
    ctl(installs=[{'id': 11, 'account': 'alice-new', 'type': 'user', 'selection': 'all', 'repos': ['t/r']}, {'id': 22, 'account': 'acme', 'type': 'org', 'selection': 'selected', 'repos': ['acme/renamed'], 'members': ['alice', 'alice-new']}])
    pg.wait_for_function("ddNote===''", timeout=8000); pg.click('.dd-refresh'); pg.wait_for_function("ddNote==='새로고침했어요'", timeout=15000)
    p1 = pg.evaluate("[picked,auth.login,$('t-login').textContent,store.get(DUEKEY+'acme/renamed')]"); tx = pg.inner_text('#dd-list')
    check('목록 새로고침: 아이디 · 저장소 이름 · 고른 저장소 · 마감일까지 새 이름으로, 목록은 연 채로', p0 == ['acme/priv', 'alice'] and p1 == ['acme/renamed', 'alice-new', '@alice-new', '2099-12-31'] and 'renamed' in tx and '/ priv' not in tx and pg.locator('#dd-pop').is_visible(), (p0, p1, tx[:300]))
    ctl(rename={'user': 'alice', 'login': 'alice'})
    keys = pg.evaluate("Object.keys(sessionStorage).filter(k=>k.startsWith('issue-map:installs:')).length")
    pg.evaluate('dropAccountLists()')
    left = pg.evaluate("Object.keys(sessionStorage).filter(k=>k.startsWith('issue-map:installs:')).length")
    check('App 방식: 설치 목록은 탭에만 두고 로그아웃 때 지운다', keys > 0 and left == 0, (keys, left))
    ctx.close()
    # 한 번에: 첫 화면 큰 버튼 → GitHub에서 조직 · 저장소 고르고 Install & Authorize → 로그인된 채 돌아와 그 저장소 노선도
    ctl(installs=[], installFlow={'callback': APPX + '/api/auth/callback', 'user': 'alice', 'action': 'install', 'install': {'id': 55, 'account': 'acme', 'type': 'org', 'selection': 'selected', 'repos': ['acme/priv'], 'members': ['alice']}})
    ctx = setup_ctx(br); pg = watch(ctx.new_page())
    pg.goto(APPX + '/'); pg.wait_for_selector('#gh-login', state='visible', timeout=15000)
    check('첫 화면 버튼은 「GitHub로 로그인」 하나', pg.inner_text('#gh-login').strip() == 'GitHub로 로그인' and pg.locator('#gh-login-only').count() == 0)
    pg.screenshot(path=OUT + '/9-app-start.png')
    pg.click('#gh-login'); loaded(pg)
    check('App 방식: GitHub에서 설치하면서 로그인까지 끝내고 돌아오면 그 저장소 노선도가 바로 열린다', 'acme/priv' in unquote(pg.url) and pg.locator('#map-svg .st').count() > 0 and 'installation_id' not in pg.url, pg.url)
    ctx.close()
    ctl(installFlow=None)
    ctl(installs=[], installFlow={'callback': APPX + '/', 'withAuth': False, 'user': 'alice', 'action': 'install', 'install': {'id': 56, 'account': 'acme', 'type': 'org', 'selection': 'selected', 'repos': ['acme/priv'], 'members': ['alice']}})
    ctx = setup_ctx(br); pg = watch(ctx.new_page())
    pg.goto(APPX + '/'); pg.click('#gh-login'); loaded(pg)
    check('App 방식: Setup URL로 돌아와도(앱 설정을 안 바꿔도) 로그인 한 번으로 저장소까지 열린다', 'acme/priv' in unquote(pg.url) and pg.locator('#map-svg .st').count() > 0, pg.url)
    ctx.close()
    ctl(installFlow=None, installs=[{'id': 11, 'account': 'alice', 'type': 'user', 'selection': 'all', 'repos': ['t/r']}, {'id': 22, 'account': 'acme', 'type': 'org', 'selection': 'selected', 'repos': ['acme/priv'], 'members': ['alice']}])
    # 설치하고 돌아오면(로그인 전, 예전에 '로그인 없음'을 기억해 둔 브라우저여도) 바로 로그인 → 설치한 저장소 노선도
    ctx = setup_ctx(br); pg = watch(ctx.new_page())
    pg.goto(APPX + '/'); pg.evaluate("localStorage.setItem('issue-map:noauth', String(Date.now()+600000))")
    pg.goto(APPX + '/?installation_id=22&setup_action=install'); loaded(pg)
    check('App 방식: 설치 후 돌아오면 자동 로그인하고 고른 저장소(하나)를 바로 연다', 'acme/priv' in unquote(pg.url) and pg.locator('#map-svg .st').count() > 0, pg.url)
    pg.goto(APPX + '/'); pg.wait_for_selector('#dd-btn', state='visible', timeout=15000)
    ctl(installs=[{'id': 11, 'account': 'alice', 'type': 'user', 'selection': 'selected', 'repos': ['t/r', 'acme/priv']}])
    pg.evaluate("for(const k of Object.keys(sessionStorage))if(k.startsWith('issue-map:installs:'))sessionStorage.removeItem(k)")
    pg.goto(APPX + '/?installation_id=11&setup_action=update'); pg.wait_for_selector('#dd-pop:not([hidden]) .dd-item', timeout=15000)
    check('App 방식: 고른 저장소가 여러 개면 첫 저장소를 골라 두고 목록을 연다', pg.locator('.dd-item.on').count() == 1, pg.inner_text('#dd-list')[:120])
    pg.goto(APPX + '/?setup_action=request'); pg.wait_for_selector('#dd-pop:not([hidden]) .dd-item', timeout=15000); pg.wait_for_timeout(300)
    check('App 방식: 조직에 설치를 요청만 하고 돌아오면 내 저장소로 넘어가지 않고 요청 안내를 보여 준다', urlparse(pg.url).path == '/' and '?repo=' not in pg.url and '설치를 요청' in pg.inner_text('#auth-notice'), pg.url)
    ctx.close()
    ctl(installs=[])

    # ===== 사이트에 저장한 마감일 =====
    ctl(repo={'name': 't/due', 'issues': ISSUES, 'branches': BRANCHES, 'writers': ['alice']}); ctl(nextUser='alice')
    old = APPD + '/t/due?due=2099-12-31'; back = APPD + '/api/auth/login?return=/%3Frepo%3Dt/due%26due%3D2099-12-31'
    def due_is(p, v): p.wait_for_function("v=>dueSaved!==undefined&&due===v", arg=v, timeout=8000); return True
    cw = setup_ctx(br); pw1 = watch(cw.new_page()); pw1.goto(back); settled(pw1)
    check('저장한 적이 없으면 링크의 마감일', due_is(pw1, '2099-12-31') and pw1.evaluate('dueSaved') is None)
    pw1.click('#due-btn'); check('모두에게 보인다고 알려 준다', '모두에게' in pw1.inner_text('#due-msg')); pw1.screenshot(path=OUT + '/11-due-pop.png')
    pw1.fill('#due-edit', '2027-01-10'); pw1.click('#due-save'); pw1.wait_for_selector('#due-pop', state='hidden')
    check('쓰기 권한이 있으면 사이트에 저장', pw1.evaluate('[due,dueSaved]') == ['2027-01-10'] * 2 and not pw1._errs, pw1._errs)
    pw1.click('#share'); pw1.wait_for_timeout(150); check('사이트에 저장했으면 링크에 마감일을 넣지 않는다', pw1.evaluate('navigator.clipboard.readText()') == APPD + '/t/due')
    ca = setup_ctx(br); pa = watch(ca.new_page()); pa.goto(old); loaded(pa)
    check('로그인하지 않은 사람이 옛날 링크로 들어와도 새 날짜', due_is(pa, '2027-01-10') and '1월 10일' in pa.text_content('#due-btn') and pa.url == APPD + '/t/due', pa.url)
    pa.click('#due-btn'); pa.fill('#due-edit', '2027-05-05'); pa.click('#due-save')
    check('로그인하지 않으면 바꾸지 못하고 이유를 알려 준다', '로그인' in pa.inner_text('#due-msg') and pa.evaluate('due') == '2027-01-10' and pa.locator('#due-pop').is_visible(), pa.inner_text('#due-msg')); ca.close()
    ctl(nextUser='bob'); cb = setup_ctx(br); pb = cb.new_page(); pb.goto(back); settled(pb); due_is(pb, '2027-01-10')
    pb.click('#due-btn'); pb.click('#due-clear'); pb.wait_for_function("document.getElementById('due-msg').textContent.includes('쓰기 권한')", timeout=8000)
    check('쓰기 권한이 없으면 바꾸지 못한다', pb.evaluate('due') == '2027-01-10'); cb.close(); ctl(nextUser='alice')
    pw1.click('#due-btn'); pw1.click('#due-clear'); pw1.wait_for_selector('#due-pop', state='hidden'); pw1.goto(old); loaded(pw1)
    check('지운 마감일은 옛날 링크로도 되살아나지 않는다', due_is(pw1, '') and '마감일 추가' in pw1.text_content('#due-btn')); cw.close()
    # 저장소를 연결하지 않은 곳: 직접 정한 날짜는 옛날 링크가 덮어쓰지 않고, 링크로 받은 날짜는 새 링크로 바뀐다
    cn = setup_ctx(br); pn = cn.new_page(); pn.goto(APP + '/t/r?due=2099-12-31'); loaded(pn); pn.goto(APP + '/t/r?due=2099-12-30'); loaded(pn); d1 = pn.evaluate('due')
    pn.click('#due-btn'); pn.fill('#due-edit', '2027-01-10'); pn.click('#due-save'); pn.goto(APP + '/t/r?due=2099-12-31'); loaded(pn)
    check('직접 정한 마감일을 옛날 링크가 덮어쓰지 않는다', [d1, pn.evaluate('due')] == ['2099-12-30', '2027-01-10'], (d1, pn.evaluate('due'))); cn.close()

    # ===== PR 알림 (웹 푸시) =====
    # 시험 브라우저는 진짜 푸시 서버에 붙지 못하고 알림 권한도 늘 거부로 답하므로 그 둘만 흉내 내고, 나머지(스위치 · 서버 등록 · GitHub 신호 · 보내기)는 실제로 돌린다
    import hashlib, hmac
    def hook(event, d):
        raw = json.dumps(d).encode(); sig = 'sha256=' + hmac.new(b'e2e-webhook-secret-0123456789', raw, hashlib.sha256).hexdigest()
        return json.loads(urllib.request.urlopen(urllib.request.Request(APPP + '/api/webhook', data=raw, method='POST', headers={'x-github-event': event, 'x-github-delivery': 'e2e-%f' % time.time(), 'x-hub-signature-256': sig})).read())['sent']
    for n, rid in [('on', 901), ('off', 902)]: ctl(repo={'name': 'push/' + n, 'id': rid, 'issues': ISSUES, 'branches': BRANCHES})
    ctl(nextUser='alice', reset=True, installs=[{'id': 91, 'account': 'push', 'repos': ['push/on']}])
    cq = setup_ctx(br)
    cq.add_init_script("Object.defineProperty(Notification,'permission',{get:()=>localStorage.getItem('fake-perm')||'granted'});{const K='fake-sub',mk=()=>{const s={endpoint:'%s/__push/e2e',keys:{p256dh:'%s',auth:'A'.repeat(22)}};return {...s,options:{},toJSON:()=>s,unsubscribe:async()=>{localStorage.removeItem(K);return true}}};PushManager.prototype.getSubscription=async()=>localStorage.getItem(K)?mk():null;PushManager.prototype.subscribe=async()=>{localStorage.setItem(K,'1');return mk()}}" % (GH, VAPID['publicKey']))
    pq = watch(cq.new_page()); pq.goto(APPP + '/api/auth/login?return=/%3Frepo%3Dpush/on'); settled(pq); pq.click('#auth-slot .profile')
    sw = lambda: pq.get_attribute('.alert-btn', 'aria-checked')
    opened = lambda rid, who: hook('pull_request', {'action': 'opened', 'pull_request': {'number': 7, 'title': 'x', 'state': 'open', 'draft': False, 'user': {'login': who, 'id': 1 if who == 'alice' else 2}}, 'repository': {'id': rid, 'full_name': 'push/on', 'private': False}})
    # 차단한 뒤 켜면: 허용으로 바꾸는 방법을 주소창 아래에 잠깐 알려 주고, 안내가 사라진 뒤에 바꿔도 바로 켠다
    perm = lambda v: pq.evaluate("v=>localStorage.setItem('fake-perm',v)", v)
    perm('denied'); pq.click('.alert-btn'); pq.wait_for_selector('#alert-toast', state='visible'); u1 = pq.inner_text('#alert-toast'), sw(), pq.locator('#auth-slot .auth-menu').is_visible(); pq.screenshot(path=OUT + '/10-alert-blocked.png')
    pq.wait_for_selector('#alert-toast', state='hidden', timeout=9000)
    check('PR 알림: 차단돼 있으면 허용하는 방법을 주소창 아래에 잠깐 알려 주고 사라진다', '허용' in u1[0] and u1[1:] == ('false', True), u1)
    perm('granted'); pq.evaluate("dispatchEvent(new Event('focus'))"); pq.wait_for_function("document.querySelector('.alert-btn').getAttribute('aria-checked')==='true'&&!document.querySelector('.alert-btn').disabled", timeout=8000)
    pq.click('.alert-btn'); pq.wait_for_function("document.querySelector('.alert-btn').getAttribute('aria-checked')==='false'&&!document.querySelector('.alert-btn').disabled", timeout=8000); pq.evaluate("dispatchEvent(new Event('focus'))"); pq.wait_for_timeout(300)
    check('PR 알림: 안내가 사라진 뒤 허용해도 바로 켜지고, 직접 끈 뒤에는 저절로 켜지지 않는다', sw() == 'false')
    a = sw(), opened(901, 'bob'); pq.click('.alert-btn')
    pq.wait_for_function("document.querySelector('.alert-btn').getAttribute('aria-checked')==='true'&&!document.querySelector('.alert-btn').disabled", timeout=8000); pq.screenshot(path=OUT + '/10-alert-switch.png')
    said2 = '확인 알림' in pq.inner_text('.alert-help')
    check('PR 알림: 처음에는 꺼져 있고, 켜면 메뉴가 열린 채로 켜진다', a == ('false', 0) and sw() == 'true' and pq.locator('#auth-slot .auth-menu').is_visible(), a)
    # 켜 둔 채로 사이트 설정에서 막으면 꺼진 것으로 보이고, 다시 허용하면 저절로 켜지고 새로 등록한다
    n0 = len(mstate()['pushes']); perm('denied'); pq.evaluate("dispatchEvent(new Event('focus'))"); pq.wait_for_timeout(200); off = sw(), pq.inner_text('.alert-help'); pq.evaluate("localStorage.removeItem('fake-sub');dropPushed()")
    perm('granted'); pq.evaluate("dispatchEvent(new Event('focus'))"); pq.wait_for_function("localStorage.getItem('fake-sub')==='1'", timeout=8000); pq.wait_for_timeout(800)
    check('PR 알림: 사이트 설정에서 막았다가 다시 허용하면 스위치가 따라가고 알림도 이어진다', off[0] == 'false' and '차단' in off[1] and sw() == 'true' and len(mstate()['pushes']) == n0 + 1, (off, sw(), len(mstate()['pushes']) - n0))
    said = pq.inner_text('.alert-help'); base = len(mstate()['pushes']); check('PR 알림: 켜면 서버가 이 기기로 확인 알림을 보낸다', base >= 2 and said2, (base, said))
    pq.goto('about:blank')
    check('PR 알림: 탭을 닫아도 남의 새 PR만 보낸다', (opened(901, 'bob'), opened(901, 'alice')) == (1, 0) and len(mstate()['pushes']) == base + 1, mstate()['pushes'])
    pq.goto(APPP + '/?repo=push/off'); settled(pq); pq.click('#auth-slot .profile'); pq.wait_for_function("document.querySelector('.alert-help').textContent.includes('설치돼 있지 않아')", timeout=8000)
    check('PR 알림: GitHub App이 없는 저장소에서는 오지 않는다고 알려 주고, 다른 저장소 알림은 그대로다', sw() == 'true' and opened(902, 'bob') == 0 and opened(901, 'bob') == 1)
    # 저장소 탭: 닫으면 그 저장소의 알림만 멈추고, 탭을 누르면 로그인 확인 없이 저장해 둔 노선도가 바로 뜬다
    names = lambda: pq.evaluate("[...document.querySelectorAll('.rt-tab')].map(a=>a.title+(a.hasAttribute('aria-current')?'*':''))")
    t1 = names(); pq._reqs.clear(); pq.click('.rt-tab >> nth=0'); pq.wait_for_url(re.compile('/push/on')); settled(pq); t2 = names(); asked = [u for u in pq._reqs if '/api/' in u]
    check('저장소 탭: 연 순서대로 남고, 누르면 바로 바뀐다', t1 == ['push/on', 'push/off*'] and t2 == ['push/on*', 'push/off'] and pq.locator('.line-row').count() >= 2 and not any('/api/auth/me' in u or '/issues' in u for u in asked), (t1, t2, asked)); pq.screenshot(path=OUT + '/12-repo-tabs.png')
    pq.goto(APPP + '/push/nope'); pq.wait_for_function("document.getElementById('notice').hidden===false||!loading&&!checking", timeout=8000); pq.wait_for_timeout(600); n1 = names(); pq.goto(APPP + '/push/off'); settled(pq)
    check('저장소 탭: 열지 못한 저장소는 남지 않는다', n1[-1] == 'push/nope*' and names() == ['push/on', 'push/off*'], (n1, names()))
    pq.click('.rt-close >> nth=0'); pq.wait_for_timeout(500)
    check('저장소 탭을 닫으면 그 저장소의 알림도 멈춘다', names() == ['push/off*'] and opened(901, 'bob') == 0, names())
    pq.goto(APPP + '/push/on'); settled(pq); pq.wait_for_timeout(300); back = opened(901, 'bob'); pq.click('.is-now .rt-close'); pq.wait_for_url(re.compile('/push/off')); settled(pq)
    check('보고 있던 탭을 닫으면 옆 저장소로 간다', back == 1 and names() == ['push/off*'], (back, names()))
    pq.goto(APPP + '/push/on'); settled(pq); pq.click('#auth-slot .profile')
    pq.click('.alert-btn'); pq.wait_for_function("document.querySelector('.alert-btn').getAttribute('aria-checked')==='false'", timeout=8000); pq.wait_for_timeout(300)
    check('PR 알림을 끄면 모든 저장소의 알림이 멈춘다', opened(901, 'bob') == 0)
    calls = pq.evaluate("""async()=>{const of=window.fetch,U=PushManager.prototype.subscribe;let n=0,subs=0;PushManager.prototype.subscribe=function(...a){subs++;return U.apply(this,a)};
      window.fetch=(u,o)=>String(u).startsWith('/api/push')&&o&&o.method==='POST'?Promise.resolve(new Response(JSON.stringify(n++?{ok:true,id:901}:{code:'gone'}),{status:n>1?200:410})):of(u,o);
      localStorage.setItem('fake-sub','1');const r=await registerRepo('push/on');window.fetch=of;PushManager.prototype.subscribe=U;localStorage.removeItem('fake-sub');dropPushed();return [r,n,subs]}""")
    check('PR 알림: 푸시 주소가 없어졌으면 새로 만들어 다시 등록한다', calls == ['ok', 2, 1], calls)
    pq.click('.alert-btn'); pq.wait_for_timeout(200); pq.goto(APPP + '/?repo=push/on'); settled(pq); b = opened(901, 'bob'); pq.click('#auth-slot .profile'); pq.click('#auth-slot .menu-item.danger'); pq.wait_for_selector('#gh-login', timeout=8000)
    check('로그아웃하면 이 브라우저의 알림도 꺼진다', b == 1 and opened(901, 'bob') == 0, b); cq.close(); ctl(installs=[])

    # ===== 모바일 =====
    for label, base in [('비로그인', STATIC), ('로그인', APP)]:
        ctx = setup_ctx(br, (390, 844)); pg = watch(ctx.new_page())
        if label == '로그인': pg.goto(APP + '/api/auth/login?return=/%3Frepo%3Dt/r%26due%3D2099-12-31')
        else: pg.goto(base + '/?repo=t/r&due=2099-12-31')
        loaded(pg)
        check('모바일(' + label + '): 가로 스크롤 없음', no_hscroll(pg))
        pg.screenshot(path=OUT + '/4-mobile-' + ('anon' if label == '비로그인' else 'login') + '.png')
        if label == '로그인':
            pg.click('#auth-slot .profile'); pg.wait_for_timeout(150)
            box = pg.locator('#auth-slot .auth-menu').bounding_box()
            check('모바일: 프로필 메뉴가 화면 안에', box and box['x'] >= 0 and box['x'] + box['width'] <= 390, box)
            pg.screenshot(path=OUT + '/5-mobile-menu.png')
        ctx.close()
    # 휴대폰: GitHub 앱이 켜지는 주소로 간다 (조건이 붙은 목록 주소는 GitHub 앱에서 열리지 않는다)
    ctl(repo={'name': 't/r', 'issues': ISSUES, 'branches': BRANCHES, 'openPrs': [{'created_at': '2026-12-20T00:00:00Z', 'number': 12, 'title': '조회 고치기', 'by': 'bob'}, {'created_at': '2026-12-21T00:00:00Z', 'number': 13, 'title': '아주 긴 제목 ' * 12, 'by': 'carol'}], 'approved': {'alice': [{'number': 9, 'title': '내 것'}]}})
    ph = setup_ctx(br, (390, 844), has_touch=True, is_mobile=True)
    pg = watch(ph.new_page()); pg.goto(APP + '/api/auth/login?return=/%3Frepo%3Dt/r'); loaded(pg); pg.wait_for_function("prInfo&&prInfo.count===2&&prInfo.mineOne===9", timeout=8000)
    aim = [pg.get_attribute('.pr-pill:not(.is-ok)', 'href'), pg.get_attribute('.pr-pill.is-ok', 'href')]
    check('휴대폰: PR 버튼은 GitHub 앱이 켜지는 주소로 간다 (하나면 그 PR, 여러 개면 조건 없는 목록)', aim == ['https://github.com/t/r/pulls', 'https://github.com/t/r/pull/9'], aim)
    # 맨 위에서 당기면 내용이 따라 내려오고, 놓으면 새로 받는다
    PULL = """([x,y])=>{const t=document.querySelector('.lines-card')||document.body,f=(k,a,b)=>{const p=new Touch({identifier:1,target:t,clientX:100+a,clientY:200+b});t.dispatchEvent(new TouchEvent(k,{bubbles:true,cancelable:true,touches:k==='touchend'?[]:[p],changedTouches:[p]}))};
      window.stay=1;f('touchstart',0,0);for(let i=1;i<=6;i++)f('touchmove',x*i/6,y*i/6);f('touchend',x,y)}"""
    DOWN = "document.querySelector('#dash main').style.transform"
    settled(pg); kept = []; pg._reqs.clear()
    for prep, move in [("scrollTo(0,0)", [0, 70]), ("scrollTo(0,0)", [200, 60]), ("scrollTo(0,400)", [0, 200])]:
        pg.evaluate(prep); pg.evaluate(PULL, move); pg.wait_for_timeout(700); kept.append(pg.evaluate(DOWN) == '' and not any('/api/github/issues' in u for u in pg._reqs))
    check('당겨서 새로고침: 조금만 당기거나, 옆으로 밀거나, 맨 위가 아니면 하지 않는다', kept == [True] * 3, kept)
    pg.evaluate("scrollTo(0,0)"); pg._reqs.clear(); pg.evaluate(PULL, [0, 200]); held = pg.evaluate(DOWN); pg.wait_for_function(DOWN + "===''", timeout=8000); settled(pg)
    check('당겨서 새로고침: 내용이 내려온 채로 이슈와 PR을 새로 받고 제자리로 돌아간다', held == 'translateY(64px)' and pg.evaluate('window.stay===1') and any('/api/github/issues' in u for u in pg._reqs) and any('open-prs' in u for u in pg._reqs) and not pg._errs, (held, pg._reqs, pg._errs))
    # 맨 위로 버튼: 내려가면 나타나고, 누르면 맨 위로 간 뒤 사라진다
    pg.evaluate("scrollTo(0,0)"); pg.wait_for_function("!document.querySelector('.to-top').classList.contains('is-on')"); pg.evaluate("scrollTo(0,document.body.scrollHeight)"); pg.wait_for_selector('.to-top.is-on', timeout=5000)
    tb = pg.locator('.to-top').bounding_box(); pg.click('.to-top'); pg.wait_for_function("scrollY===0&&!document.querySelector('.to-top').classList.contains('is-on')", timeout=8000)
    check('맨 위로 버튼: 내려가면 나타나고, 누르면 맨 위로 간다', tb['width'] == 44 and tb['x'] + tb['width'] <= 390, tb)
    # 알림에서 온 화면: GitHub 앱이 없으면 웹으로 열고, 앱에 다녀오면 그 저장소의 노선도로 간다
    ph.route('https://github.com/**', lambda r: r.fulfill(status=200, body='<title>web</title>', headers={'content-type': 'text/html'}))
    YES, NO = '.ask-pr a', '.ask-pr button'; op = watch(ph.new_page()); op.goto(APP + '/open.html?pr=t/r/9&at=5'); op.wait_for_selector(YES); first = [op.inner_text('.ask-pr h2'), op.inner_text('.ask-pr p'), op.get_attribute(YES, 'href'), 't/r' in op.url and '#' not in op.url]; loaded(op); op.wait_for_timeout(400); op.screenshot(path=OUT + '/13-ask-pr.png')
    op.click(NO); shut = not op.is_visible('.ask-pr') and op.locator('.line-row').count() >= 2; op.reload(); loaded(op); again = op.locator('.ask-pr').count()
    check('아이폰 알림: 노선도 위에서 GitHub로 열지 묻고, 취소하면 노선도가 남고 다시 묻지 않는다', first == ['‘GitHub’에서 열겠습니까?', 'PR #9\nt/r', 'https://github.com/t/r/pull/9', True] and shut and again == 0 and not op._errs, (first, shut, again, op._errs))
    op.goto(APP + '/open.html?pr=t/r/9'); op.click(YES); op.wait_for_url('https://github.com/t/r/pull/9', timeout=5000); check('아이폰 알림: 「열기」를 누르면 그 PR로 간다', True); op.close()
    vis = "h=>{Object.defineProperty(document,'hidden',{value:h,configurable:true});document.dispatchEvent(new Event('visibilitychange'))}"; DONE = "localStorage.getItem('issue-map:note-done')||''"
    op = ph.new_page(); op.add_init_script("Object.defineProperty(document,'hidden',{value:true,configurable:true})"); op.goto(APP + '/open.html?pr=t/r/9&at=9999999999999'); op.wait_for_selector(YES)
    asleep = op.evaluate(DONE); op.evaluate(vis, False); awake = op.evaluate(DONE); op.evaluate("localStorage.removeItem('issue-map:note-done')"); op.close()
    check('아이폰 알림: 숨은 채로 열리면 처리한 것으로 적지 않고, 보이면 적는다', asleep != '9999999999999' and awake == '9999999999999', (asleep, awake))
    mc = setup_ctx(br, user_agent='Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.5 Safari/605.1.15'); mc.route('https://github.com/**', lambda r: r.fulfill(status=200, body='<title>web</title>', headers={'content-type': 'text/html'}))
    op = mc.new_page(); op.goto(APP + '/open.html?pr=t/r/9'); op.wait_for_url('https://github.com/t/r/pull/9', timeout=2000); check('Mac 알림: 앱 주소를 거치지 않고 바로 웹으로 연다', True); mc.close()
    op = ph.new_page(); op.goto(APP + '/manifest.json'); op.evaluate("u=>{setTimeout(()=>{location.href=u},50)}", APP + '/open.html?pr=//evil.example/1'); op.wait_for_selector('#dash', state='attached', timeout=8000)
    op.goto(APP + '/open.html?pr=//evil.example/1'); op.wait_for_selector('#dash', state='attached', timeout=8000)
    check('아이폰 알림: 잘못된 주소면 이슈로 첫 화면으로 간다', op.url.startswith(APP + '/') and 'open.html' not in op.url, op.url); op.close()
    # 튜토리얼: 설명하는 곳만 밝게 보여 주고, 끝내거나 건너뛰면 그 계정에는 다시 나오지 않는다
    hc = setup_ctx(br); hp = watch(hc.new_page()); hp.goto(APP + '/t/r#tour'); hp.wait_for_selector('#tour[open]', timeout=15000); cnt = lambda: hp.inner_text('#tour-count')
    steps = [cnt()]; hp.wait_for_timeout(700); keys = lambda: [k.is_visible() for k in hp.locator('#tour kbd').all()]; k1 = keys()
    lit = hp.evaluate("(()=>{const h=document.querySelector('#tour-hole').getBoundingClientRect(),r=document.querySelector('#lines .line-row').getBoundingClientRect();return h.left<=r.left&&h.right>=r.right&&h.top<=r.top&&h.bottom>=r.bottom})()")
    for k in ['Space', 'ArrowLeft', 'ArrowRight', 'Enter', 'Space', 'Space']: hp.keyboard.press(k); steps.append(cnt())
    last = hp.inner_text('#tour-next'); k5 = keys(); hp.keyboard.press('Space'); gone = not hp.locator('#tour').is_visible()
    check('튜토리얼: 설명하는 곳을 비추고, 스페이스바 · 방향키 · Enter로 넘기면 끝난다', lit and steps == ['1 / 5', '2 / 5', '1 / 5', '2 / 5', '3 / 5', '4 / 5', '5 / 5'] and last == '시작하기' and gone and not hp._errs, (lit, steps, last, gone, hp._errs))
    check('튜토리얼: 키 안내는 첫 단계에만 나온다', k1 == [True] * 3 and k5 == [False] * 3, (k1, k5))
    hp.reload(); loaded(hp); hp.wait_for_timeout(300); again = hp.locator('#tour').is_visible(); hp.click('.actions [data-tour]'); back = hp.locator('#tour').is_visible(); hp.click('#tour-skip'); skipped = not hp.locator('#tour').is_visible(); hp.click('.actions [data-tour]'); hp.keyboard.press('Escape'); skipped = skipped and not hp.locator('#tour').is_visible()
    who = hp.evaluate("(()=>{const o={...auth},r=[];const t=l=>{auth.loggedIn=true;auth.login=l;tour.first();const on=$('tour').open;r.push(on);if(on)$('tour-skip').click()};t('amy');t('amy');t('ben');t('ben');Object.assign(auth,o);return r})()")
    check('튜토리얼: 계정마다 한 번만 나오고, 「사용법」으로 다시 보고, 버튼이나 Esc로 건너뛸 수 있다', not again and back and skipped and who == [False, False, True, False], (again, back, skipped, who)); hc.close()
    # 아이폰이 주소를 무시하고 이슈로만 켰을 때: 서비스 워커가 적어 둔 PR로 이어서 가고, 한 번만 연다
    ip = setup_ctx(br, (390, 844), has_touch=True, is_mobile=True, user_agent='Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148')
    ip.route('https://github.com/**', lambda r: r.fulfill(status=200, body='<title>web</title>', headers={'content-type': 'text/html'}))
    op = ip.new_page(); op.goto(APP + '/'); op.wait_for_selector('#dash', state='attached')
    op.evaluate("async()=>{const at=Date.now();await (await caches.open('issuro-note')).put('/noted',new Response(JSON.stringify({to:'/open.html?pr=t/r/9&at='+at,at})));setTimeout(()=>document.dispatchEvent(new Event('visibilitychange')),50)}")
    op.wait_for_selector(YES, timeout=8000); app = op.get_attribute(YES, 'href'); op.goto(APP + '/'); op.wait_for_timeout(3200)
    check('아이폰 알림: 이슈로만 켜져도 누른 PR로 이어서 가고, 한 번만 연다', app == 'https://github.com/t/r/pull/9' and op.locator('.ask-pr').count() == 0, (app, op.url))
    # 홈 화면 앱에서는 웹이 위에 겹쳐 열리고 이 화면은 남는다(204로 흉내). 그 뒤에서 노선도로 바뀐다
    ip.add_init_script("Object.defineProperty(navigator,'standalone',{value:true})"); ip.unroute('https://github.com/**'); ip.route('https://github.com/**', lambda r: r.fulfill(status=204))
    op.goto(APP + '/open.html?pr=t/r/9'); op.click(YES); op.wait_for_selector('.ask-pr', state='detached', timeout=5000); op.wait_for_selector('#dash', state='attached', timeout=9000); check('아이폰 알림: 웹으로 열었다 닫으면 노선도가 보인다', 't/r' in op.url and 'open.html' not in op.url and op.locator('.ask-pr').count() == 0, op.url); ip.close()
    ph.close()
    br.close()
except Exception as e:
    import traceback; traceback.print_exc(); check('테스트 진행 중 예외', False, repr(e)[:300])
finally:
    for p in procs: p.terminate()
    logs = b''.join(p.stdout.read() or b'' for p in procs if p.stdout)
    check('서버 로그에 토큰 · 비밀값 없음', not re.search(rb'ghu_|ghr_|test-client-secret|e2e-session-secret', logs), logs[-300:])
    fails = [r for r in results if not r[1]]
    print('\n%d개 중 %d개 통과' % (len(results), len(results) - len(fails)))
    sys.exit(1 if fails else 0)
