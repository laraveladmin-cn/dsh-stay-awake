# Giữ thức · 守夜

**Plugin DeepSeek Harness chỉ giữ máy thức chừng nào còn công việc không người trông đang chạy, rồi tự nhả khi xong.**

[简体中文](../README.md) · [繁體中文](zh-Hant.md) · [English](en.md) · [العربية](ar.md) · [Deutsch](de.md) · [Español](es.md) · [Français](fr.md) · [हिन्दी](hi.md) · [Bahasa Indonesia](id.md) · [Italiano](it.md) · [日本語](ja.md) · [한국어](ko.md) · [Nederlands](nl.md) · [Polski](pl.md) · [Português](pt.md) · [Русский](ru.md) · [ไทย](th.md) · [Türkçe](tr.md) · **Tiếng Việt**

*Bản dịch có hỗ trợ của máy; README tiếng Trung là bản chuẩn.*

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

## Vì sao có plugin này

Các tác vụ DSH dài chết lặng khi máy ngủ do nhàn rỗi: tiến trình bị treo, luồng dữ liệu đứt, yêu cầu tới mô hình hết thời gian, và các bản build nền dừng giữa chừng. Hệ điều hành không thể biết công việc vẫn còn sống — **Stay Awake** thì biết. Plugin giữ cam kết nguồn của hệ thống trong lúc công việc chạy và nhả ra khi không còn việc, nên bạn không bao giờ phải nhớ bật hay tắt nó.

## Thế nào là công việc

Hầu hết plugin hiện có đánh đồng "một tác vụ" với "một phiên đang ở trạng thái chạy". DSH có ít nhất ba trạng thái mà **phiên không chạy nhưng công việc vẫn tiếp diễn**:

| Nguồn | Tín hiệu | Vì sao cần xử lý riêng |
|---|---|---|
| Lượt agent đang chạy | `agent/status` + `ctx.agents.list()` | Đường chính: xuất streaming và thực thi công cụ |
| Tác vụ nền | `ctx.jobs` cùng sự kiện bền vững `job/registered` / `job/settled` | `run_in_background` vẫn chạy sau khi agent nhàn rỗi |
| Bảo trì | sự kiện phiên `compaction/start` → `compaction/end` | `Agent.status` báo nhàn rỗi trong lúc `/compact` thủ công |

Quy tắc là một hàm thuần: `wanted = enabled && (agents + maintenance + jobs > 0)`. Đúng một cam kết nguồn hệ thống được giữ trong toàn bộ tiến trình.

## Âm thanh

Ba thời điểm, mỗi thời điểm một tín hiệu, phát trên máy chạy host DSH — chúng đến với bạn cả khi cửa sổ bị thu nhỏ.

- **Xong**: một tiếng chuông cho mỗi đoạn việc (từ lúc bắt đầu đến khi mọi thứ kết thúc), gồm cả tác vụ nền và nhiều phiên. Mặc định là `Glass`.
- **Bạn bấm dừng**: im lặng. Bạn đang ngồi trước bàn phím, và một tiếng chuông "xong" sẽ là lời nói dối.
- **Mục tiêu / công việc tự động**: hoàn thành từng chặng thì im lặng; cả mục tiêu reo một lần khi được nhả; câu hỏi hay yêu cầu phê duyệt ở giữa vẫn reo.
- **Lỗi**: chỉ khi lượt **thực sự lỗi** (`error`). Việc bạn bấm dừng, phê duyệt bị từ chối, agent con bị agent cha dừng, `max-tokens` hay `forked` không tính; khi một đoạn việc gồm nhiều lượt, **lượt phiên thường cuối cùng** quyết định, nên một lượt thử lại thành công không còn reo tín hiệu lỗi nữa.
- **Đến lượt bạn**: agent đặt câu hỏi (`ask_user_question`) hoặc một lệnh gọi công cụ đang chờ phê duyệt — reo ngay, mặc định là `Ping`. Đây là tín hiệu duy nhất có thể reo khi lượt vẫn còn mở; thiếu nó, agent sẽ chờ bạn trong im lặng. Tín hiệu được nhận ra bằng cách đọc `sessionState.pendingInput` của Host mỗi 1,5 giây (cục bộ, không mạng). Một tín hiệu ngắn rất dễ bị bỏ lỡ, nên nó **lặp lại mỗi 20 giây cho đến khi bạn trả lời** (tối đa 10 phút) và dừng ngay khi câu hỏi được trả lời.
- Đoạn việc ngắn hơn 20 giây vẫn im lặng; các vòng mục tiêu/định kỳ tự động vẫn im lặng (câu hỏi và phê duyệt vẫn reo).
- Công tắc chính **Âm thanh** của bảng bao trùm cả ba; ba nút nhỏ (Xong / Lỗi / Nhắc nhở) cho nghe thử từng tín hiệu.
- Tệp âm thanh, âm lượng, thời lượng tối thiểu và việc câu hỏi có reo hay không nằm trong `cordis.patch.yml`.

