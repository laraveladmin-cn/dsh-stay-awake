# 发布清单 · Release checklist

每次发版按顺序做完；新会话的硬性规则见仓库根目录 [`AGENTS.md`](../AGENTS.md)。
**更新能力由 DSH 插件管理器提供，这里保证的是「新版本真的能被用户拿到」。**

## 0. 前置

- [ ] 改动已合并，`git status` 干净
- [ ] `CHANGELOG.md` 写了新版本一节（用户能看到改了什么）
- [ ] `package.json` 的 `version` 按 semver 更新（修 bug → patch，新功能 → minor，破坏性 → major）
- [ ] 改了 `i18n/*.json` 的，已跑 `node scripts/build-i18n.mjs`；改了客户端 `client/src/` 的，已跑 `npm run build:client`；改了详情页/README 文案的，已跑 `node scripts/build-details.mjs`
- [ ] 宿主端有改动（`index.js`、`lib/`）→ 发布后必须提示用户 **⌘Q 重启 DSH**

## 1. 重建生成物并自检

```bash
node scripts/build-i18n.mjs --check     # 19 种语言键集合一致、生成物同步（改过 i18n 时）
node scripts/build-client.mjs --check   # client/src → client.js 生成物同步（改过客户端时）
node scripts/build-details.mjs --check  # 19 份 DETAIL 文档与 i18n 源同步
node scripts/build-index.mjs            # package.json → market/index.json（版本号必须同步）
npm test                                # 全量测试（当前基线 228 项，必须全绿）
npm pack --dry-run                      # 确认包内容：约 148 文件
```

`npm pack --dry-run` 应满足：
- `market/index.json` 里的 `version` 与新版本一致（`test/market-index.test.js` 也会查）；
- 不含 `docs/readme/`、`docs/要求/`、`assets/donate/`、`assets/sounds/`；
- 含 `docs/preview.webp`、`docs/images/*`、`locale/*.json`、`i18n/*.json`、`cordis.patch.yml`、`icon.svg`。

## 2. 提交并推送两个远端

```bash
git add -A && git commit -m "chore: release vX.Y.Z"
git push origin main      # Gitee（主仓库）
git push github main      # GitHub 镜像（社区目录抓的是这个）
git tag -a vX.Y.Z -m "vX.Y.Z"
git push origin vX.Y.Z && git push github vX.Y.Z
```

> GitHub Actions 每周会自动提交一次「下载走势图」（`chore: update npm downloads chart`）。
> 如果 `git push github main` 被拒（non-fast-forward），先：
> `git fetch github main && git merge github/main`，再推两个远端（Gitee 也要同步）。

## 3. 发布到 npm

### 3.1 全自动（推荐，一次性配置）

推 `v*` tag 会触发 [`.github/workflows/release.yml`](../.github/workflows/release.yml)：

1. `release` job：按 CHANGELOG 对应小节创建/刷新 GitHub Release；
2. `publish` job：用 **npm Trusted Publishing（OIDC）** 自动 `npm publish`，无需 token、无需网页授权、无需 OTP。

一次性配置：npmjs.com → 包 `@laraveladmin/dsh-stay-awake` → **Settings → Trusted Publisher → GitHub Actions**，填写：

| 字段 | 值 |
| --- | --- |
| Organization or user | `laraveladmin-cn` |
| Repository | `dsh-stay-awake` |
| Workflow filename | `release.yml` |
| Environment name | 留空 |

Allowed actions 勾选 `Allow npm publish`，`Set up connection` 并完成 2FA 确认。配置好后每次发版只需推 tag。

仓库 secret `NPM_TOKEN`（Automation / 带 2FA bypass 的 granular token）存在时会改用 token 发布，作为兜底。

### 3.2 手动（兜底，2FA 必须用 PTY）



先检查登录状态：

```bash
npm whoami --registry https://registry.npmjs.org    # 401 → token 过期
```

### 3.1 token 过期时先重新登录

```bash
python3 scripts/npm-login.py
# 输出 URL https://www.npmjs.com/login?next=/login/cli/<uuid>
# 把链接发给用户点击完成登录；成功后 token 写入 ~/.npmrc
```

### 3.2 发布

```bash
python3 scripts/publish-npm.py
# 需要网页授权时会输出 AUTH_URL（并写入 /tmp/npm-auth-url.txt）
# 把链接发给用户点击批准，脚本等待并完成发布；退出码 0 = 成功
```

**不要**直接跑 `npm publish`：本机开了 2FA，非 PTY 会 EOTP/401；也不要用临时 token 方案。

失败排查（看 `/tmp/npm-publish-pty.log` 末尾）：
- `EOTP` / `401 Unauthorized` → token 过期，走 3.1 重新登录；
- `404 Not Found ... @scope/pkg@X.Y.Z` → 通常是未登录/无权限，同样走 3.1；
- `EPUBLISHCONFLICT` / `cannot publish over the previously published version` → 版本号已存在，**不能覆盖**，
  升 patch 重新走完整流程；
- 授权链接约 10 分钟有效，过期就重新运行脚本。

## 4. 校验发布产物

```bash
npm view @laraveladmin/dsh-stay-awake version dist-tags.latest dist.shasum

rm -rf /tmp/verify && mkdir -p /tmp/verify
npm pack @laraveladmin/dsh-stay-awake@X.Y.Z --pack-destination /tmp/verify
shasum /tmp/verify/*.tgz
#   ↑ 必须与 npm view 的 dist.shasum 一致

tar -tzf /tmp/verify/*.tgz | grep -c 'locale/'     # 期望 19
tar -tzf /tmp/verify/*.tgz | grep -c 'assets/donate'   # 期望 0
```

registry 传播有几分钟延迟（`npm view` 仍显示旧版本、或 tarball 暂时 404 都属正常），以
`https://registry.npmjs.org/@laraveladmin%2Fdsh-stay-awake` 的 `dist-tags.latest` 为准。

## 5. 刷新 Discover 索引缓存

首选索引地址是 GitHub raw（**推送即生效**）：

```
https://raw.githubusercontent.com/laraveladmin-cn/dsh-stay-awake/main/market/index.json
```

jsDelivr 是备用地址，对无版本 URL 有缓存，发版后必须主动刷新：

```bash
node scripts/build-index.mjs --purge-only
# 等价于：curl -sL 'https://purge.jsdelivr.net/npm/@laraveladmin/dsh-stay-awake/market/index.json'
```

## 6. 本机验证与告知用户

- **⌘Q 重启 DSH**（宿主端改动），再刷新页面；弹层底部版本号应变成新版本；
- 从 npm 安装的用户路径：**插件（Plugins）** 页应出现 **Update available**；
- 给用户的交付信息建议包含：版本号、shasum、主要变更、是否需要重启、已知未验证项。

## 备忘

- 插件自身**不联网检查更新**（README 有承诺），发现更新是 DSH 插件页的职责。
- 更新只替换包，`cordis.patch.yml` 配置和 `~/.dsh/plugin-data/dsh-stay-awake/state.json` 都会保留。
- DSH 更新后把依赖保存为**精确版本**，所以不会自动跟随 `latest`，下次发版仍需用户手动更新一次。
- 发布相关脚本：`scripts/npm-login.py`、`scripts/publish-npm.py`、`scripts/build-index.mjs`、
  `scripts/build-i18n.mjs`、`scripts/build-details.mjs`、`scripts/build-downloads-chart.mjs`。
