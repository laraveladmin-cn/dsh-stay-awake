# Stay Awake · スリープ防止

**無人で実行中の作業がある間だけマシンをスリープさせず、作業が終わると自動で解放する DeepSeek Harness プラグインです。**

[简体中文](../README.md) · [繁體中文](zh-Hant.md) · [English](en.md) · [العربية](ar.md) · [Deutsch](de.md) · [Español](es.md) · [Français](fr.md) · [हिन्दी](hi.md) · [Bahasa Indonesia](id.md) · [Italiano](it.md) · **日本語** · [한국어](ko.md) · [Nederlands](nl.md) · [Polski](pl.md) · [Português](pt.md) · [Русский](ru.md) · [ไทย](th.md) · [Türkçe](tr.md) · [Tiếng Việt](vi.md)

*本翻訳は機械支援によるものです。中国語版 README が正式な基準です。*

`@laraveladmin/dsh-stay-awake` · macOS / Windows / Linux

<p>
  <img alt="version" src="https://img.shields.io/badge/version-0.16.0-blue">
  <img alt="platform" src="https://img.shields.io/badge/platform-macOS%20%7C%20Windows%20%7C%20Linux-4c6ef5">
  <img alt="ci" src="https://github.com/laraveladmin-cn/dsh-stay-awake/actions/workflows/ci.yml/badge.svg">
  <img alt="license" src="https://img.shields.io/badge/license-MIT-green">
  <a href="https://www.npmjs.com/package/@laraveladmin/dsh-stay-awake"><img alt="npm monthly downloads" src="https://img.shields.io/npm/dm/@laraveladmin/dsh-stay-awake"></a>
  <a href="https://www.npmjs.com/package/@laraveladmin/dsh-stay-awake"><img alt="npm total downloads" src="https://img.shields.io/npm/dt/@laraveladmin/dsh-stay-awake"></a>
</p>

---

## なぜこのプラグインが必要か

長い DSH タスクは、マシンがアイドル状態でスリープすると静かに失われます。プロセスは中断され、ストリームは途切れ、モデルリクエストはタイムアウトし、バックグラウンドビルドは途中で止まります。OS には「この作業がまだ生きている」ことが分かりませんが、**Stay Awake** には分かります。作業中はシステムアサーションを保持し、作業がなくなれば解放するので、オン・オフを覚えておく必要はありません。

## 作業として数えるもの

既存のプラグインの多くは「タスク」を「実行中のセッション」と同一視しています。しかし DSH には、**セッションは実行中でなくても作業が続いている**状態が少なくとも 3 つあります:

| ソース | シグナル | 個別に扱う必要がある理由 |
|---|---|---|
| 実行中のエージェントターン | `agent/status` + `ctx.agents.list()` | 主要な経路: ストリーミング出力とツール実行 |
| バックグラウンドジョブ | `ctx.jobs` と永続イベント `job/registered` / `job/settled` | `run_in_background` はエージェントがアイドルになっても実行を続ける |
| メンテナンス | セッションイベント `compaction/start` → `compaction/end` | 手動 `/compact` 中は `Agent.status` がアイドルと報告する |

判定は純粋関数です: `wanted = enabled && (agents + maintenance + jobs > 0)`。システム電源アサーションはプロセス全体でちょうど 1 つだけ保持します。

## サウンド

3 つの場面にそれぞれ 1 つの合図を鳴らします。再生されるのは DSH ホストを実行しているマシン上なので、ウィンドウを最小化していても届きます。

