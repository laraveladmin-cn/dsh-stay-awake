# Stay Awake · 절전 방지

**무인으로 실행 중인 작업이 있는 동안에만 머신이 잠들지 않게 유지하고, 작업이 끝나면 자동으로 해제하는 DeepSeek Harness 플러그인입니다.**

[简体中文](../README.md) · [繁體中文](zh-Hant.md) · [English](en.md) · [العربية](ar.md) · [Deutsch](de.md) · [Español](es.md) · [Français](fr.md) · [हिन्दी](hi.md) · [Bahasa Indonesia](id.md) · [Italiano](it.md) · [日本語](ja.md) · **한국어** · [Nederlands](nl.md) · [Polski](pl.md) · [Português](pt.md) · [Русский](ru.md) · [ไทย](th.md) · [Türkçe](tr.md) · [Tiếng Việt](vi.md)

*기계 지원 번역이며, 중국어 README가 기준입니다.*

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

## 왜 필요한가

긴 DSH 작업은 머신이 유휴 상태로 절전에 들어가면 조용히 사라집니다. 프로세스가 중단되고, 스트림이 끊기고, 모델 요청이 타임아웃되고, 백그라운드 빌드가 중간에 멈춥니다. 운영체제는 "이 작업이 아직 살아 있다"는 사실을 알 수 없지만 **Stay Awake**는 압니다. 작업이 실행되는 동안 시스템 어서션을 유지하고, 작업이 없으면 해제하므로 켜고 끄는 것을 기억할 필요가 없습니다.

## 작업으로 간주하는 기준

기존 플러그인 대부분은 "작업"을 "실행 중 상태의 세션"과 동일시합니다. 하지만 DSH에는 **세션은 실행 중이 아니지만 작업은 계속되는** 상태가 최소 세 가지 있습니다:

| 소스 | 신호 | 별도로 처리해야 하는 이유 |
|---|---|---|
| 실행 중인 에이전트 턴 | `agent/status` + `ctx.agents.list()` | 기본 경로: 스트리밍 출력과 도구 실행 |
| 백그라운드 작업 | `ctx.jobs` 및 영구 이벤트 `job/registered` / `job/settled` | `run_in_background`는 에이전트가 유휴 상태가 된 후에도 계속 실행됨 |
| 유지보수 | 세션 이벤트 `compaction/start` → `compaction/end` | 수동 `/compact` 중에는 `Agent.status`가 유휴로 보고함 |

판정은 순수 함수입니다: `wanted = enabled && (agents + maintenance + jobs > 0)`. 시스템 전원 어서션은 프로세스 전역에서 정확히 하나만 유지합니다.

## 소리

세 가지 순간에 각각 하나의 신호음을 재생하며, DSH 호스트가 실행되는 머신에서 재생되므로 창이 최소화되어 있어도 전달됩니다.

- **완료**: 하나의 작업 구간(작업 시작부터 모두 끝날 때까지)마다 한 번 울립니다. 백그라운드 작업과 여러 세션을 포함합니다. 기본값은 `Glass`.
- **직접 중지한 경우**: 무음. 키보드 앞에 있는데 "완료" 소리를 내는 것은 거짓말이기 때문입니다.
- **목표/자율 작업**: 단계 완료 시에는 무음이고, 목표 전체가 해제될 때 한 번 울리며, 중간의 질문이나 승인은 여전히 울립니다.
- **실패**: 해당 턴이 **실제로 오류**(`error`)가 났을 때만 울립니다. 직접 누른 중지, 거부된 승인, 상위 에이전트가 정리한 서브에이전트, `max-tokens`, `forked`는 해당하지 않습니다. 작업 구간에 여러 턴이 포함되면 **마지막 일반 세션 턴**이 판정하므로, 재시도로 성공하면 더 이상 실패음이 울리지 않습니다.
- **당신의 차례**: 에이전트가 질문했거나(`ask_user_question`) 도구 호출이 승인을 기다리면 즉시 울립니다. 기본값은 `Ping`. 턴이 아직 열려 있어도 울리는 유일한 신호입니다. 이것이 없으면 에이전트는 조용히 당신을 기다립니다. 감지는 1.5초마다 호스트의 `sessionState.pendingInput`을 읽는 방식이며 로컬에서 수행되고 네트워크를 쓰지 않습니다. 짧은 신호음은 놓치기 쉬워서 **답할 때까지 20초마다 반복**하고(최대 10분), 질문에 답하는 순간 멈춥니다.
- 20초 미만의 구간은 무음입니다. 자율적인 목표/예약 라운드도 무음입니다(질문과 승인은 울립니다).
- 패널의 **소리** 마스터 스위치가 세 가지를 모두 제어하며, 작은 버튼 세 개(완료/실패/알림)로 각각 미리 들어볼 수 있습니다.
- 사운드 파일, 볼륨, 최소 길이, 질문 알림 여부는 `cordis.patch.yml`에 있습니다.

