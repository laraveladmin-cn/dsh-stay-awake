# 项目规则 · AGENTS.md

> 给每一次新会话的硬性约定。发布流程的权威版本在 [`docs/RELEASING.md`](docs/RELEASING.md)，这里只列必须记住的规则与命令。

## 项目是什么

- `@laraveladmin/dsh-stay-awake`（中文名「守夜」）：DeepSeek Harness 插件，包含宿主端（`index.js`、`lib/`）、
  客户端（`client/src/` 源码 → 构建出 `client.js`）、19 语言（`i18n/` → `.json`）、插件市场索引（`market/`）、文档（`docs/`）、测试（`test/`）。
- License MIT。双远端：`origin` = Gitee（主仓库），`github` = GitHub 镜像（社区目录抓 GitHub）。

## 必须遵守

1. **测试全绿才能提交**：`npm test`（`node --test test/*.test.js`）。当前基线 ≥ 228 项，失败先修再继续。
2. **版本按 semver**：修 bug → patch，新功能 → minor，破坏性 → major；同时写 `CHANGELOG.md` 新节。
3. **i18n 走生成器**：只改 `i18n/*.json`，然后 `node scripts/build-i18n.mjs`（检查用 `--check`）；
   不要手改 `client/src/01-i18n.js`、`client.js` 里的 `DICT`、`locale/*.json`。所有语言键集合必须一致。
   `client.js` 是 `client/src/*.js` 的 esbuild 构建产物：改客户端后跑 `npm run build:client`，不要手改。
4. **市场索引必须重建**：`node scripts/build-index.mjs`（`package.json` → `market/index.json`）；
   jsDelivr 有缓存，发版后跑一次 `node scripts/build-index.mjs --purge-only`。
5. **双远端同步**：`git push origin main` 与 `git push github main`，tag 也是两边都推。
   GitHub 有每周一次「下载走势图」自动提交，若 push 被拒先 `git fetch github main && git merge github/main`。
6. **README 规则**：根目录只保留 `README.md`（简体中文，npm 显示这份）；其它 18 种语言在
   `docs/readme/<locale>.md`；图片用 `docs/images/panel.<locale>.svg` 等；`docs/readme/` 不进 npm 包。
7. **不要声称官方推荐**：可以写「收录于 awesome-dsh-plugin 社区目录」，不得写「官方推荐/审核通过」。
8. **凭据不落仓库**：npm/GitHub/X 的 token 只放 `~/.dsh/` 或环境变量；`npm login` 的授权链接只发给用户点击。
9. **单文件不超过 800 行**：`index.js` / `client/src/` / `lib/` / `scripts/` / `test/` 的手写 `.js`、`.mjs` 都受
   `test/structure.test.js` 守护；拆功能时优先复用已有模块（`lib/runtime/`、`lib/cost/projection/`、`client/src/`），
   不要复制实现。

## 发布（一次完整流程）

```bash
# 1) 版本 + 变更日志 + 生成物
#    改 package.json version、CHANGELOG.md
node scripts/build-i18n.mjs          # 若改过 i18n
node scripts/build-client.mjs        # 若改过 client/src
node scripts/build-index.mjs         # 市场索引版本
npm test                             # 全量（228 项）
npm pack --dry-run                   # 确认包内文件（约 148，无文档/音频/图片例外）

# 2) 提交 + 双远端 + tag
git add -A && git commit -m "chore: release vX.Y.Z"
git push origin main && git push github main
git tag -a vX.Y.Z -m "vX.Y.Z"
git push origin vX.Y.Z && git push github vX.Y.Z

# 3) npm 发布：优先 CI 全自动（推 tag 即触发 release.yml 的 Trusted Publishing），
#    无需 token/OTP；本地手动发布才走下面的 PTY 脚本（2FA 需要 PTY，token 过期会 401/404）
python3 scripts/npm-login.py         # 仅当 npm whoami 失败：打印授权链接给用户点击
python3 scripts/publish-npm.py       # 打印 AUTH_URL（如需要），等用户批准后完成

# 4) 校验 + 刷新缓存
npm view @laraveladmin/dsh-stay-awake version dist.shasum
#   与本地 npm pack --dry-run 的 shasum 对比；registry 传播可能延迟数分钟
node scripts/build-index.mjs --purge-only
```

- 发布成功后提示用户：**⌘Q 重启 DSH**（宿主端改动必须重启；纯客户端改动刷新页面即可）。
- 若 `npm publish` 返回 401/404：先 `python3 scripts/npm-login.py`；不要重复发布同一版本（版本号不可覆盖，
  需要重新发版就升 patch）。
- 发布前必须确认：`market/index.json` 的 version 与 `package.json` 一致（有测试兜底）。

## 目录速查

| 路径 | 作用 |
| --- | --- |
| `index.js` / `lib/runtime/` / `lib/` | 宿主端：事件接线、状态、提示音、计费、HTTP 路由 |
| `client/src/` → `client.js` | Web 客户端源码与构建产物：指示器、弹层、费用 UI、19 语言字典 |
| `i18n/<locale>.json` | 翻译源；`scripts/build-i18n.mjs` 生成 `locale/*.json` 与 `client/src/01-i18n.js` |
| `market/index.json` | Discover 索引；由 `scripts/build-index.mjs` 生成 |
| `docs/RELEASING.md` | 发布清单权威版（含排错） |
| `docs/VERIFICATION.md` | 每次发版的验证记录与未验证项 |
| `test/` | 单元/接线/文档一致性测试 |
| `scripts/` | `build-i18n.mjs`、`build-client.mjs`、`build-index.mjs`、`npm-login.py`、`publish-npm.py`、`build-downloads-chart.mjs` |
