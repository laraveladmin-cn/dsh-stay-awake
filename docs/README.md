# 文档索引 · dsh-stay-awake

> 本目录是插件仓库的文档根目录。**用户文档、维护文档、需求规划**分开存放；
> 需求正文按编号放在 [`需求/`](需求/)，本页只做导航，避免把规划内容混进用户文档。

## 用户文档

| 文档 | 说明 |
|---|---|
| [根 README](../README.md) | 简体中文主文档：功能、安装、配置、FAQ |
| [docs/readme/](readme/) | 19 种语言的 README（顶部语言切换） |
| [DETAIL.zh.md](DETAIL.zh.md) 等 | 插件市场详情页，`DETAIL.<locale>.md` 共 19 份 |
| [preview.webp](preview.webp) | 插件详情页预览图 |
| [images/](images/) | 详情页 / README 使用的界面示意图（`panel.*.svg`、`indicator.*.svg` 等） |

## 语言文档矩阵

> 语言相关文件目前按**类型**分组：`docs/readme/`（译文 README）、`docs/DETAIL.<locale>.md`（市场详情页）、`docs/images/panel|indicator.<locale>.svg`（界面图）、`docs/images/cost.<locale>.svg`（费用统计示意图，未逐语言翻译时用 `cost.en.svg`）、`docs/images/detail.<locale>.svg`（插件详情页预览图，未逐语言翻译时用 `detail.en.svg`）。
> 下表按语言汇总入口。**不直接按语言搬目录**：这些路径已经写进插件市场 `meta.detail`、19 语言 README 的切换链接、图片 CDN 路径与测试断言，物理迁移属于独立重构（需同步 i18n / build-i18n / market / 测试 / 外链）。
> 如果要物理按语言分目录，建议每个 locale 一个目录并保留旧路径兼容，作为独立重构评估（需求 01 已随 0.11.0 完成，不再阻塞此项）。

| 语言 | README | 详情页 | 设置面板图 | 状态栏图 | 费用统计图 |
|---|---|---|---|---|---|
| 简体中文 `zh` | [README](../README.md) | [DETAIL](DETAIL.zh.md) | [panel](images/panel.zh.svg) | [indicator](images/indicator.zh.svg) | [cost](images/cost.zh.svg) |
| 繁體中文 `zh-Hant` | [README](readme/zh-Hant.md) | [DETAIL](DETAIL.zh-Hant.md) | [panel](images/panel.zh-Hant.svg) | [indicator](images/indicator.zh-Hant.svg) | [cost](images/cost.zh-Hant.svg) |
| English `en` | [README](readme/en.md) | [DETAIL](DETAIL.en.md) | [panel](images/panel.en.svg) | [indicator](images/indicator.en.svg) | [cost](images/cost.en.svg) |
| العربية `ar` | [README](readme/ar.md) | [DETAIL](DETAIL.ar.md) | [panel](images/panel.ar.svg) | [indicator](images/indicator.ar.svg) | [cost (en)](images/cost.en.svg) |
| Deutsch `de` | [README](readme/de.md) | [DETAIL](DETAIL.de.md) | [panel](images/panel.de.svg) | [indicator](images/indicator.de.svg) | [cost (en)](images/cost.en.svg) |
| Español `es` | [README](readme/es.md) | [DETAIL](DETAIL.es.md) | [panel](images/panel.es.svg) | [indicator](images/indicator.es.svg) | [cost (en)](images/cost.en.svg) |
| Français `fr` | [README](readme/fr.md) | [DETAIL](DETAIL.fr.md) | [panel](images/panel.fr.svg) | [indicator](images/indicator.fr.svg) | [cost (en)](images/cost.en.svg) |
| हिन्दी `hi` | [README](readme/hi.md) | [DETAIL](DETAIL.hi.md) | [panel](images/panel.hi.svg) | [indicator](images/indicator.hi.svg) | [cost (en)](images/cost.en.svg) |
| Bahasa Indonesia `id` | [README](readme/id.md) | [DETAIL](DETAIL.id.md) | [panel](images/panel.id.svg) | [indicator](images/indicator.id.svg) | [cost (en)](images/cost.en.svg) |
| Italiano `it` | [README](readme/it.md) | [DETAIL](DETAIL.it.md) | [panel](images/panel.it.svg) | [indicator](images/indicator.it.svg) | [cost (en)](images/cost.en.svg) |
| 日本語 `ja` | [README](readme/ja.md) | [DETAIL](DETAIL.ja.md) | [panel](images/panel.ja.svg) | [indicator](images/indicator.ja.svg) | [cost (en)](images/cost.en.svg) |
| 한국어 `ko` | [README](readme/ko.md) | [DETAIL](DETAIL.ko.md) | [panel](images/panel.ko.svg) | [indicator](images/indicator.ko.svg) | [cost (en)](images/cost.en.svg) |
| Nederlands `nl` | [README](readme/nl.md) | [DETAIL](DETAIL.nl.md) | [panel](images/panel.nl.svg) | [indicator](images/indicator.nl.svg) | [cost (en)](images/cost.en.svg) |
| Polski `pl` | [README](readme/pl.md) | [DETAIL](DETAIL.pl.md) | [panel](images/panel.pl.svg) | [indicator](images/indicator.pl.svg) | [cost (en)](images/cost.en.svg) |
| Português `pt` | [README](readme/pt.md) | [DETAIL](DETAIL.pt.md) | [panel](images/panel.pt.svg) | [indicator](images/indicator.pt.svg) | [cost (en)](images/cost.en.svg) |
| Русский `ru` | [README](readme/ru.md) | [DETAIL](DETAIL.ru.md) | [panel](images/panel.ru.svg) | [indicator](images/indicator.ru.svg) | [cost (en)](images/cost.en.svg) |
| ไทย `th` | [README](readme/th.md) | [DETAIL](DETAIL.th.md) | [panel](images/panel.th.svg) | [indicator](images/indicator.th.svg) | [cost (en)](images/cost.en.svg) |
| Türkçe `tr` | [README](readme/tr.md) | [DETAIL](DETAIL.tr.md) | [panel](images/panel.tr.svg) | [indicator](images/indicator.tr.svg) | [cost (en)](images/cost.en.svg) |
| Tiếng Việt `vi` | [README](readme/vi.md) | [DETAIL](DETAIL.vi.md) | [panel](images/panel.vi.svg) | [indicator](images/indicator.vi.svg) | [cost (en)](images/cost.en.svg) |