## Thử lại sau khi kết nối lại

Gập nắp máy làm rớt kết nối giữa một lượt đang chạy: DSH thử lại `TRANSPORT` / `TIMEOUT` năm lần với khoảng lùi, rồi dừng và chờ bạn bấm Retry. Tính năng này **bấm nút đó thay bạn ngay khi mạng trở lại**.

- **Điều kiện kích hoạt**: một lượt kết thúc bằng lỗi thuộc loại mạng (mặc định `TRANSPORT` / `TIMEOUT`) sau khi bạn đã gửi đầu vào và một yêu cầu tới mô hình đã thực sự được thử. Người dùng hủy, chờ phê duyệt, giới hạn tần suất và lỗi máy chủ không bao giờ kích hoạt nó.
- **Khi nào chạy**: mỗi 15 giây plugin thực hiện một **phép dò kết nối TCP** tới `api.deepseek.com:443` — chỉ bắt tay, không gửi dữ liệu yêu cầu, không đọc nội dung phiên. Việc thử lại diễn ra ở lần dò thành công đầu tiên. Bộ hẹn giờ bị treo khi host ngủ, nên sau khi thức dậy nó cứ chờ cho tới khi Wi-Fi thực sự hoạt động.
- **Cách thử lại**: giống hệt nút Retry — một **thông điệp `retry` rỗng** chạy lại bước đã thất bại. Không chèn văn bản vào cuộc hội thoại và các lệnh gọi công cụ đã hoàn tất không bị phát lại.
- **Hạn mức**: tối đa **3** lần thử lại tự động cho mỗi lần thất bại, có hiệu lực trong **60 phút**. Tin nhắn bạn tự gửi, hoặc một lượt thành công sau đó, sẽ đặt lại hạn mức. Các phiên agent con được để yên (agent cha sở hữu lỗi đó).
- **Tắt là tắt**: gạt công tắc trên bảng sang tắt sẽ xóa hàng đợi ngay lập tức; khởi động lại host không giữ lại các lần thử lại đang chờ.
- **Phụ thuộc**: cần dịch vụ `sessionController` của DSH (có trong Desktop và Web). Thiếu nó, tính năng này suy giảm âm thầm — việc giữ thức và âm thanh vẫn chạy.

## Thống kê chi phí

Hiển thị ngay trong cuộc trò chuyện mỗi yêu cầu tới mô hình tốn bao nhiêu. Việc tính toán diễn ra cục bộ từ các sự kiện `usage` mà host vốn đã phát ra; không đọc prompt hay câu trả lời.

![Cost statistics schematic](../images/cost.en.svg)