- **完了**: 1 つの作業区間（作業開始からすべて終了まで）につき 1 回。バックグラウンドジョブや複数セッションも含みます。既定は `Glass`。
- **手動で停止したとき**: 無音。あなたはキーボードの前にいますし、「完了」の音は嘘になります。
- **ゴール / 自律作業**: ステージの完了では無音。ゴール全体が解除されるときに 1 回だけ鳴り、途中の質問や承認は通常どおり鳴ります。
- **失敗**: そのターンが**実際にエラーになった**（`error`）ときだけ鳴ります。手動停止、承認の拒否、親エージェントによるサブエージェントの終了、`max-tokens`、`forked` は対象外です。1 つの作業区間に複数のターンが含まれる場合は**最後の通常セッションターン**で判定するため、再試行で成功した場合はもう失敗音は鳴りません。
- **あなたの番**: エージェントが質問した（`ask_user_question`）か、ツール呼び出しが承認待ちになったときに即座に鳴ります。既定は `Ping`。ターンが開いたままでも鳴る唯一の合図です。これがなければ、エージェントは黙って待ち続けます。検出は 1.5 秒ごとにホストの `sessionState.pendingInput` を読むことによるもので、ローカル完結・ネットワーク不要です。短い合図は聞き逃しやすいため、**回答があるまで 20 秒ごとに繰り返し**（最大 10 分）、質問に回答した時点で止まります。
- 20 秒未満の区間は無音です。自律的なゴール／スケジュール実行も無音です（質問と承認は鳴ります）。
- パネルの**サウンド**マスタースイッチは 3 種類すべてをまとめて制御し、3 つの小さなボタン（完了 / 失敗 / 通知）で個別に試聴できます。
- サウンドファイル、音量、最短時間、質問を鳴らすかどうかは `cordis.patch.yml` で設定します。

## ネットワーク復帰後の再試行

ノート PC の蓋を閉じると、実行中のターンは接続を失います。DSH は `TRANSPORT` / `TIMEOUT` に対してバックオフしながら 5 回再試行し、それでも失敗すると停止して、あなたが「再試行」を押すのを待ちます。この機能は**ネットワークが戻ると、そのボタンを代わりに押します**。

- **トリガー**: 入力を送信し、実際にモデルリクエストが発行された後、ネットワーク系の失敗（既定 `TRANSPORT` / `TIMEOUT`）でターンが終了した場合。ユーザーによる中断、承認待ち、レート制限、サーバーエラーでは発動しません。
- **発動タイミング**: 15 秒ごとに `api.deepseek.com:443` へ **TCP 接続プローブ**を行います。ハンドシェイクのみで、リクエストデータを送らず、セッション内容も読みません。最初のプローブ成功時に再試行します。ホストのスリープ中はタイマーも停止するため、復帰後は Wi-Fi が実際につながるまで待ち続けます。
- **再試行の方法**: 「再試行」ボタンとまったく同じです。**空の `retry` メッセージ**で失敗したステップを再実行します。会話にテキストを注入せず、完了済みのツール呼び出しも再生しません。
- **回数制限**: 1 回の失敗につき最大 **3** 回、**60 分間**有効です。自分でメッセージを送るか、その後ターンが成功するとカウントがリセットされます。サブエージェントのセッションは対象外です（失敗は親が管理します）。
- **オフはオフ**: パネルのトグルをオフにするとキューは即座にクリアされ、ホスト再起動後も再試行待ちは残りません。
- **依存関係**: DSH の `sessionController` サービスが必要です（Desktop と Web に同梱）。ない場合は静かに機能を縮退し、スリープ防止とサウンドはそのまま動作します。

## 費用の集計

モデルへの各リクエストの費用を会話の中に表示します。ホストが発行する usage イベントからローカルで計算し、プロンプトや応答の内容は読み取りません。

![Cost statistics schematic](../images/cost.en.svg)