## 재연결 후 재시도

노트북 덮개를 닫으면 실행 중인 턴의 연결이 끊깁니다: DSH는 `TRANSPORT` / `TIMEOUT`을 백오프하며 5회 재시도한 뒤 멈추고 당신이 "재시도"를 누르기를 기다립니다. 이 기능은 **네트워크가 돌아오면 그 버튼을 대신 눌러 줍니다**.

- **트리거**: 입력을 보냈고 모델 요청이 실제로 시도된 뒤, 네트워크 계열 실패(기본값 `TRANSPORT` / `TIMEOUT`)로 턴이 끝난 경우. 사용자 중단, 승인 대기, 속도 제한, 서버 오류는 트리거하지 않습니다.
- **발동 시점**: 15초마다 `api.deepseek.com:443`에 **TCP 연결 프로브**를 수행합니다. 핸드셰이크만 하고 요청 데이터를 보내지 않으며 세션 내용도 읽지 않습니다. 첫 프로브가 성공하면 재시도합니다. 호스트 절전 중에는 타이머도 중단되므로, 깨어난 뒤에는 Wi-Fi가 실제로 연결될 때까지 계속 기다립니다.
- **재시도 방식**: "재시도" 버튼과 정확히 같습니다. **빈 `retry` 메시지**로 실패한 단계를 다시 실행합니다. 대화에 텍스트를 주입하지 않으며 완료된 도구 호출도 재생하지 않습니다.
- **예산**: 실패당 최대 **3**회, **60분** 동안 유효합니다. 직접 보낸 메시지나 이후 성공한 턴은 예산을 초기화합니다. 서브에이전트 세션은 건드리지 않습니다(실패는 상위가 관리).
- **끄면 끝**: 패널 토글을 끄면 대기열이 즉시 지워지고, 호스트를 재시작해도 대기 중인 재시도는 남지 않습니다.
- **의존성**: DSH의 `sessionController` 서비스가 필요합니다(Desktop과 Web에 모두 있음). 없으면 기능이 조용히 축소되고, 절전 방지와 소리는 계속 작동합니다.

## 비용 통계

모델 요청별 비용을 대화 안에 바로 표시합니다. 호스트가 이미 발생시키는 usage 이벤트로 로컬에서 계산하며, 프롬프트나 응답 내용은 읽지 않습니다.

![Cost statistics schematic](../images/cost.en.svg)

