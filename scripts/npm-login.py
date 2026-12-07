#!/usr/bin/env python3
"""npm 网页登录（PTY 版本），用于发布前 token 过期（401/404）时重新登录。

用法:
    python3 scripts/npm-login.py

行为:
1. 在 pty 里执行 `npm login --auth-type=web --registry https://registry.npmjs.org`；
2. 把网页授权链接写到 /tmp/npm-login-url.txt 并打印 URL；
3. 用户点击链接完成登录后脚本退出（exite 0 表示登录成功）。

登录成功后 token 写入 ~/.npmrc；之后运行 scripts/publish-npm.py 发布。
"""
import os, pty, re, select, subprocess, time
from pathlib import Path

CWD = str(Path(__file__).resolve().parent.parent)
LOG = open('/tmp/npm-login-only.log', 'wb', buffering=0)
master, slave = pty.openpty()
proc = subprocess.Popen(['npm', 'login', '--auth-type=web', '--registry', 'https://registry.npmjs.org'],
                        stdin=slave, stdout=slave, stderr=slave, cwd=CWD, env=dict(os.environ), close_fds=True)
os.close(slave)
buf = b''
url = None
pressed = False
deadline = time.time() + 600
while time.time() < deadline:
    r, _, _ = select.select([master], [], [], 1)
    if r:
        try:
            chunk = os.read(master, 65536)
        except OSError:
            break
        if not chunk:
            break
        LOG.write(chunk)
        buf += chunk
        match = re.search(rb'https://www\.npmjs\.com/[^\s\r\n]+', buf)
        if match and url is None:
            url = match.group(0).decode()
            open('/tmp/npm-login-url.txt', 'w').write(url)
            print('URL ' + url, flush=True)
        if b'Press ENTER' in buf and not pressed:
            pressed = True
            time.sleep(0.3)
            try:
                os.write(master, b'\n')
            except OSError:
                pass
    if proc.poll() is not None:
        break
while proc.poll() is None and time.time() < deadline:
    r, _, _ = select.select([master], [], [], 1)
    if r:
        try:
            chunk = os.read(master, 65536)
        except OSError:
            break
        if not chunk:
            break
        LOG.write(chunk)
if proc.poll() is None:
    proc.terminate()
    try:
        proc.wait(timeout=5)
    except Exception:
        proc.kill()
print('EXIT ' + str(proc.returncode), flush=True)
