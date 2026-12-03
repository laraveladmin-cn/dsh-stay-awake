# 发布清单 · Release checklist

每次发版按顺序做完。更新能力由 DSH 插件管理器提供，这里保证的是「新版本真的能被用户拿到」。

## 0. 前置

- [ ] 改动已合并，`git status` 干净
- [ ] `CHANGELOG.md` 写了新版本一节（用户能看到改了什么）
- [ ] `package.json` 的 `version` 已按 semver 更新（修 bug → patch，新功能 → minor）

## 1. 重建索引并自检

```bash
node scripts/build-index.mjs        # 由 package.json 生成 market/index.json
node --test test/*.test.js          # 79 项；含索引与 manifest 的一致性检查
npm pack --dry-run                  # 确认 market/index.json、assets/icon-180.png 都在包里
```

## 2. 提交并推送两个远端

```bash
git add -A && git commit -m "chore: release vX.Y.Z"
git push origin main      # Gitee（主仓库）
git push github main      # GitHub 镜像（社区目录抓的是这个）
git tag -a vX.Y.Z -m "vX.Y.Z" && git push origin vX.Y.Z && git push github vX.Y.Z
```

## 3. 发布到 npm

```bash
npm publish --registry https://registry.npmjs.org --access public
```

> 账号开了 2FA：需要「带 Bypass 2FA 的 granular access token」或 `--otp=<code>`。
> 本机做法是用临时 npmrc 注入 token，发布后删除，不落盘到 `~/.npmrc`。

## 4. 校验发布产物

```bash
npm view @laraveladmin/dsh-stay-awake version dist-tags.latest dist.shasum

# 拉回发布的包与本地构建包比对
npm pack @laraveladmin/dsh-stay-awake@X.Y.Z --pack-destination /tmp/verify
shasum /tmp/verify/*.tgz dist/laraveladmin-dsh-stay-awake-X.Y.Z.tgz
```

两个 `dist.shasum` 必须一致。新包名首次发布有几分钟传播延迟属正常，以 `registry.npmjs.org/<name>` 为准。

## 5. 刷新 Discover 索引缓存

首选索引地址是 GitHub raw（**推送即生效**）：

```
https://raw.githubusercontent.com/laraveladmin-cn/dsh-stay-awake/main/market/index.json
```

jsDelivr 是备用地址，它对无版本 URL 有缓存，发版后必须主动刷新，否则用户会在 Discover 里看到旧版本：

```bash
node scripts/build-index.mjs --purge-only
# 等价于：curl -sL 'https://purge.jsdelivr.net/npm/@laraveladmin/dsh-stay-awake/market/index.json'
```

## 6. 本机验证（可选但推荐）

- 禁用再启用插件，让宿主加载新代码；刷新页面看弹层底部版本号
- 从 npm 安装的用户路径：**插件（Plugins）** 页应出现 **Update available**

## 备忘

- 插件自身**不联网检查更新**（README 有承诺），发现更新是 DSH 插件页的职责。
- 更新只替换包，`cordis.patch.yml` 配置和 `~/.dsh/plugin-data/dsh-stay-awake/state.json` 都会保留。
- DSH 更新后把依赖保存为**精确版本**，所以不会自动跟随 `latest`，下次发版仍需用户手动更新一次。