- **턴별 금액**: 각 응답 하단 작업 표시줄("사용량" 오른쪽)에 해당 턴의 금액(예: `¥0.0123`)을 표시하며 별도 줄을 차지하지 않습니다. 서브에이전트 비용은 기본적으로 생성한 턴에 합산되고 상세에서 `메인 / 서브 / 합계`로 나뉩니다.
- **세션 누적**: 입력창 아래(`activity` / `usage` 옆) 비용 필이 세션 누적(이 세션의 서브에이전트 트리 포함)을 보여 줍니다. 도크 팝오버는 다른 패널과 같은 스타일입니다.
- **금액이 곧 진입점**: 200ms 호버하면 소계(입력 미스 / 히트 / 캐시 쓰기 / 출력, 피크 / 오프피크, 요청 수), 클릭하면 요청별 상세와 계산 규칙(모델, 시각, token 4분류, 단가, 배율, 최종 금액)을 보여 줍니다. "클릭하여 펼치기" 같은 버튼 문구는 없습니다.
- **과금 규칙**: 요청 시점의 단가·환율 스냅샷으로 계산하므로 이후 가격이 바뀌어도 과거 금액은 그대로입니다. 구간 요금, 요청당 요금, 배율, CNY/USD, 캐시 읽기/쓰기를 지원합니다. 내부는 1e-6 위안 정수로 누적하고 소수 4자리로 표시(`0.0001` 미만은 `<0.0001`). DeepSeek 피크/오프피크는 **중국 법정 근무일(대체 근무 포함)** 기준이며 피크는 09:00–12:00, 14:00–18:00(베이징 시간), 오프피크는 반값입니다. `workdayRule`로 `official` / `weekday` 전환 가능.
- **가격·환율·달력 자동 갱신**: 매일 DeepSeek 공식 가격 페이지(Markdown), ECB 공식 환율 XML, gov.cn 공휴일 공지에서 조합합니다. 공식 소스를 못 쓰면 커뮤니티 소스(LiteLLM, holiday-cn)로 대체하고 패널에 출처를 표시합니다. 실패하면 마지막 캐시를 쓰고 내장 2025–2027이 최후 수단이므로 **가격표를 직접 관리할 필요가 없습니다**. 갱신 결과는 `pricing-cache.json`에 저장되어 재시작 후 바로 사용됩니다.
- **서드파티 모델**: 요청별 `assistant/message.source`의 provider/model로 규칙을 맞춥니다. 일반 모델은 커뮤니티 소스의 list price를 쓰고, 게이트웨이 할증이나 사설 가격은 `cost.pricing.models` / `cost.pricing.file`로 덮어쓸 수 있습니다. 세션 중 모델을 바꿔도 이전 턴은 당시 규칙을 유지합니다.
- **스위치와 통화**: 비용 패널은 읽기 전용 통계입니다. "비용 통계" 스위치, 전역 표시 통화(CNY / TWD / HKD / USD / EUR / GBP / JPY / KRW / INR / IDR / THB / VND / RUB / TRY / PLN / SAR / AED / BRL), 서브에이전트 기준은 Stay Awake 설정 패널에서 한곳에서 변경하며 `state.json`에 저장됩니다. 끄면 두 UI가 숨겨지고 가격 갱신도 중지됩니다. 메인 스위치가 꺼져 있으면 비용 통계도 숨겨집니다(설정은 유지됩니다).
- **미정가 모델**: token은 그대로 집계하고 금액은 `—`로 표시하며 설정을 안내합니다. 다른 모델 가격으로 조용히 대체하지 않습니다.
- **프라이버시**: 호스트 이벤트의 모델 이름과 token 사용량만 읽고 프롬프트/응답은 읽지 않으며, 대화 데이터를 제3자에게 보내지 않습니다.

## 동작 방식

- **해제 디바운스**(30초): 마지막 작업이 끝나도 즉시 해제하지 않으며, 그 사이에 새 턴이 들어오면 취소됩니다.
- **유지 상한**(8시간): 어서션을 포기하지 않고 다시 만들어서 하루 종일 걸리는 작업도 영향을 받지 않습니다.
- **충돌 안전성**: 어서션은 DSH 호스트 프로세스에 묶입니다 — macOS는 `caffeinate -w <pid>`, Windows는 stdin EOF, Linux는 호스트 워치독. 호스트가 충돌해도 머신이 영원히 깨어 있는 상태로 고정되지 않습니다.
- **재시도 사다리**: 어서션이 예기치 않게 종료되면 1초 → 60초 백오프로 재시도하고, 절대 포기하지 않으며, 실패 라운드마다 한 번만 기록합니다.
- **조정**: 60초마다 실시간 레지스트리로 상태를 보정하여 누락된 이벤트와 플러그인 재로드를 처리합니다.

## 스크린샷

