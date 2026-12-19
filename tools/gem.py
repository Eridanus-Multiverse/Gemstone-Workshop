#!/usr/bin/env python3
"""宝石花工坊：写一行配方，出一张图，给一条能转着看的链接。给会跑命令的 agent 用。

  python3 tools/gem.py stone '坦桑石，长春花形，6.26 毫米，最深，无烧'
  python3 tools/gem.py flower 樱花 [--st 粉晶]

stone 是裸石（stone.html）；flower 是花册里开足的一朵（flowers.html?k=<花>&b=1），花名写中文或英文键，--st 换瓣的石头。
打印四样：页面读回来的配方（花是拍到的花名）、未用切工和认不出的词、PNG 路径、链接。退出码：拍成 0；等不到 ready 但截了图 2；出错 1。

  --root 目录    站点根，默认仓库里的 web/
  --out 文件     PNG 存哪，默认当前目录 gem-<时间>.png
  --site 网址    链接前缀（站点挂在哪），默认不写、只给页面相对路径
  --size 宽x高   默认 1000x560
  --wait 秒      等画面停稳最多多久，默认 120；整条命令再多 30 秒收尾
  --soft         软件 WebGL（SwiftShader）。Linux 上默认就开：没有 GPU 的机器上不加这几个开关就根本没有 WebGL

只用 Python 标准库。网页服务在本进程里、只听 127.0.0.1、只出站点根；Chrome 用临时资料目录，跑完删掉。
跟 Chrome 说话走调试管道（它从 fd 3 读、往 fd 4 写，一条一个 JSON、以 \\0 结尾）。换 Chrome：环境变量 GEM_CHROME。
"""
import argparse, base64, fcntl, functools, glob, http.server, json, os, shutil, signal, subprocess, sys, tempfile, threading, time
import urllib.parse

HERE = os.path.dirname(os.path.abspath(__file__))
PAGES = {'stone': 'stone.html', 'flower': 'flowers.html'}
# 读回来：裸石看 <gem-stone> 解析好的那行和认不出的词；花看页面标题（拍的是哪种花）和花底下那行字（换了石头就是石头名）
READBACK = {
    'stone': "(() => { const s = document.querySelector('gem-stone'); return JSON.stringify({ line: s?.line ?? '', note: [s?.parsed?.unusedCuts?.length && '未用切工：' + s.parsed.unusedCuts.join('、'), s?.parsed?.skipped?.length && '认不出：' + s.parsed.skipped.join('、')].filter(Boolean).join('；') }); })()",
    'flower': "JSON.stringify({ key: document.querySelector('#shelf .on')?.dataset.k ?? '', line: [document.querySelector('#title')?.textContent ?? '', ...[...document.querySelectorAll('.tag')].map(t => t.textContent)].join('，') })",
}


# 只看截图里画布占的那一块，右边的字不算。让浏览器自己解 PNG，不另装图像库。
CHECK_IMAGE = """async src => {
  const c = document.querySelector('gem-stone')?.shadowRoot?.querySelector('canvas') ?? document.querySelector('#stage canvas');
  if (!c?.width || !c.height) return '没有画布';
  const r = c.getBoundingClientRect(), x = Math.max(0, r.left), y = Math.max(0, r.top);
  const w = Math.min(innerWidth, r.right) - x, h = Math.min(innerHeight, r.bottom) - y;
  if (w <= 0 || h <= 0) return '看不到画布';
  const image = new Image();
  image.src = 'data:image/png;base64,' + src;
  await image.decode();
  const ctx = document.createElement('canvas').getContext('2d');
  ctx.drawImage(image, x + w * .1, y + h * .1, w * .8, h * .8, 0, 0, 64, 64);
  const pixels = ctx.getImageData(0, 0, 64, 64).data;
  return pixels.some((v, i) => Math.abs(v - pixels[i % 4]) > 3) ? '' : '空图，画布内没有图案';
}"""