- **Theo lượt**: số tiền của lượt (ví dụ `¥0.0123`) hiển thị trên thanh thao tác dưới câu trả lời, bên phải phần sử dụng, không phải dòng riêng. Chi phí subagent được gộp vào lượt tạo ra nó và tách trong chi tiết thành `chính / phụ / tổng`.
- **Tổng phiên**: viên chi phí cạnh `activity` / `usage` dưới ô nhập hiển thị tổng của phiên (gồm cả cây subagent); popover của nó dùng cùng bề mặt với các bảng khác.
- **Con số chính là lối vào**: rê chuột 200 ms để xem tổng phụ (đầu vào trượt / trúng / ghi bộ đệm / đầu ra, cao điểm / ngoài cao điểm, số yêu cầu); bấm để mở chi tiết từng yêu cầu và quy tắc tính — mô hình, thời gian, bốn nhóm token, đơn giá, hệ số nhân và số tiền cuối. Không có nút "bấm để mở rộng".
- **Quy tắc tính tiền**: mỗi yêu cầu được tính theo ảnh chụp giá/tỷ giá tại thời điểm đó, nên thay đổi giá về sau không viết lại lịch sử. Hỗ trợ bậc giá, phí mỗi yêu cầu, hệ số nhân, CNY/USD và đọc/ghi bộ đệm; bên trong cộng bằng số nguyên 1e-6 CNY và hiển thị 4 chữ số thập phân (dưới `0.0001` hiện `<0.0001`). Cao điểm/ngoài cao điểm của DeepSeek theo **ngày làm việc pháp định của Trung Quốc (gồm cuối tuần làm bù)**: cao điểm 09:00–12:00 và 14:00–18:00 giờ Bắc Kinh, ngoài cao điểm bằng nửa giá; `workdayRule` có thể chuyển sang `official` hoặc `weekday`.
- **Giá / tỷ giá / lịch tự cập nhật**: mỗi ngày plugin tổng hợp các nguồn công khai — trang giá chính thức của DeepSeek (Markdown), XML tỷ giá tham chiếu ECB và thông báo ngày lễ của gov.cn. Nếu nguồn chính thức không dùng được, nó lùi về nguồn cộng đồng (LiteLLM, holiday-cn) và ghi rõ nguồn trong bảng; khi lỗi sẽ giữ bộ đệm tốt gần nhất và dữ liệu tích hợp 2025–2027 là phương án cuối, nên **không bao giờ phải tự duy trì JSON giá**. Dữ liệu cập nhật được lưu trong `pricing-cache.json`, nên khởi động lại là dùng được ngay.
- **Mô hình bên thứ ba**: quy tắc khớp provider/model của từng yêu cầu (`assistant/message.source`). Mô hình phổ biến lấy list price từ nguồn cộng đồng; phụ thu của gateway hoặc giá riêng được ghi đè bằng `cost.pricing.models` / `cost.pricing.file`; đổi mô hình giữa phiên vẫn giữ lượt cũ theo quy tắc cũ.
- **Công tắc và tiền tệ**: bảng chi phí chỉ để xem. Mọi tùy chọn — công tắc "Thống kê chi phí", tiền tệ toàn cục (CNY / TWD / HKD / USD / EUR / GBP / JPY / KRW / INR / IDR / THB / VND / RUB / TRY / PLN / SAR / AED / BRL) và cách tính subagent — đều sửa trong bảng cài đặt Stay Awake và lưu trong `state.json`; tắt đi sẽ ẩn cả hai giao diện và dừng cập nhật giá. Khi công tắc chính tắt, thống kê chi phí cũng bị ẩn (tùy chọn vẫn được giữ).
- **Mô hình chưa có giá**: token vẫn được đếm và số tiền hiện `—` kèm gợi ý cấu hình; không bao giờ âm thầm thay bằng giá của mô hình khác.
- **Quyền riêng tư**: chỉ đọc tên mô hình và mức dùng token từ sự kiện của host; không đụng tới prompt hay câu trả lời và không gửi dữ liệu hội thoại cho bên thứ ba.

## Hành vi

- **Độ trễ nhả** (30 giây): mục việc cuối cùng kết thúc không nhả ngay; một lượt mới trong khoảng này hủy việc nhả.
- **Giới hạn giữ** (8 giờ): cam kết được dựng lại thay vì bị bỏ, nên các tác vụ kéo dài cả ngày không bị ảnh hưởng.
- **An toàn khi sập**: cam kết gắn với tiến trình host DSH — `caffeinate -w <pid>` trên macOS, EOF stdin trên Windows, watchdog host trên Linux. Host sập không bao giờ có thể ghim máy thức mãi mãi.
- **Thang thử lại**: cam kết thoát bất ngờ sẽ được thử lại với khoảng lùi 1s → 60s, không bao giờ bỏ cuộc, và ghi log một lần mỗi vòng lỗi.
- **Đối soát**: mỗi 60 giây sổ đăng ký trực tiếp sửa lại trạng thái, bao phủ các sự kiện bị bỏ lỡ và các lần nạp lại plugin.

## Ảnh chụp màn hình