도식은 언어별로 생성됩니다. 실행 중인 패널의 실제 캡처는 [중국어 README](../README.md#效果预览)에 있습니다(GUI는 중국어로만 캡처되었기 때문).

## 인터페이스

**입력창 상태 표시줄 인디케이터**(입력창 아래, 기본 제공되는 `activity` 및 `usage` 항목 뒤):

![상태 표시줄 인디케이터](../images/indicator.ko.svg)

**설정 패널**(인디케이터 클릭):

![설정 패널](../images/panel.ko.svg)

> 이 이미지는 실제 레이아웃을 바탕으로 그린 **도식**입니다. 색상은 활성 DSH 테마를 따르고 문구와 컨트롤은 구현과 일치합니다. 실제 스크린샷은 실행 중인 GUI에서 캡처해야 하며 아직 함께 제공되지 않습니다.
>
> DSH 플러그인 페이지에는 `docs/images/detail.en.svg`가 표시됩니다(텍스트 없는 기능 미리보기, `meta.detail`은 `docs/DETAIL*.md`를 가리킴).

## 설치

**요구 사항**: DSH 0.2.x(Desktop 또는 `dsh web`). 플러그인에는 타사 런타임 의존성이 없고 Node 툴체인도 필요하지 않습니다.

npm에 게시됨: [`@laraveladmin/dsh-stay-awake@0.16.0`](https://www.npmjs.com/package/@laraveladmin/dsh-stay-awake)

### 방법 1 — npm에서 설치(권장)

DSH 세션에서 다음을 실행합니다:

```text
plugin_manager action: install_bundle target: @laraveladmin/dsh-stay-awake
```

그다음 **세션 페이지를 새로고침**하세요(macOS는 `Cmd + R`, Windows는 `Ctrl + R`). 입력창 상태 표시줄에 `☾ 절전 방지 · …` 인디케이터가 나타납니다.

### 방법 2 — Discover에서 설치(자체 호스팅 인덱스)

DSH에는 인덱스 소스가 포함되어 있지 않습니다. 이 npm 패키지가 게시하는 인덱스 파일을 추가하면 플러그인이 **Discover**에 표시됩니다:

1. **플러그인(Plugins)** → **더 보기(More)** → **실험적 플러그인(Experimental plugins)**을 열고 **사용자 지정 플러그인 인덱스(Custom plugin indexes)**를 켭니다.
2. **Discover** → **인덱스 소스 추가(Add index source)**를 열고 다음을 붙여넣습니다:

   ```text
   https://raw.githubusercontent.com/laraveladmin-cn/dsh-stay-awake/main/market/index.json
   ```

3. "절전 방지" 또는 `dsh-stay-awake`를 검색해 버전을 설치합니다.

> 인덱스는 플러그인 마켓 format 1 문서이며 릴리스마다 갱신되고 DSH 자체 검증기로 검증됩니다.
> 대안: jsDelivr `https://cdn.jsdelivr.net/npm/@laraveladmin/dsh-stay-awake/market/index.json`(새 릴리스가 노출되려면 캐시를 비워야 함);
> 또는 버전 고정 미러 URL: `https://registry.npmmirror.com/@laraveladmin/dsh-stay-awake/0.16.0/files/market/index.json`

### 방법 3 — DSH UI에서 설치(로컬 소스 디렉터리)

코드를 수정하거나 npm을 쓰지 않으려면:

1. 저장소 복제:

   ```bash
   git clone https://gitee.com/laravel-admin/dsh-stay-awake.git
   ```

2. DSH를 열고 **플러그인(Plugins)**으로 이동합니다.
3. **플러그인 추가(Add plugin)**를 선택하고 복제한 디렉터리(`package.json`이 있는 폴더)를 고릅니다.
4. 설치 후 **세션 페이지를 새로고침**합니다(macOS는 `Cmd + R`, Windows는 `Ctrl + R`).

### 방법 4 — 에이전트에게 설치 요청

DSH의 에이전트에게 이렇게 보냅니다:

> @laraveladmin/dsh-stay-awake를 현재 DSH 프로필에 설치해 줘(또는 `https://gitee.com/laravel-admin/dsh-stay-awake`를 복제해서 설치해 줘).

### 설치 후 확인

| 확인 항목 | 예상 결과 |
|---|---|
| 입력창 상태 표시줄 | "절전 방지" 인디케이터가 나타남 |
| 플러그인 페이지 | "절전 방지" 행이 나타나며 제목과 설명이 UI 언어를 따름 |
| macOS 어서션 | 세션 실행 중 `pmset -g assertions \| grep caffeinate`에 항목이 표시됨 |
| 유휴 해제 | 세션 종료 후 약 30초가 지나면 같은 명령이 아무것도 출력하지 않음 |

## 업데이트

플러그인 업데이트 방식은 설치 방식에 따라 다릅니다:

| 설치 경로 | 업데이트 방법 |
|---|---|
| **npm / 플러그인 관리자**(권장) | **플러그인(Plugins)**을 엽니다. 도구 모음이 업데이트 가능한 플러그인을 알리고 카드에 **Update available**이 표시됩니다. 확인하면 DSH의 `pluginManager.updateBundle`이 대상 존재, 번들 선언, 실행 중인 DSH 버전 수용 여부를 검증하고 실패 시 롤백합니다. HMR이 없는 프로필은 재시작을 요청합니다 |
| **Discover(인덱스 소스)** | 인덱스에 더 새로운 버전이 나오면 항목에 두 버전이 함께 표시되고, 새 버전을 설치하면 업데이트됩니다 |
| **Git 사양** | 새 commit으로 업데이트합니다(DSH는 전체 commit에 고정된 Git 대상만 허용) |
| **로컬 디렉터리(`link:`)** | 버전 개념이 없습니다: `git pull`하면 플러그인이 핫 리로드됩니다. 안내가 나오면 재시작하세요 |

알아 두면 좋은 점:

- **설정은 유지됩니다**: 업데이트는 패키지만 교체하며 `cordis.patch.yml` 설정과 플러그인 상태 파일(`~/.dsh/plugin-data/dsh-stay-awake/state.json`)은 보존됩니다.
- **업데이트는 정확한 버전으로 저장됩니다**: DSH는 실제 설치된 정확한 버전을 기록하므로 `latest`를 따르지 않으며, 다음 릴리스에는 다시 수동 업데이트가 필요합니다.
- **플러그인은 스스로 업데이트를 확인하지 않습니다** — 네트워크 접근을 하지 않는다는 약속에 따른 의도된 설계입니다. 업데이트 감지는 DSH 플러그인 관리자의 몫입니다.
- 현재 버전: 팝오버 하단에 `vX.Y.Z`가 표시됩니다. 최신 게시 버전은 `npm view @laraveladmin/dsh-stay-awake version`으로 확인할 수 있습니다.

## 설정

프로필의 `cordis.patch.yml`에서 id로 해당 행을 재정의합니다:

```yaml
- id: stay-awake
  name: '@laraveladmin/dsh-stay-awake'
  config:
    enabled: true                # 마스터 스위치
    scope: system                # system = 화면 절전 허용; display = 화면도 계속 켜 둠
    releaseDelayMs: 30000        # 해제 디바운스(ms), 0 = 즉시 해제
    maxHoldHours: 8              # 유지 상한(시간), 0 = 제한 없음
    includeBackgroundJobs: true  # 백그라운드 작업 포함
    includeMaintenance: true     # 수동 /compact 유지보수 포함
    reconcileSeconds: 60         # 조정 간격, 0 = 비활성화
    maxMaintenanceMinutes: 120   # 유지보수 구간을 열어 둘 수 있는 최대 시간
    caffeinatePath: /usr/bin/caffeinate   # macOS 전용, 고급 재정의
    sound: true                  # 소리 마스터 스위치(패널 토글)
    soundOnError: true           # 실패 시 다른 소리 사용
    soundMinSeconds: 0          # 이 길이 미만은 무음, 0 = 항상
    soundOnlyUserTasks: true     # 자율 라운드 무시
    soundOnQuestion: true        # 질문/승인 대기 시 울림(별도 토글 없음)
    questionSound: ''            # 사용자 지정 "당신의 차례" 소리 파일(절대 경로)
    questionRepeatSeconds: 20    # 답변 없을 때 반복 간격, 0 = 한 번만
    questionRepeatMaxMinutes: 10 # 최대 반복 시간
    language: null               # 인터페이스 언어 재정의, null = DSH 따르기
    supportChannels:             # 패널의 지원 보기에 표시할 기부 채널
      - { id: alipay, image: https://www.laraveladmin.cn/dist/img/alipay.jpg }
      - { id: wechat, image: https://www.laraveladmin.cn/dist/img/wxpay-2026.jpg }
      # 각 채널은 선택적으로 fallbackImages 지정 가능: 기본 이미지 로드 실패 시 순서대로 미러 시도(README 아래에 설명)
    questionPollMs: 1500         # 대기 중인 사람 입력 확인 주기
    soundVolume: 1               # 0-3, macOS/Linux
    successSound: ''             # 사용자 지정 완료 소리 파일(절대 경로)
    errorSound: ''               # 사용자 지정 실패 소리 파일
    autoResume: true             # 재연결 후 재시도(패널 토글)
    autoResumeCodes: [TRANSPORT, TIMEOUT]   # 자동 재시도를 트리거하는 실패 코드
    autoResumeProbeHost: api.deepseek.com   # 프로브 대상(TCP, 데이터 전송 없음)
    autoResumeProbePort: 443
    autoResumeProbeIntervalMs: 15000        # 프로브 간격
    autoResumeWindowMinutes: 60             # 실패가 재시도 가능한 기간
    autoResumeMaxAttempts: 3                # 실패당 최대 자동 재시도 횟수
    cost:                       # 비용 통계 (패널의 스위치/통화 변경은 state.json에 저장)
      enabled: true             # 전체 스위치. 끄면 두 UI 숨김 + 가격 갱신 중지
      currency: CNY             # CNY / TWD / HKD / USD / EUR / GBP / JPY / KRW / INR / IDR / THB / VND / RUB / TRY / PLN / SAR / AED / BRL
      decimals: 4               # 금액 소수 자릿수
      timezone: Asia/Shanghai   # 피크/오프피크와 "오늘" 판정 시간대
      workdayRule: legal        # legal = 법정 근무일(대체 근무 포함); official = 월~금에서 공휴일 제외; weekday = 주말만
      includeMaintenance: true  # /compact 중 사용량 포함
      subagents: aggregate      # aggregate = 생성 턴에 합산 후 분리; self-only = 메인만
      pricingUpdate:
        mode: auto              # auto = 매일 갱신; off = 캐시/내장 가격만
        intervalHours: 24       # 최소 갱신 간격
      pricing:
        unknownModel: unpriced  # 미정가 모델은 — 표시, token은 계산
        file: ''                # 선택: 자동 소스를 덮어쓸 로컬 가격 JSON
        models: []              # 선택: 인라인 가격 규칙 (match + 단가/구간/배율)
```

잘못된 값은 경고와 함께 기본값으로 대체됩니다. 설정이 잘못되어도 로딩이 차단되지는 않습니다.

## 사용법

**일상적으로 할 일은 없습니다** — 플러그인이 스스로 판단합니다. 알아 둘 가치가 있는 수동 작업은 다음과 같습니다.

### 상태 확인

- 레이블은 유지 중, 유지 안 함, 해제 중, 오류, 알 수 없음 중 하나를 표시합니다.
- 클릭하면 설정 패널이 열리고 활성 소스(세션/유지보수/백그라운드 작업), 범위, 백엔드, 유지 시간, 오류 원인, 버전을 볼 수 있습니다.

### 설정 패널

아이콘이나 "절전 방지" 레이블을 클릭하면 **상태 표시줄 위**에 패널이 열리며, 기본 제공되는 `activity` / `usage` 팝오버와 같은 표면, 모서리 반경, 그림자, 타이포그래피를 사용합니다:

| 컨트롤 | 효과 |
|---|---|
| 활성화 | 끄면 어서션을 즉시 해제합니다 |
| 화면 절전 허용 | 켜면 시스템 절전만 차단, 끄면 화면도 계속 켜 둡니다 |
| 소리 | 작업 완료, 실패, 답변 대기 시 한 번 울립니다. 버튼 세 개로 각각 미리 들을 수 있습니다 |
| 재연결 후 재시도 | 오프라인에서 실패한 턴을 네트워크가 돌아오면 재시도합니다(기본 켜짐) |
| 인터페이스 언어 | DSH를 따르거나 플러그인 자체 언어를 고정합니다(19개 언어, 원어 이름과 현재 언어 표시) |
| 임시 유지 | 30분 / 2시간 / 4시간 / 8시간 / 항상 유지 / 취소, 잠시 또는 오랫동안 절전을 막고 싶을 때 사용합니다 |
| 상태 영역 | 활성 소스, 범위, 백엔드, 유지 시간, 오류 원인 |
| 하단 | 고급 옵션 위치, 후원(하트), 소스 링크, 버전 |
| 후원 | 하트를 누르면 기부 보기가 열립니다: Alipay / WeChat Pay 탭, 지연 로딩 이미지, QR 코드를 클릭하면 **앱 안에서** 확대(브라우저로 이동하지 않음), 그리고 명시적인 "원본 열기" 링크 |

**활성화**와 **화면 절전** 설정은 `~/.dsh/plugin-data/dsh-stay-awake/state.json`에 저장되어 재시작 후에도 유지됩니다. 나머지는 `cordis.patch.yml`에 남습니다(패치 레이어가 기본값이고 패널이 이를 재정의). `Esc`를 누르거나 바깥을 클릭하면 닫힙니다.

### 설정 변경

위와 같이 프로필의 `cordis.patch.yml`을 편집합니다. 저장하면 플러그인이 핫 리로드됩니다. 반영되지 않으면 DSH를 재시작하세요.

### 일시적으로 끄기

`enabled: false`로 설정하거나 플러그인 페이지에서 플러그인을 비활성화합니다. 둘 다 30초 디바운스를 기다리지 않고 어서션을 **즉시** 해제합니다.

### 제거

플러그인 페이지에서 번들을 제거합니다. 어서션도 함께 해제되며 프로세스가 남지 않습니다.

## 확인

인디케이터는 입력창 상태 표시줄의 기본 제공 `activity` 및 `usage` 항목 뒤에 있습니다. 유지 중, 유지 안 함, 해제 중, 오류, 알 수 없음(호스트 연결 불가), 꺼짐 중 하나를 표시합니다. **클릭하면 설정 패널이 열립니다.**

```bash
# macOS: 작업 중에는 어서션이 정확히 하나, 유휴 시에는 출력 없음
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

## 제한 사항

**사용자 공간 도구로 막을 수 없는 것**: 덮개를 닫은 절전, 수동 절전, 배터리 부족 절전, MDM 정책. macOS에서 덮개를 닫은 채 계속 실행하려면 클램셸 모드(전원 + 외부 디스플레이)만 가능합니다. WSL 안에서는 배포판만 억제할 수 있고 Windows 호스트에는 영향을 주지 못합니다.

**검증 범위**: macOS는 작성자의 실기기 인수 플랫폼입니다. 사례별 증거는 [검증 기록](https://gitee.com/laravel-admin/dsh-stay-awake/blob/main/docs/VERIFICATION.md)(중국어)을 참고하세요. Windows와 Linux는 구현과 단위 테스트를 제공하지만 전원 효과는 해당 머신에서 확인해야 합니다. 릴리스 노트는 "구현됨"을 "검증됨"으로 표현하지 않습니다.

**호환성**: `package.json`은 `engines.dsh: >=0.2.0`을 선언하며, 플러그인 마켓은 이를 호환성 배지로 사용합니다. 더 오래된 DSH 버전은 거부됩니다.

**로컬 쓰기와 네트워크**: 상태 파일은 `~/.dsh/plugin-data/dsh-stay-awake/state.json`(패널 설정) 하나뿐입니다. 시스템 전원 계획을 수정하지 않고, 권한을 요청하지 않고, 세션 내용을 읽지 않고, 업데이트 확인을 위해 네트워크를 사용하지 않습니다. 유일한 외부 동작은 "재연결 후 재시도"가 켜져 있는 동안의 **TCP 도달 가능성 프로브**(기본 `api.deepseek.com:443`, 핸드셰이크만, 데이터 없음)입니다. 토글을 끄면 중지됩니다.

## 인터페이스 언어

패널에는 마지막 스위치 섹션 행으로 **인터페이스 언어** 선택기가 있습니다:

- **DSH 따르기**가 기본값입니다. 플러그인은 DSH 로케일을 따르고 옵션에는 현재 언어가 표시됩니다(`DSH 따르기 · 日本語`).
- 언어를 선택하면 이 플러그인에만 **재정의**됩니다 — DSH의 나머지 부분은 자체 로케일을 유지합니다. 선택은 즉시 적용되고 `~/.dsh/plugin-data/dsh-stay-awake/state.json`에 저장되어 새로고침과 재시작 후에도 유지됩니다.
- 다시 "DSH 따르기"를 선택하면 자동 동작으로 돌아갑니다.
- 각 옵션은 `원어 이름(현재 인터페이스 언어)`로 표시됩니다. 예를 들어 한국어 UI에서는 `English（영어）`, 영어 UI에서는 `简体中文（Simplified Chinese）`입니다. 이름은 `i18n/language-names.json`에 있습니다(19×19 전체 표, hyperf-admin의 `common.locales`에 맞추고 네덜란드어/폴란드어/태국어 추가).
- 목록은 `i18n/<locale>.json`에서 오며 **19개 언어**를 제공합니다: 중국어 간체, 중국어 번체, 영어, 일본어, 한국어, 독일어, 스페인어, 프랑스어, 이탈리아어, 포르투갈어, 러시아어, 네덜란드어, 폴란드어, 터키어, 태국어, 힌디어, 인도네시아어, 베트남어, 아랍어.
- `zh-CN / zh-Hans → 중국어 간체`, `zh-TW / zh-HK → 중국어 번체`, 그 외 로케일은 언어 접두사로 매칭하고 알 수 없는 로케일은 영어로 폴백합니다.
- 텍스트 방향은 **실제 적용된 언어**를 따릅니다. 아랍어로 재정의하면 DSH의 나머지가 LTR이어도 패널이 RTL로 전환됩니다.

## 다국어 지원

- UI는 **19개 언어**를 제공합니다: 중국어 간체, 중국어 번체, 영어, 일본어, 한국어, 독일어, 스페인어, 프랑스어, 이탈리아어, 포르투갈어, 러시아어, 네덜란드어, 폴란드어, 터키어, 태국어, 힌디어, 인도네시아어, 베트남어, 아랍어.
- 언어는 플러그인이 직접 관리합니다(위 "인터페이스 언어" 참고). 기본적으로 DSH 로케일을 따르고 패널에서 재정의를 고정할 수 있습니다. 더 이상 DSH의 전역 메뉴에 언어를 추가하거나 공유 사전을 등록하지 않으므로 GUI의 다른 부분은 바뀌지 않습니다.
- 번역은 `i18n/<locale>.json`에 있습니다. `npm run i18n`이 내장 사전을 생성하고, 테스트가 동일한 키 집합, 빈 값 없음, 라틴 문자 로케일에 CJK 잔여 없음, 생성된 번들이 소스와 일치함을 강제합니다.
- **아랍어는 오른쪽에서 왼쪽**입니다(`dir="rtl"`, 논리 정렬, 패널이 트리거의 오른쪽 가장자리에서 펼쳐짐). `v0.6.1` 같은 라틴 문자 조각은 `dir="auto"`로 자체 방향을 유지합니다.
- **번역은 AI가 만든 초안**이며 원어민 검토를 거치지 않았습니다. 해당 `i18n/<locale>.json`에 PR(그다음 `npm run i18n`)로 수정을 환영합니다.

## 개발

```bash
node --test test/*.test.js              # 134개 단위, 배선, i18n 테스트. DSH 런타임 불필요
node --test test/integration/*.test.js  # macOS 통합 테스트(실제 caffeinate + 커널 원장)
```

구성:

```
index.js          호스트 진입점: 이벤트 배선, 조정, 라우트, 수명 주기
client.js         브라우저 쪽: 인디케이터, 패널, 후원 보기(19개 사전을 빌드 시 내장)
lib/config.js     설정 검증과 기본값
lib/activity.js   활동 기록(순수 데이터 구조)
lib/controller.js 어서션 상태 머신(주입 가능한 시계와 전원)
lib/platform.js   플랫폼별 명령 생성(순수 함수)
lib/power.js      어서션 프로세스 수명 주기
lib/resume.js     네트워크 실패 재시도 자격(conversationContinuation과 동일한 의미)
lib/probe.js      TCP 도달 가능성 프로브
lib/auto-resume.js 네트워크 복구 후 재시도 스케줄러
lib/server.js     동일 출처 상태 라우트
i18n/             번역 소스(로케일당 JSON 하나 + 이름 표)
scripts/build-i18n.mjs  내장 사전과 locale/<locale>.json 생성
docs/DETAIL*.md   플러그인 상세 페이지 문서(indicator + panel + detail)
docs/images/detail.en.svg  플러그인 상세 페이지 미리보기
docs/REQUIREMENTS.md  요구 사항과 인수 기준
docs/VERIFICATION.md  실기기 검증 기록과 알려진 격차
test/             단위 및 배선 테스트
test/integration/ 통합 테스트(macOS)
```

## 배포(메인테이너)

```bash
npm login --registry https://registry.npmjs.org   # @laraveladmin 스코프 접근 권한 필요
npm publish                                        # package.json에 publishConfig: public + npmjs registry 설정
```

`npm pack --dry-run`으로 tarball 내용을 확인할 수 있습니다(약 20개 파일, 테스트 제외).

## 토론에 참여하기

질문, 피드백 또는 DSH 플러그인에 대해 이야기하고 싶다면 LaravelAdmin QQ 그룹에 참여하세요: **391528810**.

<img src="https://cdn.jsdelivr.net/gh/laraveladmin-cn/dsh-stay-awake@main/docs/images/qq-group.png" width="320" alt="LaravelAdmin QQ 그룹 QR 코드">

## 프로젝트 후원

Stay Awake가 도움이 되었다면 작성자에게 커피 한 잔을 사 줄 수 있습니다. 후원은 전적으로 자발적이며 **라이선스, 기능, 업데이트 주기를 절대 바꾸지 않고**, 아무것도 해금하지 않습니다.

<p align="center">
  <a href="https://www.laraveladmin.cn/dist/img/alipay.jpg"><img src="https://www.laraveladmin.cn/dist/img/alipay.jpg" width="200" alt="Alipay 후원 QR 코드"></a>
  <a href="https://www.laraveladmin.cn/dist/img/wxpay-2026.jpg"><img src="https://www.laraveladmin.cn/dist/img/wxpay-2026.jpg" width="200" alt="WeChat Pay 후원 QR 코드"></a>
</p>

> 패널에도 같은 입구가 있습니다(하단 하트 아이콘 → 후원). 이미지는 해당 보기를 열 때만 로드됩니다. 결제 채널 추가는 `cordis.patch.yml`의 `supportChannels` 아래에 한 줄 추가하면 됩니다(`id` / `image`, 선택 사항 `label`과 `url`). 탭 문구는 `support.channel.<id>`에서 읽고 없으면 `label` 또는 `id`로 폴백합니다.

## 라이선스

[MIT](https://gitee.com/laravel-admin/dsh-stay-awake/blob/main/LICENSE) 라이선스로 배포됩니다: 저작권과 허가 고지를 유지하는 한 자유롭게 사용, 수정, 재배포, 판매할 수 있습니다.