def find_chrome():
    if os.environ.get('GEM_CHROME'):
        return os.environ['GEM_CHROME']
    if sys.platform == 'darwin':
        for p in ('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium',
                  os.path.expanduser('~/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')):
            if os.path.exists(p):
                return p
    for name in ('google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'chrome'):
        p = shutil.which(name)
        if p:
            return p
    # playwright 装的那份（新的排前面）
    hits = sorted(glob.glob(os.path.expanduser('~/.cache/ms-playwright/chromium-*/chrome-linux*/chrome')), reverse=True)
    if hits:
        return hits[0]
    raise SystemExit('找不到 Chrome / Chromium：装一个，或者用 GEM_CHROME 指过去')


class Abort(Exception):
    pass


def on_signal(signum, _frame):
    raise Abort('总时限到了' if signum == signal.SIGALRM else f'收到信号 {signum}')


class Server(http.server.ThreadingHTTPServer):
    request_queue_size = 128   # 页面一口气拉几十个模块，默认只排 5 个，排不下的连接会被掐断、页面一直等不到 ready
    daemon_threads = True


class Handler(http.server.SimpleHTTPRequestHandler):
    bad = []

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()

    def log_request(self, code='-', size='-'):
        if isinstance(code, int) and code >= 400 and not self.path.startswith('/favicon.ico'):
            Handler.bad.append(f'http {code} {self.path}')

    def log_message(self, *a):
        pass


class Pipe:
    """调试管道：读的那头一条线程按 \\0 切开；带 id 的是回话，别的是事件。"""

    def __init__(self, rfd, wfd, on_event):
        self.r, self.w, self.on_event = rfd, wfd, on_event
        self.n, self.got, self.closed = 0, {}, False
        self.cv = threading.Condition()
        threading.Thread(target=self.pump, daemon=True).start()

    def pump(self):
        buf = b''
        while True:
            try:
                chunk = os.read(self.r, 1 << 20)
            except OSError:
                chunk = b''
            if not chunk:
                break
            buf += chunk
            *msgs, buf = buf.split(b'\0')
            for m in msgs:
                m = json.loads(m)
                if 'id' in m:
                    with self.cv:
                        self.got[m['id']] = m
                        self.cv.notify_all()
                else:
                    self.on_event(m)
        with self.cv:
            self.closed = True
            self.cv.notify_all()

    def send(self, method, params=None, session=None, timeout=30):
        with self.cv:
            self.n += 1
            i = self.n
        msg = {'id': i, 'method': method, 'params': params or {}}
        if session:
            msg['sessionId'] = session
        os.write(self.w, json.dumps(msg).encode() + b'\0')
        end = time.monotonic() + timeout
        with self.cv:
            while i not in self.got:
                if self.closed:
                    raise RuntimeError(f'Chrome 断开了（{method}）')
                left = end - time.monotonic()
                if left <= 0:
                    raise TimeoutError(f'{method} 等了 {timeout:.0f} 秒没回')
                self.cv.wait(min(left, 0.5))
            m = self.got.pop(i)
        if 'error' in m:
            raise RuntimeError(f'{method}：{m["error"].get("message")}')
        return m.get('result', {})


def strays(tmp):
    r = subprocess.run(['pgrep', '-f', tmp], capture_output=True, text=True)
    return [int(p) for p in r.stdout.split()]


def link(kind, line, site, st=''):
    if kind == 'flower':
        q = 'k=' + urllib.parse.quote(line, safe='') + '&b=1' + ('&st=' + urllib.parse.quote(st, safe='') if st else '')
    else:
        q = 'r=' + urllib.parse.quote(line, safe='')
    return f'{site.rstrip("/") + "/" if site else ""}{PAGES[kind]}?{q}'


def main():
    ap = argparse.ArgumentParser(description='宝石花工坊：一行配方 → 一张图 + 一条链接')
    ap.add_argument('kind', choices=PAGES)
    ap.add_argument('recipe', help='stone：一行配方；flower：花名（樱花、勿忘我……）')
    ap.add_argument('--st', default='', help='flower 用：瓣换成哪种石头')
    ap.add_argument('--root', default=os.path.join(HERE, '..', 'web'))
    ap.add_argument('--out')
    ap.add_argument('--site', default='')
    ap.add_argument('--size', default='1000x560')
    ap.add_argument('--wait', type=int, default=120)
    ap.add_argument('--soft', action='store_true')
    a = ap.parse_args()
    root = os.path.realpath(a.root)
    if not os.path.isfile(os.path.join(root, PAGES[a.kind])):
        print(f'{root} 里没有 {PAGES[a.kind]}，不像宝石花工坊的站点根', file=sys.stderr)
        return 1
    w, h = (int(x) for x in a.size.lower().split('x'))
    out = os.path.abspath(a.out or f'gem-{time.strftime("%Y%m%d-%H%M%S")}.png')
    soft = a.soft or sys.platform.startswith('linux')
    chrome = find_chrome()
    for s in (signal.SIGINT, signal.SIGTERM, signal.SIGHUP, signal.SIGALRM):
        signal.signal(s, on_signal)
    signal.alarm(a.wait + 30)

    tmp = os.path.realpath(tempfile.mkdtemp(prefix='gem-tool-'))
    proc = pipe = srv = None
    code = 1
    try:
        # 先起 Chrome（这时还没别的线程），fd 3/4 用 sh 的重定向接好，再 exec 成 Chrome 本身
        r1, w1 = os.pipe()   # 我写 w1，Chrome 从 r1（fd 3）读
        r2, w2 = os.pipe()   # Chrome 往 w2（fd 4）写，我读 r2
        ca, cd = fcntl.fcntl(r1, fcntl.F_DUPFD, 5), fcntl.fcntl(w2, fcntl.F_DUPFD, 5)
        os.close(r1), os.close(w2)
        args = ['--headless=new', f'--user-data-dir={tmp}', '--use-mock-keychain', '--password-store=basic',
                '--no-first-run', '--no-default-browser-check', '--disable-extensions',
                '--remote-debugging-pipe', '--hide-scrollbars', '--force-device-scale-factor=1', f'--window-size={w},{h}',
                '--disable-component-update', '--disable-background-networking', '--disable-sync',
                '--disable-background-timer-throttling', '--disable-renderer-backgrounding',
                '--disable-backgrounding-occluded-windows']
        if soft:   # 没有 GPU：WebGL 走 ANGLE 上的 SwiftShader；新版 Chrome 不写 unsafe 那个就不给软件 WebGL
            args += ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
        if sys.platform.startswith('linux'):
            args += ['--no-sandbox', '--disable-dev-shm-usage']   # 虚机、容器里常没有用户命名空间；/dev/shm 也常很小
        args.append('about:blank')
        log = open(os.path.join(tmp, 'stderr.log'), 'wb')
        proc = subprocess.Popen(['/bin/sh', '-c', f'exec "$0" "$@" 3<&{ca} 4>&{cd} {ca}<&- {cd}>&-', chrome, *args],
                                pass_fds=(ca, cd), stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=log,
                                start_new_session=True)
        os.close(ca), os.close(cd), log.close()

        srv = Server(('127.0.0.1', 0), functools.partial(Handler, directory=root))
        threading.Thread(target=srv.serve_forever, daemon=True).start()

        errs, loaded = [], threading.Event()

        def on_event(m):
            meth, p = m.get('method'), m.get('params', {})
            if meth == 'Runtime.consoleAPICalled' and p['type'] in ('error', 'assert'):
                errs.append('console.' + p['type'] + ': ' + ' '.join(str(x.get('value', x.get('description', ''))) for x in p.get('args', []))[:1200])
            elif meth == 'Runtime.exceptionThrown':
                d = p['exceptionDetails']
                errs.append('pageerror: ' + (d.get('exception', {}).get('description') or d.get('text', ''))[:300])
            elif meth == 'Log.entryAdded' and p['entry']['level'] == 'error' and not p['entry'].get('url', '').endswith('/favicon.ico'):
                errs.append(f'{p["entry"]["source"]}: {p["entry"]["text"][:300]}')
            elif meth == 'Page.loadEventFired':
                loaded.set()

        pipe = Pipe(r2, w1, on_event)
        tabs = [t for t in pipe.send('Target.getTargets')['targetInfos'] if t['type'] == 'page']
        tid = tabs[0]['targetId'] if tabs else pipe.send('Target.createTarget', {'url': 'about:blank'})['targetId']
        sid = pipe.send('Target.attachToTarget', {'targetId': tid, 'flatten': True})['sessionId']
        for dom in ('Page', 'Runtime', 'Log'):
            pipe.send(f'{dom}.enable', session=sid)
        pipe.send('Emulation.setDeviceMetricsOverride', {'width': w, 'height': h, 'deviceScaleFactor': 1, 'mobile': False}, sid)

        def js(expr, timeout=30):
            return pipe.send('Runtime.evaluate', {'expression': expr, 'returnByValue': True}, sid, timeout).get('result', {}).get('value')

        t0 = time.monotonic()
        page = link(a.kind, a.recipe, '', a.st) + '&shot'
        pipe.send('Page.navigate', {'url': f'http://127.0.0.1:{srv.server_address[1]}/{page}'}, sid)
        end = t0 + a.wait
        loaded.wait(max(0, end - time.monotonic()))
        ready = False
        while not (errs or Handler.bad) and time.monotonic() < end:
            if js("document.getElementById('err')?.textContent.trim()"):
                break
            if 'ready' in (js('document.title', max(1, end - time.monotonic())) or ''):
                ready = True
                break
            time.sleep(0.25)
        secs = time.monotonic() - t0

        back = json.loads(js(READBACK[a.kind]) or '{}') if ready else {}
        box = js("document.getElementById('err')?.textContent.trim() || ''")
        if box:
            errs.append('#err: ' + box)
        if not (errs or Handler.bad):
            data = pipe.send('Page.captureScreenshot', {'format': 'png'}, sid, 60)['data']
            check = pipe.send('Runtime.evaluate', {
                'expression': f'({CHECK_IMAGE})({json.dumps(data)})', 'awaitPromise': True, 'returnByValue': True,
            }, sid)
            problem = check['result'].get('value', '截图校验失败')
            if problem:
                errs.append(problem)
        if errs or Handler.bad:
            for e in errs + Handler.bad:
                print('报错：' + e, file=sys.stderr)
            return 1
        png = base64.b64decode(data)
        os.makedirs(os.path.dirname(out), exist_ok=True)
        with open(out, 'wb') as f:
            f.write(png)
        line = back.get('line') or a.recipe
        print(f'{"花" if a.kind == "flower" else "配方"}：{line}')
        if a.kind == 'flower' and ready and not line.startswith(a.recipe) and back.get('key') != a.recipe:
            back['note'] = f'认不出「{a.recipe}」这种花，拍的是 {line.split("，")[0]}'
        if back.get('note'):
            print(back['note'])
        print(f'图：{out}')
        print(f'链接：{link(a.kind, line if a.kind == "stone" else a.recipe, a.site, a.st)}')
        print(f'{"停稳" if ready else "没等到停稳"}，{secs:.1f} 秒')
        code = 0 if ready else 2
    except Exception as e:
        print('出错：', e, file=sys.stderr)
        try:   # Chrome 自己说了什么（没有显示器时的噪声不算）
            tail = [l for l in open(os.path.join(tmp, 'stderr.log'), errors='replace').read().splitlines()
                    if 'CVDisplayLink' not in l and 'allocator multiple times' not in l]
            if tail:
                print('Chrome stderr：\n  ' + '\n  '.join(tail[-8:]), file=sys.stderr)
        except OSError:
            pass
        code = 1
    finally:
        # 收尾：关浏览器 → 结束进程组 → 按临时目录扫残留 → 删目录 → 停服务。收尾本身最多 20 秒，再不完就硬退
        for s in (signal.SIGINT, signal.SIGTERM, signal.SIGHUP):
            signal.signal(s, signal.SIG_IGN)
        signal.signal(signal.SIGALRM, lambda *_: os._exit(1))
        signal.alarm(20)
        if pipe and not pipe.closed:
            try:
                pipe.send('Browser.close', timeout=3)
            except Exception:
                pass
        if proc:
            try:
                proc.wait(5)
            except subprocess.TimeoutExpired:
                pass
            for sig in (signal.SIGTERM, signal.SIGKILL):
                try:
                    os.killpg(proc.pid, sig)
                except (ProcessLookupError, PermissionError):
                    break
                try:
                    proc.wait(3)
                    break
                except subprocess.TimeoutExpired:
                    pass
            for _ in range(50):
                left = strays(tmp)
                if not left:
                    break
                for p in left:
                    try:
                        os.kill(p, signal.SIGKILL)
                    except ProcessLookupError:
                        pass
                time.sleep(0.1)
        shutil.rmtree(tmp, ignore_errors=True)
        if srv:
            srv.shutdown()
            srv.server_close()
        signal.alarm(0)
    return code


if __name__ == '__main__':
    sys.exit(main())
