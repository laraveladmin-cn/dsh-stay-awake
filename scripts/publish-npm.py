#!/usr/bin/env python3
"""发布 @laraveladmin/dsh-stay-awake 到 npm（PTY 版本）。

用法:
    python3 scripts/publish-npm.py

行为:
1. 在 pty 里执行 `npm publish --registry https://registry.npmjs.org --access public`；
2. 若 npm 要求网页授权(2FA)，脚本把授权链接写到 /tmp/npm-auth-url.txt 并打印 AUTH_URL，
   按提示自动回车打开浏览器；把链接发给用户点击批准，脚本继续等待并完成发布；
3. 退出码 0 表示发布成功；失败时看 /tmp/npm-publish-pty.log 末尾的 npm error。

注意:
- 不要用非 pty 的 `npm publish`（2FA 需要 TTY）；
- 发布前按 docs/RELEASING.md 完成版本/索引/测试/提交/推送/打标；
- 授权链接约 10 分钟有效，过期重新运行本脚本。
- 若返回 401/404（token 过期），先跑 `npm login --auth-type=web --registry https://registry.npmjs.org`，
  或运行 scripts/npm-login.py 生成授权链接。
"""
import os, pty, re, select, subprocess, time

cwd = '/Users/zhangshiping/code/test/dsh-stay-awake'
master, slave = pty.openpty()
proc = subprocess.Popen(
    ['npm', 'publish', '--registry', 'https://registry.npmjs.org', '--access', 'public'],
    stdin=slave, stdout=slave, stderr=slave, cwd=cwd, env=dict(os.environ), close_fds=True,
)
os.close(slave)
log = open('/tmp/npm-publish-pty.log', 'wb', buffering=0)
buf = b''
url = None
pressed = False
deadline = time.time() + 900
while time.time() < deadline:
    r, _, _ = select.select([master], [], [], 1)
    if r:
        try:
            chunk = os.read(master, 65536)
        except OSError:
            break
        if not chunk:
            break
        log.write(chunk)
        buf += chunk
        m = re.search(rb'https://www\.npmjs\.com/auth/cli/[\w-]+', buf)
        if m and url is None:
            url = m.group(0).decode()
            open('/tmp/npm-auth-url.txt', 'w').write(url)
            print('AUTH_URL ' + url, flush=True)
        if b'Press ENTER' in buf and not pressed:
            pressed = True
            time.sleep(0.5)
            os.write(master, b'\n')
    if proc.poll() is not None:
        break
while True:
    r, _, _ = select.select([master], [], [], 1)
    if r:
        try:
            chunk = os.read(master, 65536)
        except OSError:
            break
        if not chunk:
            break
        log.write(chunk)
    elif proc.poll() is not None:
        break
    elif time.time() > deadline:
        break
if proc.poll() is None:
    proc.terminate()
    try:
        proc.wait(timeout=10)
    except Exception:
        proc.kill()
print('EXIT ' + str(proc.returncode), flush=True)