- **ターンごとの金額**：各返信の下部アクションバー（「用量」の右）にそのターンの金額（例「¥0.0123」）を表示し、単独の行にはしません。サブエージェントの費用は既定で作成したターンに合算し、明細では「メイン / サブ / 合計」に分けて表示します。
- **セッション累計**：入力欄の下（`activity` / `usage` の次）に費用ピルを追加し、セッション累計（このセッションのサブエージェントツリーを含む）を表示します。ドックのポップオーバーは他のパネルと同じ体裁です。
- **金額そのものが入口**：200ms のホバーで内訳（入力ミス / ヒット / キャッシュ書込 / 出力、ピーク / オフピーク、リクエスト数）、クリックでリクエスト単位の明細と計算ルール（モデル、時刻、token 4 区分、単価、倍率、最終金額）を表示します。「クリックで展開」のようなボタン文言はありません。
- **課金ルール**：各リクエストはその時点の単価・為替のスナップショットで計算するため、後の値上げで過去が変わりません。段階料金、従量課金、倍率、CNY/USD、キャッシュ読み書きに対応。内部は 1e-6 元の整数で累積し、表示は小数 4 桁（`0.0001` 未満は `<0.0001`）。DeepSeek のピーク/オフピークは**中国の法定就業日（振替出勤を含む）**で判定し、ピークは 09:00–12:00 と 14:00–18:00（北京時間）、オフピークは半額。`workdayRule` で `official` / `weekday` に切り替え可能です。
- **価格・為替・カレンダーの自動更新**：毎日、DeepSeek 公式価格ページ（Markdown）、ECB 公式為替 XML、gov.cn の祝日通知から組み立てます。公式が使えないときはコミュニティ源（LiteLLM、holiday-cn）にフォールバックし、パネルに由来を表示。失敗時は前回のキャッシュを使い、内蔵の 2025–2027 が最後の砦なので**価格表を手で保守する必要はありません**。更新結果は `pricing-cache.json` に保存され、再起動後すぐ使えます。
- **サードパーティモデル**：各リクエストの `assistant/message.source` の provider/model で照合。一般的なモデルはコミュニティ源の list price を使い、ゲートウェイ加価やプライベート価格は `cost.pricing.models` / `cost.pricing.file` で上書きできます。セッション途中のモデル切替でも過去ターンは当時のルールのままです。
- **スイッチと通貨**：費用パネルは読み取り専用の統計です。「費用統計」スイッチ、全体の表示通貨（CNY / TWD / HKD / USD / EUR / GBP / JPY / KRW / INR / IDR / THB / VND / RUB / TRY / PLN / SAR / AED / BRL）、サブエージェントの扱いは Stay Awake 設定パネルでまとめて変更し、`state.json` に保存されます。オフにすると両方の UI が消え、価格更新も停止します。 メインスイッチがオフのときは費用統計も非表示になります（設定は保持されます）。
- **未定価モデル**：token は数えたうえで金額は `—` と表示し設定を促します。他のモデルの価格で黙って置き換えることはありません。
- **プライバシー**：ホストイベントのモデル名と token 使用量だけを読み、プロンプトや応答は読みません。会話データを第三者へ送信することもありません。

## 動作

- **解放デバウンス**（30 秒）: 最後の作業が終わってもすぐには解放せず、その間に新しいターンが入るとキャンセルされます。
- **保持上限**（8 時間）: アサーションは破棄せず再構築するため、丸一日のタスクも影響を受けません。
- **クラッシュ安全性**: アサーションは DSH ホストプロセスに紐づきます（macOS は `caffeinate -w <pid>`、Windows は stdin EOF、Linux はホストのウォッチドッグ）。ホストがクラッシュしてもマシンが永久にスリープしない状態に固定されることはありません。
- **再試行ラダー**: アサーションが予期せず終了した場合、1 秒 → 60 秒のバックオフで再試行し、決して諦めず、失敗ラウンドごとに 1 回だけログを出します。
- **照合**: 60 秒ごとにライブレジストリで状態を補正し、取りこぼしたイベントやプラグインのリロードに対応します。

## スクリーンショット