Các sơ đồ trên được tạo theo từng ngôn ngữ. Một ảnh chụp thực tế của bảng đang chạy nằm trong [README tiếng Trung](../README.md#效果预览), vì GUI chỉ được chụp bằng tiếng Trung.

## Giao diện

**Chỉ báo thanh trạng thái của ô nhập** (bên dưới ô nhập, sau các mục `activity` và `usage` có sẵn):

![Chỉ báo thanh trạng thái](../images/indicator.vi.svg)

**Bảng cài đặt** (bấm vào chỉ báo):

![Bảng cài đặt](../images/panel.vi.svg)

> Đây là các **sơ đồ** được vẽ theo bố cục thật; bảng màu theo chủ đề DSH đang dùng, còn chữ và các điều khiển khớp với bản triển khai. Ảnh chụp màn hình thật phải được lấy từ GUI đang chạy và hiện chưa được đóng gói kèm.
>
> Trang plugin DSH hiển thị `docs/images/detail.en.svg` (bản xem trước tính năng không chữ; `meta.detail` trỏ tới `docs/DETAIL*.md`).

## Cài đặt

**Yêu cầu**: DSH 0.2.x (Desktop hoặc `dsh web`). Plugin không có phụ thuộc runtime bên thứ ba và không cần bộ công cụ Node.

Đã phát hành trên npm: [`@laraveladmin/dsh-stay-awake@0.16.0`](https://www.npmjs.com/package/@laraveladmin/dsh-stay-awake)

### Tùy chọn 1 — cài từ npm (khuyến nghị)

Chạy lệnh này trong một phiên DSH:

```text
plugin_manager action: install_bundle target: @laraveladmin/dsh-stay-awake
```

Sau đó **tải lại trang phiên** (`Cmd + R` trên macOS, `Ctrl + R` trên Windows); chỉ báo `☾ Giữ thức · …` xuất hiện trên thanh trạng thái của ô nhập.

### Tùy chọn 2 — cài từ Discover (nguồn chỉ mục tự lưu trữ)

DSH không kèm nguồn chỉ mục nào. Hãy thêm tệp chỉ mục mà gói npm này phát hành và plugin sẽ xuất hiện trong **Discover**:

1. Mở **Plugin** → **Thêm** → **Plugin thử nghiệm** và bật **Chỉ mục plugin tùy chỉnh**.
2. Mở **Discover** → **Thêm nguồn chỉ mục** và dán:

   ```text
   https://raw.githubusercontent.com/laraveladmin-cn/dsh-stay-awake/main/market/index.json
   ```

3. Tìm "Stay awake" hoặc `dsh-stay-awake` và cài một phiên bản.

> Chỉ mục là một tài liệu plugin-market format 1, được cập nhật mỗi bản phát hành và được kiểm định bằng bộ kiểm định của chính DSH.
> Thay thế: jsDelivr `https://cdn.jsdelivr.net/npm/@laraveladmin/dsh-stay-awake/market/index.json` (phải xóa bộ nhớ đệm trước khi nó lộ ra bản phát hành mới);
> hoặc URL gương ghim phiên bản: `https://registry.npmmirror.com/@laraveladmin/dsh-stay-awake/0.16.0/files/market/index.json`

### Tùy chọn 3 — cài từ giao diện DSH (thư mục nguồn cục bộ)

Dùng cách này khi bạn muốn sửa mã hoặc không muốn dùng npm:

1. Sao chép kho mã:

   ```bash
   git clone https://gitee.com/laravel-admin/dsh-stay-awake.git
   ```

2. Mở DSH và vào **Plugin**.
3. Chọn **Thêm plugin** và chọn thư mục vừa sao chép (thư mục chứa `package.json`).
4. Sau khi cài, **tải lại trang phiên** (`Cmd + R` trên macOS, `Ctrl + R` trên Windows).

### Tùy chọn 4 — nhờ agent cài giúp

Gửi tin này cho agent trong DSH:

> Hãy cài @laraveladmin/dsh-stay-awake vào profile DSH hiện tại (hoặc sao chép https://gitee.com/laravel-admin/dsh-stay-awake rồi cài).

### Kiểm tra sau khi cài

| Kiểm tra | Kỳ vọng |
|---|---|
| Thanh trạng thái ô nhập | Chỉ báo "Giữ thức" xuất hiện |
| Trang Plugin | Một dòng "Giữ thức" có tiêu đề và mô tả theo ngôn ngữ giao diện |
| Cam kết macOS | `pmset -g assertions \| grep caffeinate` hiển thị một mục khi phiên đang chạy |
| Nhả khi nhàn rỗi | Khoảng 30 giây sau khi phiên kết thúc, cùng lệnh đó không in ra gì |

## Cập nhật

Cách plugin cập nhật phụ thuộc vào cách nó được cài:

| Cài từ | Cách cập nhật |
|---|---|
| **npm / trình quản lý plugin** (khuyến nghị) | Mở **Plugin**: thanh công cụ báo các plugin có thể cập nhật và thẻ hiện **Có bản cập nhật**. Xác nhận; `pluginManager.updateBundle` của DSH xác minh đích tồn tại, khai báo là bundle và chấp nhận phiên bản DSH đang chạy, rồi khôi phục nếu thất bại. Profile không có HMR sẽ yêu cầu khởi động lại |
| **Discover (nguồn chỉ mục)** | Khi chỉ mục liệt kê một phiên bản mới hơn, mục đó hiện cả hai; cài phiên bản mới sẽ cập nhật nó |
| **Một Git spec** | Cập nhật lên commit mới (DSH chỉ chấp nhận đích Git ghim vào commit đầy đủ) |
| **Thư mục cục bộ (`link:`)** | Không có đánh phiên bản: `git pull`, plugin tự nạp lại; khởi động lại nếu được nhắc |

Điều nên biết:

- **Cài đặt được giữ nguyên**: cập nhật chỉ thay gói; cấu hình `cordis.patch.yml` và tệp trạng thái của plugin (`~/.dsh/plugin-data/dsh-stay-awake/state.json`) được giữ lại.
- **Cập nhật được lưu dưới dạng phiên bản chính xác**: DSH ghi đúng phiên bản đã cài, nên nó không đi theo `latest`; bản phát hành tiếp theo lại cần cập nhật thủ công.
- **Plugin không bao giờ tự kiểm tra cập nhật** — có chủ đích, nó cam kết không truy cập mạng. Việc phát hiện cập nhật thuộc về trình quản lý plugin của DSH.
- Phiên bản hiện tại: chân popover hiển thị `vX.Y.Z`; `npm view @laraveladmin/dsh-stay-awake version` hiển thị bản mới nhất đã phát hành.

## Cấu hình

Ghi đè dòng theo id trong `cordis.patch.yml` của profile:

```yaml
- id: stay-awake
  name: '@laraveladmin/dsh-stay-awake'
  config:
    enabled: true                # công tắc chính
    scope: system                # system = cho phép màn hình ngủ; display = giữ màn hình sáng luôn
    releaseDelayMs: 30000        # độ trễ nhả tính bằng ms, 0 = nhả ngay
    maxHoldHours: 8              # giới hạn giữ tính bằng giờ, 0 = không giới hạn
    includeBackgroundJobs: true  # tính cả tác vụ nền
    includeMaintenance: true     # tính cả bảo trì /compact thủ công
    reconcileSeconds: 60         # chu kỳ đối soát, 0 = tắt
    maxMaintenanceMinutes: 120   # thời gian dài nhất một khung bảo trì được mở
    caffeinatePath: /usr/bin/caffeinate   # chỉ macOS, ghi đè nâng cao
    sound: true                  # công tắc chính của âm thanh (công tắc trên bảng)
    soundOnError: true           # âm thanh khác cho lần thất bại
    soundMinSeconds: 0          # im lặng dưới thời lượng này, 0 = luôn reo
    soundOnlyUserTasks: true     # bỏ qua các vòng tự động
    soundOnQuestion: true        # reo khi câu hỏi/phê duyệt đang chờ (không có công tắc riêng)
    questionSound: ''            # tệp âm thanh "đến lượt bạn" tùy chỉnh (đường dẫn tuyệt đối)
    questionRepeatSeconds: 20    # lặp tín hiệu khi chưa được trả lời, 0 = một lần
    questionRepeatMaxMinutes: 10 # cửa sổ lặp dài nhất
    language: null               # ghi đè ngôn ngữ giao diện, null = theo DSH
    supportChannels:             # kênh quyên góp cho mục Ủng hộ trên bảng
      - { id: alipay, image: https://www.laraveladmin.cn/dist/img/alipay.jpg }
      - { id: wechat, image: https://www.laraveladmin.cn/dist/img/wxpay-2026.jpg }
      # mỗi kênh có thể có fallbackImages tùy chọn: ảnh gương được thử lần lượt nếu ảnh chính không tải được (có giải thích ở cuối README)
    questionPollMs: 1500         # tần suất kiểm tra đầu vào của người đang chờ
    soundVolume: 1               # 0-3, macOS/Linux
    successSound: ''             # tệp hoàn thành tùy chỉnh (đường dẫn tuyệt đối)
    errorSound: ''               # tệp thất bại tùy chỉnh
    autoResume: true             # thử lại sau khi kết nối lại (công tắc trên bảng)
    autoResumeCodes: [TRANSPORT, TIMEOUT]   # mã lỗi kích hoạt tính năng
    autoResumeProbeHost: api.deepseek.com   # đích dò (TCP, không gửi dữ liệu)
    autoResumeProbePort: 443
    autoResumeProbeIntervalMs: 15000        # chu kỳ dò
    autoResumeWindowMinutes: 60             # thời gian lỗi còn có thể thử lại
    autoResumeMaxAttempts: 3                # số lần thử lại tự động cho mỗi lần thất bại
    cost:                       # thống kê chi phí (công tắc/tiền tệ trong bảng ghi vào state.json)
      enabled: true             # công tắc chính; tắt sẽ ẩn cả hai giao diện và dừng cập nhật giá
      currency: CNY             # CNY / TWD / HKD / USD / EUR / GBP / JPY / KRW / INR / IDR / THB / VND / RUB / TRY / PLN / SAR / AED / BRL
      decimals: 4               # số chữ số thập phân tối đa
      timezone: Asia/Shanghai   # múi giờ cho cao điểm/ngoài cao điểm và "hôm nay"
      workdayRule: legal        # legal = ngày làm việc pháp định gồm cuối tuần làm bù; official = T2-T6 trừ ngày lễ; weekday = chỉ cuối tuần
      includeMaintenance: true  # tính mức dùng trong /compact
      subagents: aggregate      # aggregate = gộp vào lượt tạo và tách ra; self-only = chỉ agent chính
      pricingUpdate:
        mode: auto              # auto = cập nhật hằng ngày; off = chỉ bộ đệm/giá tích hợp
        intervalHours: 24       # khoảng cách cập nhật tối thiểu
      pricing:
        unknownModel: unpriced  # mô hình chưa có giá hiện —; token vẫn được đếm
        file: ''                # tùy chọn: JSON giá cục bộ ghi đè nguồn tự động
        models: []              # tùy chọn: quy tắc giá nội tuyến (match + đơn giá/bậc/hệ số)
```

Giá trị không hợp lệ quay về mặc định kèm cảnh báo; cấu hình hỏng không bao giờ chặn việc nạp.

## Cách dùng

**Hằng ngày bạn không phải làm gì** — plugin tự quyết định. Đây là những thao tác thủ công duy nhất đáng biết.

### Xem trạng thái

- Nhãn đọc một trong các trạng thái: Đang giữ, Không giữ, Đang nhả, Lỗi, Không rõ.
- Bấm vào nhãn để mở bảng cài đặt với các nguồn hoạt động (phiên / bảo trì / tác vụ nền), phạm vi, backend, thời gian giữ, lý do lỗi và phiên bản.

### Bảng cài đặt

Bấm vào biểu tượng hoặc nhãn "Giữ thức" để mở một bảng **phía trên thanh trạng thái**, dùng cùng bề mặt, bán kính, bóng và kiểu chữ với các popover `activity` / `usage` có sẵn:

| Điều khiển | Tác dụng |
|---|---|
| Bật | Tắt nó sẽ nhả cam kết ngay lập tức |
| Cho phép màn hình ngủ | Bật = chỉ chặn ngủ hệ thống; tắt = giữ màn hình sáng luôn |
| Âm thanh | Một tín hiệu khi tác vụ kết thúc, thất bại hoặc cần bạn trả lời; ba nút cho nghe thử từng tín hiệu |
| Thử lại sau khi kết nối lại | Thử lại lượt đã thất bại khi mất mạng sau khi mạng trở lại (bật mặc định) |
| Ngôn ngữ giao diện | Theo DSH hoặc ghim ngôn ngữ riêng của plugin (19 ngôn ngữ, tên bản địa kèm ngôn ngữ hiện tại) |
| Giữ trong | 30 phút / 2 giờ / 4 giờ / 8 giờ / Vô thời hạn / hủy, cho các lần giữ tạm thời hoặc lâu dài |
| Khối trạng thái | Nguồn hoạt động, phạm vi, backend, thời gian giữ, lý do lỗi |
| Chân bảng | Nơi có tùy chọn nâng cao, Ủng hộ (trái tim), liên kết nguồn, phiên bản |
| Ủng hộ | Trái tim mở mục quyên góp: tab Alipay / WeChat Pay, ảnh tải khi cần, bấm mã QR để phóng to **ngay trong ứng dụng** (không chuyển sang trình duyệt), kèm liên kết mở bản gốc rõ ràng |

Tùy chọn **Bật** và **cho phép màn hình ngủ** được lưu trong `~/.dsh/plugin-data/dsh-stay-awake/state.json` và tồn tại qua lần khởi động lại; mọi thứ khác nằm trong `cordis.patch.yml` (lớp patch là mặc định, bảng ghi đè lên). Nhấn `Esc` hoặc bấm ra ngoài để đóng.

### Thay đổi cấu hình

Sửa `cordis.patch.yml` của profile như trình bày ở trên; lưu lại sẽ nạp lại plugin ngay. Nếu không có hiệu lực, hãy khởi động lại DSH.

### Tắt tạm thời

Đặt `enabled: false`, hoặc tắt plugin trên trang Plugin. Cả hai đều nhả cam kết **ngay lập tức**, không chờ độ trễ 30 giây.

### Gỡ cài đặt

Xóa bundle khỏi trang Plugin; cam kết được nhả cùng nó và không còn tiến trình nào sót lại.

## Kiểm chứng

Chỉ báo nằm trên thanh trạng thái của ô nhập, sau các mục `activity` và `usage` có sẵn. Nó báo một trong các trạng thái: Đang giữ, Không giữ, Đang nhả, Lỗi, Không rõ (không kết nối được host), hoặc tắt. **Bấm vào nó để mở bảng cài đặt.**

```bash
# macOS: đúng một cam kết khi đang làm việc, không có đầu ra khi nhàn rỗi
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

## Giới hạn

**Những gì không công cụ không gian người dùng nào chặn được**: ngủ khi gập nắp, ngủ thủ công, ngủ khi pin nguy cấp, và chính sách MDM. Trên macOS, nắp gập chỉ tiếp tục chạy qua chế độ clamshell (nguồn điện kèm màn hình ngoài). Trong WSL, plugin chỉ có thể ngăn bản phân phối, không ngăn được host Windows.

**Phạm vi kiểm chứng**: macOS là nền tảng nghiệm thu trên phần cứng thật của tác giả; xem [bản ghi kiểm chứng](https://gitee.com/laravel-admin/dsh-stay-awake/blob/main/docs/VERIFICATION.md) (tiếng Trung) để có bằng chứng từng trường hợp. Windows và Linux được phát hành kèm bản triển khai và unit test, nhưng tác dụng nguồn của chúng phải được xác nhận trên máy tương ứng. Ghi chú phát hành sẽ không bao giờ trình bày "đã triển khai" như "đã kiểm chứng".

**Tương thích**: `package.json` khai báo `engines.dsh: >=0.2.0`, được chợ plugin dùng cho huy hiệu tương thích; các phiên bản DSH cũ hơn bị từ chối.

**Ghi cục bộ và mạng**: đúng một tệp trạng thái, `~/.dsh/plugin-data/dsh-stay-awake/state.json` (tùy chọn của bảng). Plugin không sửa kế hoạch nguồn của hệ thống, không yêu cầu quyền đặc biệt, không đọc nội dung phiên, không dùng mạng để kiểm tra cập nhật. Hành động ra ngoài duy nhất là **phép dò khả năng kết nối TCP** (mặc định `api.deepseek.com:443`, chỉ bắt tay, không dữ liệu) trong lúc Thử lại sau khi kết nối lại đang bật; tắt công tắc đó là nó dừng.

## Ngôn ngữ giao diện

Bảng có bộ chọn **Ngôn ngữ giao diện** là dòng cuối trong phần công tắc:

- **Theo DSH** là mặc định: plugin theo locale của DSH và tùy chọn hiển thị locale hiện tại (`Theo DSH · 日本語`).
- Chọn một ngôn ngữ sẽ **ghi đè** riêng cho plugin này — phần còn lại của DSH giữ locale của nó. Lựa chọn áp dụng ngay và được lưu trong `~/.dsh/plugin-data/dsh-stay-awake/state.json`, nên tồn tại qua tải lại và khởi động lại.
- Chọn lại "Theo DSH" sẽ khôi phục hành vi tự động.
- Mỗi tùy chọn đọc dạng `native（current interface language）`, ví dụ `English（tiếng Anh）` trong giao diện tiếng Việt và `简体中文（Simplified Chinese）` trong giao diện tiếng Anh; các tên nằm trong `i18n/language-names.json` (bảng đầy đủ 19×19, khớp với `common.locales` của hyperf-admin và mở rộng thêm tiếng Hà Lan/Ba Lan/Thái).
- Danh sách lấy từ `i18n/<locale>.json` và gồm **19 ngôn ngữ**: Trung giản thể và phồn thể, Anh, Nhật, Hàn, Đức, Tây Ban Nha, Pháp, Ý, Bồ Đào Nha, Nga, Hà Lan, Ba Lan, Thổ Nhĩ Kỳ, Thái, Hindi, Indonesia, Việt và Ả Rập.
- `zh-CN / zh-Hans → Simplified`, `zh-TW / zh-HK → Traditional`, các locale khác khớp theo tiền tố ngôn ngữ, locale không rõ quay về tiếng Anh.
- Hướng chữ theo ngôn ngữ **hiệu lực**: ghi đè sang tiếng Ả Rập sẽ lật bảng sang RTL dù phần còn lại của DSH vẫn LTR.

## Quốc tế hóa

- Giao diện gồm **19 ngôn ngữ**: Trung giản thể và phồn thể, Anh, Nhật, Hàn, Đức, Tây Ban Nha, Pháp, Ý, Bồ Đào Nha, Nga, Hà Lan, Ba Lan, Thổ Nhĩ Kỳ, Thái, Hindi, Indonesia, Việt và Ả Rập.
- Plugin tự quản ngôn ngữ của mình (xem Ngôn ngữ giao diện ở trên): mặc định theo locale của DSH và bảng có thể ghim một ghi đè. Plugin không còn thêm ngôn ngữ vào menu toàn cục của DSH hay đăng ký từ điển dùng chung, nên không có gì khác trong GUI thay đổi.
- Bản dịch nằm trong `i18n/<locale>.json`; `npm run i18n` sinh các từ điển nhúng, và các bài test bắt buộc cùng một tập khóa, không có giá trị rỗng, không còn sót chữ CJK ở các locale dùng chữ Latin, và gói sinh ra khớp với nguồn.
- **Tiếng Ả Rập là phải-sang-trái** (`dir="rtl"`, căn lề logic, bảng mở rộng từ mép phải của nút kích hoạt); các đoạn Latin như `v0.6.1` giữ hướng riêng của chúng qua `dir="auto"`.
- **Bản dịch là bản nháp đầu tiên do AI tạo**, chưa được người bản ngữ rà soát; hoan nghênh sửa qua PR cho `i18n/<locale>.json` tương ứng (sau đó chạy `npm run i18n`).

## Phát triển

```bash
node --test test/*.test.js              # 134 test unit, wiring và i18n; không cần runtime DSH
node --test test/integration/*.test.js  # test tích hợp macOS (caffeinate thật + sổ kernel)
```

Bố cục:

```
index.js          điểm vào host: nối sự kiện, đối soát, route, vòng đời
client.js         nửa trình duyệt: chỉ báo, bảng và mục ủng hộ (19 từ điển được build nhúng)
lib/config.js     kiểm tra cấu hình và giá trị mặc định
lib/activity.js   sổ theo dõi hoạt động (cấu trúc dữ liệu thuần)
lib/controller.js máy trạng thái cam kết (đồng hồ và nguồn có thể tiêm)
lib/platform.js   sinh lệnh theo từng nền tảng (hàm thuần)
lib/power.js      vòng đời tiến trình cam kết
lib/resume.js     điều kiện thử lại lỗi mạng (mô phỏng conversationContinuation)
lib/probe.js      phép dò khả năng kết nối TCP
lib/auto-resume.js bộ lập lịch thử lại sau khi mạng trở lại
lib/server.js     route trạng thái cùng origin
i18n/             nguồn bản dịch (một JSON mỗi locale + bảng tên)
scripts/build-i18n.mjs  sinh từ điển nhúng và locale/<locale>.json
docs/DETAIL*.md   tài liệu trang chi tiết plugin (indicator + panel + detail)
docs/images/detail.en.svg  ảnh xem trước trang chi tiết plugin
docs/REQUIREMENTS.md  yêu cầu và tiêu chí nghiệm thu
docs/VERIFICATION.md  bản ghi kiểm chứng trên máy thật và các khoảng trống đã biết
test/             test unit và wiring
test/integration/ test tích hợp (macOS)
```

## Phát hành (người bảo trì)

```bash
npm login --registry https://registry.npmjs.org   # cần quyền truy cập scope @laraveladmin
npm publish                                        # package.json đặt publishConfig: public + registry npmjs
```

`npm pack --dry-run` hiển thị nội dung tarball (khoảng 20 tệp, không gồm test).

## Tham gia thảo luận

Có câu hỏi, góp ý hoặc muốn trò chuyện về plugin DSH? Tham gia nhóm QQ LaravelAdmin: **391528810**.

<img src="https://cdn.jsdelivr.net/gh/laraveladmin-cn/dsh-stay-awake@main/docs/images/qq-group.png" width="320" alt="Mã QR nhóm QQ LaravelAdmin">

## Ủng hộ dự án

Nếu Stay awake hữu ích với bạn, bạn có thể mời tác giả một ly cà phê. Quyên góp hoàn toàn tự nguyện và **không bao giờ thay đổi giấy phép, tính năng hay nhịp cập nhật**, và không mở khóa gì cả.

<p align="center">
  <a href="https://www.laraveladmin.cn/dist/img/alipay.jpg"><img src="https://www.laraveladmin.cn/dist/img/alipay.jpg" width="200" alt="Mã QR quyên góp Alipay"></a>
  <a href="https://www.laraveladmin.cn/dist/img/wxpay-2026.jpg"><img src="https://www.laraveladmin.cn/dist/img/wxpay-2026.jpg" width="200" alt="Mã QR quyên góp WeChat Pay"></a>
</p>

> Bảng có cùng mục đó (biểu tượng trái tim ở chân bảng → Ủng hộ); ảnh chỉ tải khi mục đó được mở. Thêm kênh thanh toán là một dòng dưới `supportChannels` trong `cordis.patch.yml` (`id` / `image`, tùy chọn `label` và `url`), chữ trên tab đọc từ `support.channel.<id>` và quay về `label` hoặc `id`.

## Giấy phép

Phát hành theo [giấy phép MIT](https://gitee.com/laravel-admin/dsh-stay-awake/blob/main/LICENSE): dùng, sửa, phân phối lại và bán tự do, miễn là giữ nguyên thông báo bản quyền và cho phép.