## 需求与验证

| 文档 | 说明 |
|---|---|
| [REQUIREMENTS.md](REQUIREMENTS.md) | **现行能力**的需求规格与验收标准（已实现部分） |
| [VERIFICATION.md](VERIFICATION.md) | 真机验证记录、已知缺口；只记录实际观察到的证据 |
| [需求/README.md](需求/README.md) | **待完成 / 规划中需求索引**；正文按编号存放在同目录 |

## 发布与推广

| 文档 | 说明 |
|---|---|
| [RELEASING.md](RELEASING.md) | 发版清单：索引、测试、双远端、npm、CDN |
| [PROMOTION.md](PROMOTION.md) | 曝光渠道、投稿文案与待办 |

## 需求

```text
docs/需求/
├── README.md                    # 需求索引：编号、状态、摘要、维护约定
├── 01-费用统计与计费规则.md      # 当前规划中的需求（费用统计 / 计费规则）
└── images/                      # 需求示意图（示意，非真实截图）
```

- 当前待办：**[01 费用统计与计费规则](需求/01-费用统计与计费规则.md)**（规划中，决策已定，待排期；Q4 子代理聚合 + 分列；核心 20–22 天 / 含覆盖 21–23 天）。
- 新需求流程：新建 `NN-名称.md` → 在 [`需求/README.md`](需求/README.md) 加一行 → 有图放 `需求/images/`。
- 已完成需求保留文档与索引摘要，状态改为“已完成（YYYY-MM-DD）”，条目名加删除线作对照。

## 约定

- **需求目录只放简体中文**；正文不翻译。若以后需要译文索引，另建目录，编号 / 状态 / 链接以中文索引为准。
- 需求文档只描述“要做成什么样”和验收口径；实现方案可以写，但以确认后的范围为准。
- `REQUIREMENTS.md`、`VERIFICATION.md` 等现有路径**保持不变**：根 README、19 种语言 README、CHANGELOG 和发布说明都引用了它们。
- 新增 / 移动文档后，同步更新本页与 [`需求/README.md`](需求/README.md) 的链接。
- `需求/` 与 `docs/README.md` 是仓库内部文档，已在 `package.json` 的 `files` 中排除（不随 npm 包发布），避免规划与示意图进入分发包。