模式図は言語ごとに生成されています。実行中パネルの実際のキャプチャは[中国語版 README](../README.md#效果预览)にあります（GUI は中国語でのみ撮影されたため）。

## インターフェース

**入力欄のステータスバーインジケーター**（入力欄の下、組み込みの `activity` と `usage` エントリの後）:

![ステータスバーインジケーター](../images/indicator.ja.svg)

**設定パネル**（インジケーターをクリック）:

![設定パネル](../images/panel.ja.svg)

> これらは実際のレイアウトから描いた**模式図**です。配色は有効な DSH テーマに従い、文言とコントロールは実装と一致します。実際のスクリーンショットは実行中の GUI から撮影する必要があり、まだ同梱されていません。
>
> DSH のプラグインページには `docs/images/detail.en.svg` が表示されます（文字なしの機能プレビュー。`meta.detail` は `docs/DETAIL*.md` を指します）。

## インストール

**要件**: DSH 0.2.x（Desktop または `dsh web`）。プラグインにサードパーティのランタイム依存はなく、Node ツールチェーンも不要です。

npm で公開しています: [`@laraveladmin/dsh-stay-awake@0.16.0`](https://www.npmjs.com/package/@laraveladmin/dsh-stay-awake)

### 方法 1 — npm からインストール（推奨）

DSH セッションで次を実行します:

```text
plugin_manager action: install_bundle target: @laraveladmin/dsh-stay-awake
```

次に**セッションページを再読み込み**してください（macOS は `Cmd + R`、Windows は `Ctrl + R`）。入力欄のステータスバーに `☾ スリープ防止 · …` インジケーターが表示されます。

### 方法 2 — Discover からインストール（自前のインデックスソース）

DSH にはインデックスソースが同梱されていません。この npm パッケージが公開するインデックスファイルを追加すると、プラグインが **Discover** に表示されます:

1. **プラグイン（Plugins）** → **その他（More）** → **実験的プラグイン（Experimental plugins）** を開き、**カスタムプラグインインデックス（Custom plugin indexes）** をオンにします。
2. **Discover** → **インデックスソースを追加（Add index source）** を開いて、次を貼り付けます:

   ```text
   https://raw.githubusercontent.com/laraveladmin-cn/dsh-stay-awake/main/market/index.json
   ```

3. 「スリープ防止」または `dsh-stay-awake` を検索し、バージョンを選んでインストールします。

> インデックスはプラグインマーケットの format 1 ドキュメントで、リリースごとに更新され、DSH 独自のバリデータで検証されています。
> 代替: jsDelivr `https://cdn.jsdelivr.net/npm/@laraveladmin/dsh-stay-awake/market/index.json`（新しいリリースを反映するにはキャッシュの削除が必要です）。
> またはバージョン固定のミラー URL: `https://registry.npmmirror.com/@laraveladmin/dsh-stay-awake/0.16.0/files/market/index.json`

### 方法 3 — DSH UI からインストール（ローカルソースディレクトリ）

コードを変更したい場合や、npm を使いたくない場合に使います:

1. リポジトリをクローンします:

   ```bash
   git clone https://gitee.com/laravel-admin/dsh-stay-awake.git
   ```

2. DSH を開き、**プラグイン（Plugins）** に移動します。
3. **プラグインを追加（Add plugin）** を選び、クローンしたディレクトリ（`package.json` がある階層）を指定します。
4. インストール後、**セッションページを再読み込み**します（macOS は `Cmd + R`、Windows は `Ctrl + R`）。

### 方法 4 — エージェントにインストールしてもらう

DSH のエージェントに次のように送ります:

> @laraveladmin/dsh-stay-awake を現在の DSH プロファイルにインストールしてください（または https://gitee.com/laravel-admin/dsh-stay-awake をクローンしてインストールしてください）。

### インストール後の確認

| 確認項目 | 期待される結果 |
|---|---|
| 入力欄のステータスバー | 「スリープ防止」インジケーターが表示される |
| プラグインページ | 「スリープ防止」の行が表示され、タイトルと説明が UI 言語に従う |
| macOS のアサーション | セッション実行中は `pmset -g assertions \| grep caffeinate` にエントリが表示される |
| アイドル時の解放 | セッション終了から約 30 秒後、同じコマンドの出力がなくなる |

## アップデート

更新方法はインストール方法によって異なります:

| インストール元 | 更新方法 |
|---|---|
| **npm / プラグインマネージャー**（推奨） | **プラグイン（Plugins）** を開きます。ツールバーに更新可能なプラグインが表示され、カードに **Update available** が出ます。確認すると DSH の `pluginManager.updateBundle` が、対象が存在しバンドルを宣言し実行中の DSH バージョンを受け入れることを検証し、失敗時はロールバックします。HMR のないプロファイルでは再起動を求められます |
| **Discover（インデックスソース）** | インデックスが新しいバージョンを示すと、両方のバージョンが表示され、新しい方をインストールすると更新されます |
| **Git 指定** | 新しい commit に更新します（DSH は完全な commit に固定された Git ターゲットのみ受け入れます） |
| **ローカルディレクトリ（`link:`）** | バージョン管理はありません。`git pull` するとプラグインがホットリロードされます。促された場合は再起動してください |

知っておくとよいこと:

- **設定は保持されます**: 更新はパッケージのみを置き換え、`cordis.patch.yml` の設定とプラグインの状態ファイル（`~/.dsh/plugin-data/dsh-stay-awake/state.json`）は残ります。
- **更新は正確なバージョンとして保存されます**: DSH はインストールされた正確なバージョンを書き込むため `latest` には追従せず、次のリリースには再度手動更新が必要です。
- **プラグイン自身は更新を確認しません** — これは意図的な仕様で、ネットワークアクセスを約束しないためです。更新検出は DSH のプラグインマネージャーの役割です。
- 現在のバージョン: ポップオーバーのフッターに `vX.Y.Z` が表示されます。最新の公開バージョンは `npm view @laraveladmin/dsh-stay-awake version` で確認できます。

## 設定

プロファイルの `cordis.patch.yml` で id を指定して行を上書きします:

```yaml
- id: stay-awake
  name: '@laraveladmin/dsh-stay-awake'
  config:
    enabled: true                # マスタースイッチ
    scope: system                # system = 画面スリープを許可; display = 画面も点けたままにする
    releaseDelayMs: 30000        # 解放デバウンス（ミリ秒）、0 = 即時解放
    maxHoldHours: 8              # 保持上限（時間）、0 = 上限なし
    includeBackgroundJobs: true  # バックグラウンドジョブを数える
    includeMaintenance: true     # 手動 /compact のメンテナンスを数える
    reconcileSeconds: 60         # 照合間隔、0 = 無効
    maxMaintenanceMinutes: 120   # メンテナンス区間を開いたままにできる最大時間
    caffeinatePath: /usr/bin/caffeinate   # macOS のみ、上級者向け上書き
    sound: true                  # サウンドのマスタースイッチ（パネルのトグル）
    soundOnError: true           # 失敗時は別のサウンド
    soundMinSeconds: 0          # この時間未満は無音、0 = 常に鳴らす
    soundOnlyUserTasks: true     # 自律的な実行は無視
    soundOnQuestion: true        # 質問/承認待ちのときに鳴らす（個別トグルなし）
    questionSound: ''            # 「あなたの番」用のカスタムサウンドファイル（絶対パス）
    questionRepeatSeconds: 20    # 未回答の間の繰り返し間隔、0 = 1 回だけ
    questionRepeatMaxMinutes: 10 # 繰り返しの最長期間
    language: null               # 表示言語の上書き、null = DSH に従う
    supportChannels:             # パネルの「支援」ビュー用の寄付チャネル
      - { id: alipay, image: https://www.laraveladmin.cn/dist/img/alipay.jpg }
      - { id: wechat, image: https://www.laraveladmin.cn/dist/img/wxpay-2026.jpg }
      # 各チャネルは任意で fallbackImages を指定できます: メイン画像の読み込みに失敗したとき順にミラーを試します（README の下部に説明があります）
    questionPollMs: 1500         # 保留中の人間入力の確認頻度
    soundVolume: 1               # 0-3、macOS/Linux
    successSound: ''             # カスタム完了サウンドファイル（絶対パス）
    errorSound: ''               # カスタム失敗サウンドファイル
    autoResume: true             # 再接続後の再試行（パネルのトグル）
    autoResumeCodes: [TRANSPORT, TIMEOUT]   # 発動する失敗コード
    autoResumeProbeHost: api.deepseek.com   # プローブ先（TCP、データ送信なし）
    autoResumeProbePort: 443
    autoResumeProbeIntervalMs: 15000        # プローブ間隔
    autoResumeWindowMinutes: 60             # 失敗が再試行可能な期間
    autoResumeMaxAttempts: 3                # 1 回の失敗あたりの自動再試行回数
    cost:                       # 費用の集計（パネルでのスイッチ/通貨変更は state.json に保存）
      enabled: true             # 全体スイッチ。オフで両方の UI を隠し価格更新も停止
      currency: CNY             # CNY / TWD / HKD / USD / EUR / GBP / JPY / KRW / INR / IDR / THB / VND / RUB / TRY / PLN / SAR / AED / BRL
      decimals: 4               # 金額の小数桁数
      timezone: Asia/Shanghai   # ピーク/オフピークと「今日」の判定タイムゾーン
      workdayRule: legal        # legal = 法定就業日（振替出勤含む）; official = 平日から祝日を除く; weekday = 週末のみ
      includeMaintenance: true  # /compact 中の使用量を計上
      subagents: aggregate      # aggregate = 作成ターンに合算して分列; self-only = メインのみ
      pricingUpdate:
        mode: auto              # auto = 毎日更新; off = キャッシュ/内蔵価格のみ
        intervalHours: 24       # 更新間隔の最小値
      pricing:
        unknownModel: unpriced  # 未定価モデルは — 表示。token は計算
        file: ''                # 任意: 自動源を上書きするローカル価格 JSON
        models: []              # 任意: インライン価格ルール（match + 単価/段階/倍率）
```

無効な値は警告とともに既定値に戻ります。設定が壊れていても読み込みが妨げられることはありません。

## 使い方

**日々の操作は不要です** — プラグインが自分で判断します。知っておく価値のある手動操作は次のとおりです。

### 状態を確認する

- ラベルは、保持中、未保持、解放中、エラー、不明 のいずれかを表示します。
- クリックすると設定パネルが開き、アクティブ源（セッション / メンテナンス / バックグラウンドジョブ）、範囲、バックエンド、保持時間、エラーの理由、バージョンを確認できます。

### 設定パネル

アイコンまたは「スリープ防止」ラベルをクリックすると、**ステータスバーの上**にパネルが開きます。組み込みの `activity` / `usage` ポップオーバーと同じサーフェス、角丸、影、タイポグラフィを使います:

| コントロール | 効果 |
|---|---|
| 有効 | オフにするとアサーションを即座に解放します |
| 画面スリープを許可 | オン = システムのスリープのみ阻止。オフ = 画面も点けたままにします |
| サウンド | タスクの完了・失敗・回答待ちで 1 回鳴ります。3 つのボタンで個別に試聴できます |
| 再接続後に再試行 | オフラインで失敗したターンを、ネットワーク復帰後に再試行します（既定でオン） |
| 表示言語 | DSH に従うか、プラグイン独自の言語を固定します（19 言語。母語名と現在の言語を表示） |
| 一時保持 | 30 分 / 2 時間 / 4 時間 / 8 時間 / 常に保持 / キャンセル。一時的または長時間スリープさせたくないときに使います |
| ステータス欄 | アクティブ源、範囲、バックエンド、保持時間、エラーの理由 |
| フッター | 詳細設定の場所、支援（ハート）、ソースへのリンク、バージョン |
| 支援 | ハートを押すと寄付ビューが開きます。Alipay / WeChat Pay のタブ、遅延読み込み画像、QR コードをクリックすると**アプリ内で**拡大（ブラウザへ遷移しません）。ほかに明示的な「元画像を開く」リンクもあります |

**有効**と**画面スリープ**の設定は `~/.dsh/plugin-data/dsh-stay-awake/state.json` に保存され、再起動後も維持されます。その他の設定は `cordis.patch.yml` に残ります（パッチ層が既定で、パネルがそれを上書きします）。`Esc` を押すか、パネルの外側をクリックすると閉じます。

### 設定を変更する

上記のようにプロファイルの `cordis.patch.yml` を編集します。保存するとプラグインがホットリロードされます。反映されない場合は DSH を再起動してください。

### 一時的にオフにする

`enabled: false` を設定するか、プラグインページでプラグインを無効にします。どちらも 30 秒のデバウンスを待たずにアサーションを**即座に**解放します。

### アンインストール

プラグインページからバンドルを削除します。アサーションも一緒に解放され、プロセスは残りません。

## 動作確認

インジケーターは入力欄のステータスバー、組み込みの `activity` と `usage` エントリの後にあります。保持中、未保持、解放中、エラー、不明（ホストに到達不可）、オフ のいずれかを表示します。**クリックすると設定パネルが開きます。**

```bash
# macOS: 作業中はアサーションがちょうど 1 つ、アイドル時は出力なし
pmset -g assertions | grep -A2 caffeinate
pgrep -fl "caffeinate -i -w"
```

```powershell
# Windows
powercfg /requests
```

```bash
# Linux
systemd-inhibit --list
```

## 制限事項

**ユーザー空間のツールでは防げないもの**: 蓋を閉じたスリープ、手動スリープ、バッテリー残量低下時のスリープ、MDM ポリシー。macOS では蓋を閉じたまま実行を続けるにはクラムシェルモード（電源＋外部ディスプレイ）しかありません。WSL 内ではディストリビューションしか抑制できず、Windows ホストには及びません。

**検証範囲**: macOS は作者の実機による受け入れプラットフォームです。ケースごとの証拠は[検証記録](https://gitee.com/laravel-admin/dsh-stay-awake/blob/main/docs/VERIFICATION.md)（中国語）を参照してください。Windows と Linux には実装とユニットテストがありますが、電源への効果はそれぞれの実機で確認する必要があります。リリースノートで「実装済み」を「検証済み」と表現することは決してありません。

**互換性**: `package.json` は `engines.dsh: >=0.2.0` を宣言しており、プラグインマーケットはこれを互換性バッジに使います。古い DSH バージョンは拒否されます。

**ローカル書き込みとネットワーク**: 書き込む状態ファイルは `~/.dsh/plugin-data/dsh-stay-awake/state.json`（パネルの設定）だけです。システムの電源プランを変更せず、権限を要求せず、セッション内容を読まず、更新確認のためにネットワークを使いません。唯一の外向き動作は、「再接続後に再試行」が有効な間の **TCP 到達性プローブ**（既定 `api.deepseek.com:443`、ハンドシェイクのみでデータなし）です。トグルをオフにすると停止します。

## 表示言語

パネルには最後のスイッチセクション行として**表示言語**セレクターがあります:

- **DSH に従う** が既定です。プラグインは DSH のロケールに従い、オプションには現在の言語が表示されます（`DSH に従う · 日本語`）。
- 言語を選ぶと、このプラグインだけが**上書き**されます — DSH のほかの部分は独自のロケールのままです。選択は即座に反映され、`~/.dsh/plugin-data/dsh-stay-awake/state.json` に保存されるため、リロードや再起動後も維持されます。
- もう一度「DSH に従う」を選ぶと自動動作に戻ります。
- 各オプションは `母語名（現在の表示言語）` と表示されます。たとえば日本語 UI では `English（英語）`、英語 UI では `简体中文（Simplified Chinese）` です。名前は `i18n/language-names.json` にあります（19×19 の完全な表で、hyperf-admin の `common.locales` に揃え、オランダ語・ポーランド語・タイ語を追加）。
- 一覧は `i18n/<locale>.json` から取得し、**19 言語**を同梱しています: 簡体字中国語、繁体字中国語、英語、日本語、韓国語、ドイツ語、スペイン語、フランス語、イタリア語、ポルトガル語、ロシア語、オランダ語、ポーランド語、トルコ語、タイ語、ヒンディー語、インドネシア語、ベトナム語、アラビア語。
- `zh-CN / zh-Hans → 簡体字中国語`、`zh-TW / zh-HK → 繁体字中国語`。その他は言語プレフィックスで照合し、不明な場合は英語にフォールバックします。
- 文字方向は**実際に有効な言語**に従います。アラビア語に上書きすると、DSH のほかの部分が LTR のままでも、パネルは RTL に切り替わります。

## 多言語対応

- UI は **19 言語**を同梱しています: 簡体字中国語、繁体字中国語、英語、日本語、韓国語、ドイツ語、スペイン語、フランス語、イタリア語、ポルトガル語、ロシア語、オランダ語、ポーランド語、トルコ語、タイ語、ヒンディー語、インドネシア語、ベトナム語、アラビア語。
- 言語はプラグイン自身が管理します（上の「表示言語」を参照）: 既定では DSH のロケールに従い、パネルで上書きを固定できます。DSH のグローバルメニューに言語を追加したり、共有辞書を登録したりすることはないため、GUI のほかの部分は変わりません。
- 翻訳は `i18n/<locale>.json` にあります。`npm run i18n` が埋め込み辞書を生成し、テストはキー集合の一致、空値がないこと、ラテン文字ロケールに CJK が残っていないこと、生成されたバンドルがソースと一致することを強制します。
- **アラビア語は右から左**（`dir="rtl"`、論理配置、パネルはトリガーの右端から展開）です。`v0.6.1` のようなラテン文字の断片は `dir="auto"` で自身の方向を保ちます。
- **翻訳は AI による初稿**で、ネイティブ話者によるレビューは受けていません。修正は該当する `i18n/<locale>.json` への PR（その後 `npm run i18n`）で歓迎します。

## 開発

```bash
node --test test/*.test.js              # 134 のユニット、配線、i18n テスト。DSH ランタイム不要
node --test test/integration/*.test.js  # macOS 統合テスト（実際の caffeinate + カーネル台帳）
```

構成:

```
index.js          ホスト側エントリ: イベント配線、照合、ルート、ライフサイクル
client.js         ブラウザ側: インジケーター、パネル、支援ビュー（19 の辞書をビルド時に埋め込み）
lib/config.js     設定の検証と既定値
lib/activity.js   アクティビティの記帳（純粋なデータ構造）
lib/controller.js アサーションの状態機械（クロックと電源を注入可能）
lib/platform.js   プラットフォーム別コマンド生成（純粋関数）
lib/power.js      アサーションプロセスのライフサイクル
lib/resume.js     ネットワーク失敗時の再試行可否（conversationContinuation を踏襲）
lib/probe.js      TCP 到達性プローブ
lib/auto-resume.js ネットワーク復帰後の再試行スケジューラー
lib/server.js     同一オリジンの状態ルート
i18n/             翻訳ソース（ロケールごとに 1 つの JSON と名前表）
scripts/build-i18n.mjs  埋め込み辞書と locale/<locale>.json を生成
docs/DETAIL*.md   プラグイン詳細ページのドキュメント(indicator + panel + detail)
docs/images/detail.en.svg  プラグイン詳細ページのプレビュー
docs/REQUIREMENTS.md  要件と受け入れ基準
docs/VERIFICATION.md  実機検証記録と既知のギャップ
test/             ユニットテストと配線テスト
test/integration/ 統合テスト（macOS）
```

## 公開（メンテナー向け）

```bash
npm login --registry https://registry.npmjs.org   # @laraveladmin スコープへのアクセス権が必要
npm publish                                        # package.json は publishConfig: public + npmjs registry を設定
```

`npm pack --dry-run` で tarball の内容を確認できます（約 20 ファイル、テストは含みません）。

## ディスカッションに参加

質問・要望、または DSH プラグインについて話したい方は、LaravelAdmin の QQ グループへ：**391528810**。

<img src="https://cdn.jsdelivr.net/gh/laraveladmin-cn/dsh-stay-awake@main/docs/images/qq-group.png" width="320" alt="LaravelAdmin QQ グループの QR コード">

## プロジェクトの支援

Stay Awake が役に立ったら、作者にコーヒーをおごることができます。支援は完全に任意で、**ライセンス、機能、更新のペースを変えることは決してなく**、何かがアンロックされることもありません。

<p align="center">
  <a href="https://www.laraveladmin.cn/dist/img/alipay.jpg"><img src="https://www.laraveladmin.cn/dist/img/alipay.jpg" width="200" alt="Alipay 寄付用 QR コード"></a>
  <a href="https://www.laraveladmin.cn/dist/img/wxpay-2026.jpg"><img src="https://www.laraveladmin.cn/dist/img/wxpay-2026.jpg" width="200" alt="WeChat Pay 寄付用 QR コード"></a>
</p>

> パネルにも同じ入口があります（フッターのハートアイコン → 支援）。画像はそのビューを開いたときにだけ読み込まれます。支払いチャネルの追加は `cordis.patch.yml` の `supportChannels` に 1 行足すだけです（`id` / `image`、任意で `label` と `url`）。タブの文言は `support.channel.<id>` から読み、なければ `label` か `id` にフォールバックします。

## ライセンス

[MIT](https://gitee.com/laravel-admin/dsh-stay-awake/blob/main/LICENSE) ライセンスで公開されています。著作権と許諾の表示を保持する限り、自由に使用、変更、再配布、販売できます。
