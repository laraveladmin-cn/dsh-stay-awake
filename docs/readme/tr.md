# Uyanık kal · 守夜

**Makineyi yalnızca gözetimsiz iş sürerken uyanık tutan, iş bitince de otomatik bırakan bir DeepSeek Harness eklentisi.**

[简体中文](../README.md) · [繁體中文](zh-Hant.md) · [English](en.md) · [العربية](ar.md) · [Deutsch](de.md) · [Español](es.md) · [Français](fr.md) · [हिन्दी](hi.md) · [Bahasa Indonesia](id.md) · [Italiano](it.md) · [日本語](ja.md) · [한국어](ko.md) · [Nederlands](nl.md) · [Polski](pl.md) · [Português](pt.md) · [Русский](ru.md) · [ไทย](th.md) · **Türkçe** · [Tiếng Việt](vi.md)

*Makine destekli çeviri; Çince README esastır.*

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

## Bu neden var

Uzun DSH görevleri, makine boşta uykuya geçince sessizce ölür: süreçler askıya alınır, akışlar kopar, model istekleri zaman aşımına uğrar ve arka plan derlemeleri yarıda kalır. İşletim sistemi işin hâlâ canlı olduğunu anlayamaz — **Stay Awake** anlar. İş sürerken sistem güç kilidini tutar, iş yokken bırakır; böylece onu açmayı da kapatmayı da hatırlamak zorunda kalmazsınız.

## Ne iş sayılır

Mevcut eklentilerin çoğu "görev" ile "çalışıyor durumundaki oturum"u eşitler. DSH'de **oturum çalışmıyorken işin sürdüğü** en az üç durum vardır:

| Kaynak | Sinyal | Neden kendi işleyişi gerekiyor |
|---|---|---|
| Çalışan ajan turları | `agent/status` + `ctx.agents.list()` | Ana yol: akış çıktısı ve araç yürütme |
| Arka plan işleri | `ctx.jobs` ve kalıcı `job/registered` / `job/settled` olayları | `run_in_background`, ajan boşta kaldıktan sonra da çalışmaya devam eder |
| Bakım | oturum olayları `compaction/start` → `compaction/end` | Elle `/compact` sırasında `Agent.status` boşta bildirir |

Kural saf bir fonksiyondur: `wanted = enabled && (agents + maintenance + jobs > 0)`. Süreç genelinde tam olarak bir sistem güç kilidi tutulur.

## Sesler

Üç anın her biri tek bir ipucu alır; DSH ana makinesini çalıştıran makinede çalınır — pencere simge durumuna küçültülmüş olsa bile size ulaşır.

- **Tamam**: iş parçası başına bir çan sesi (işin başlamasından her şeyin bitmesine kadar), arka plan işleri ve birden çok oturum dahil. Varsayılan olarak `Glass`.
- **Durdur'a bastınız**: sessiz. Klavyenin başındasınız ve bir "tamam" çanı yalan olurdu.
- **Hedefler / otonom iş**: aşama tamamlanmaları sessiz kalır; hedefin tamamı devre dışı kalınca bir kez çalar; aradaki bir soru veya onay isteği yine çalar.
- **Başarısız**: yalnızca tur **gerçekten hata verdiğinde** (`error`). Sizin bastığınız durdurma, reddedilen onay, üst ajanı tarafından kapatılan alt ajan, `max-tokens` veya `forked` sayılmaz; bir iş parçası birden çok tur içerdiğinde **son normal oturum turu** karar verir, böylece yeniden denenip başarılı olan bir tur artık hata ipucunu çalmaz.
- **Sıra sizde**: ajan bir soru sordu (`ask_user_question`) veya bir araç çağrısı onay bekliyor — hemen çalar, varsayılan olarak `Ping`. Tur hâlâ açıkken çalabilen tek ipucu budur; o olmadan ajan sizi sessizce beklerdi. Ana makinenin `sessionState.pendingInput` değeri her 1.5 saniyede bir okunarak algılanır (yerel, ağ yok). Kısa bir ipucunu kaçırmak kolaydır, bu yüzden **siz yanıtlayana kadar her 20 saniyede bir yinelenir** (en fazla 10 dakika) ve soru yanıtlandığı anda durur.
- 20 saniyeden kısa parçalar sessiz kalır; otonom hedef/zamanlanmış turlar sessiz kalır (sorular ve onaylar yine çalar).
- Panelin **Sesler** ana anahtarı üçünü de kapsar; üç küçük düğme (Tamam / Hata / Uyarı) her ipucunu dinletir.
- Ses dosyaları, ses düzeyi, en kısa süre ve soruların çalıp çalmayacağı `cordis.patch.yml` içinde belirlenir.

## Yeniden bağlanınca yeniden deneme

Kapatılan kapak, sürmekte olan bir turun altındaki bağlantıyı düşürür: DSH `TRANSPORT` / `TIMEOUT` hatasını artan aralıklarla beş kez dener, sonra durur ve Retry'ye basmanızı bekler. Bu özellik **ağ geri geldiğinde o düğmeye sizin yerinize basar**.

- **Tetikleme**: girdinizi gönderdikten ve gerçekten bir model isteği denendikten sonra ağ sınıfı bir hatayla (varsayılan `TRANSPORT` / `TIMEOUT`) biten bir tur. Kullanıcı iptalleri, onay beklemeleri, hız sınırları ve sunucu hataları onu asla tetiklemez.
- **Ne zaman devreye girer**: eklenti her 15 saniyede bir `api.deepseek.com:443` adresine **TCP bağlantı sondası** yapar — yalnızca el sıkışma, istek verisi yok, oturum içeriği okunmaz. Yeniden deneme ilk başarılı sondada gerçekleşir. Zamanlayıcılar ana makine uykusunda askıya alınır, bu yüzden uyanıştan sonra Wi-Fi gerçekten açılana kadar beklemeye devam eder.
- **Nasıl yeniden dener**: tıpkı Retry düğmesi gibi — **boş bir `retry` mesajı** başarısız adımı yeniden çalıştırır. Görüşmeye metin enjekte edilmez ve tamamlanan araç çağrıları yeniden oynatılmaz.
- **Bütçe**: başarısızlık başına en fazla **3** otomatik yeniden deneme, **60 dakika** geçerli. Kendi gönderdiğiniz bir mesaj veya sonraki başarılı tur bütçeyi sıfırlar. Alt ajan oturumlarına dokunulmaz (başarısızlığın sahibi üst ajandır).
- **Kapalı kapalıdır**: panel anahtarını kapatmak kuyruğu hemen temizler; ana makine yeniden başlatıldığında bekleyen denemeler korunmaz.
- **Bağımlılık**: DSH'nin `sessionController` servisine ihtiyaç duyar (Desktop ve Web'de bulunur). O olmadan özellik sessizce geriler — uyanık tutma ve ses çalışmaya devam eder.

## Maliyet istatistikleri

Her model isteğinin maliyetini doğrudan sohbette gösterir. Host'un zaten yaydığı `usage` olaylarından yerel olarak hesaplanır; istemler veya yanıtlar okunmaz.

![Cost statistics schematic](../images/cost.en.svg)

- **Tur başına**: turun tutarı (ör. `¥0.0123`) yanıtın altındaki işlem çubuğunda, kullanımın sağında gösterilir; ayrı satırda değil. Alt ajan maliyeti oluşturan tura eklenir ve ayrıntıda `ana / alt / toplam` olarak bölünür.
- **Oturum toplamı**: giriş kutusunun altındaki `activity` / `usage` yanındaki maliyet kapsülü oturum toplamını (oturumun alt ajan ağacı dahil) gösterir; açılır paneli diğer panellerle aynı yüzeyi kullanır.
- **Tutar giriş noktasıdır**: 200 ms üzerine gelince alt toplamlar (giriş isabeti yok / var / önbellek yazma / çıkış, yoğun / yoğun olmayan, istekler); tıklayınca istek başına ayrıntı ve hesaplama kuralları — model, saat, dört token kovası, birim fiyatlar, çarpan ve son tutar. "Genişletmek için tıkla" düğmesi yoktur.
- **Faturalama kuralları**: her istek, o andaki fiyat/kur anlık görüntüsüyle hesaplanır; sonraki fiyat değişiklikleri geçmişi yeniden yazmaz. Kademeler, istek başına ücret, çarpanlar, CNY/USD ve önbellek okuma/yazma desteklenir; içeride 1e-6 CNY tam sayılarıyla toplanır ve 4 ondalık gösterilir (`0.0001` altında `<0.0001`). DeepSeek yoğun/yoğun olmayan saatler **Çin resmî iş günlerine (telafi hafta sonları dahil)** göre belirlenir: yoğun 09:00–12:00 ve 14:00–18:00 Pekin saati, yoğun olmayan yarı fiyat; `workdayRule` ile `official` veya `weekday` seçilebilir.
- **Fiyatlar / kurlar / takvim otomatik güncellenir**: her gün eklenti kamu kaynaklarını birleştirir — resmî DeepSeek fiyat sayfası (Markdown), ECB referans kur XML'i ve gov.cn tatil duyuruları. Resmî kaynak yoksa topluluk kaynaklarına (LiteLLM, holiday-cn) düşer ve panelde kaynağı belirtir; hata durumunda son iyi önbellek korunur ve gömülü 2025–2027 verileri son çaredir, yani **fiyat JSON'unu elle tutmak hiç gerekmez**. Güncel veriler `pricing-cache.json` içine yazılır, yeniden başlatma hemen çalışır.
- **Üçüncü taraf modeller**: kurallar her isteğin provider/model'iyle eşleşir (`assistant/message.source`). Yaygın modeller topluluk kaynağından list price olarak gelir; ağ geçidi farkları veya özel fiyatlar `cost.pricing.models` / `cost.pricing.file` ile geçersiz kılınır; oturum ortasında model değişse bile eski turlar eski kurallarında kalır.
- **Anahtar ve para birimi**: maliyet paneli salt okunurdur. Tüm tercihler — "Maliyet istatistikleri" anahtarı, genel para birimi (CNY / TWD / HKD / USD / EUR / GBP / JPY / KRW / INR / IDR / THB / VND / RUB / TRY / PLN / SAR / AED / BRL) ve alt ajan hesabı — Stay Awake ayar panelinde değiştirilir ve `state.json` içinde saklanır; kapatmak iki arayüzü de gizler ve fiyat güncellemelerini durdurur. Ana anahtar kapalıyken maliyet istatistikleri de gizlenir (tercih korunur).
- **Fiyatı olmayan modeller**: token'lar yine sayılır ve tutar `—` olarak ayar ipucuyla gösterilir; başka bir modelin fiyatı sessizce yerine konmaz.
- **Gizlilik**: yalnızca host olaylarındaki model adları ve token tüketimi okunur; istemler ve yanıtlar hiç okunmaz ve sohbet verisi üçüncü taraflara gönderilmez.

## Davranış

- **Bırakma gecikmesi** (30 sn): son iş öğesinin bitmesi hemen bırakmaz; pencere içindeki yeni bir tur bunu iptal eder.
- **Tutma sınırı** (8 sa): kilit vazgeçilmek yerine yeniden kurulur, böylece gün boyu süren görevler etkilenmez.
- **Çökme güvenliği**: kilit DSH ana makine sürecine bağlıdır — macOS'ta `caffeinate -w <pid>`, Windows'ta stdin EOF, Linux'ta ana makine bekçisi. Bir ana makine çökmesi makineyi asla sonsuza dek uyanık tutamaz.
- **Yeniden deneme kademesi**: beklenmedik kilit çıkışı 1s → 60s geri çekilmeyle yeniden denenir, asla vazgeçmez ve her başarısızlık turunda bir kez günlüğe yazar.
- **Mutabakat**: her 60 saniyede canlı kayıt durumu düzeltir; kaçırılan olayları ve eklenti yeniden yüklemelerini kapsar.

## Ekran görüntüleri

Yukarıdaki şemalar dile göre üretilir. Çalışan panelin gerçek bir görüntüsü [Çince README](../README.md#效果预览) içindedir, çünkü GUI yalnızca Çince olarak yakalandı.

## Arayüz

**Giriş alanı durum çubuğu göstergesi** (giriş alanının altında, hazır gelen `activity` ve `usage` girişlerinden sonra):

![Durum çubuğu göstergesi](../images/indicator.tr.svg)

**Ayarlar paneli** (göstergeye tıklayın):

![Ayarlar paneli](../images/panel.tr.svg)

> Bunlar gerçek yerleşimden çizilmiş **şemalardır**; renk paleti etkin DSH temasını izler, metinler ve kontroller uygulamayla eşleşir. Gerçek ekran görüntülerinin çalışan bir GUI'den yakalanması gerekir ve henüz paketlenmemiştir.
>
> DSH eklenti sayfası `docs/images/detail.en.svg` dosyasını gösterir (metinsiz bir özellik önizlemesi; `meta.detail` `docs/DETAIL*.md` dosyasını işaret eder).

## Kurulum

**Gereksinimler**: DSH 0.2.x (Desktop veya `dsh web`). Eklentinin üçüncü taraf çalışma zamanı bağımlılığı yoktur ve Node araç zinciri gerektirmez.

npm'de yayımlandı: [`@laraveladmin/dsh-stay-awake@0.16.0`](https://www.npmjs.com/package/@laraveladmin/dsh-stay-awake)

### Seçenek 1 — npm'den kurulum (önerilir)

Bunu bir DSH oturumunda çalıştırın:

```text
plugin_manager action: install_bundle target: @laraveladmin/dsh-stay-awake
```

Ardından **oturum sayfasını yeniden yükleyin** (macOS'ta `Cmd + R`, Windows'ta `Ctrl + R`); giriş alanı durum çubuğunda `☾ Uyanık kal · …` göstergesi belirir.

### Seçenek 2 — Discover'dan kurulum (kendi barındırılan dizin)

DSH herhangi bir dizin kaynağıyla gelmez. Bu npm paketinin yayımladığı dizin dosyasını ekleyin, eklenti **Discover** içinde görünür:

1. **Eklentiler** → **Daha fazla** → **Deneysel eklentiler** yolunu açın ve **Özel eklenti dizinleri** seçeneğini açın.
2. **Discover** → **Dizin kaynağı ekle** yolunu açın ve şunu yapıştırın:

   ```text
   https://raw.githubusercontent.com/laraveladmin-cn/dsh-stay-awake/main/market/index.json
   ```

3. "Stay awake" veya `dsh-stay-awake` araması yapın ve bir sürüm kurun.

> Dizin, plugin-market format 1 biçiminde bir belgedir; her sürümle güncellenir ve DSH'nin kendi doğrulayıcısıyla doğrulanır.
> Alternatif: jsDelivr `https://cdn.jsdelivr.net/npm/@laraveladmin/dsh-stay-awake/market/index.json` (yeni bir sürümü göstermeden önce önbelleği temizlenmelidir);
> veya sürüme sabitlenmiş ayna adresi: `https://registry.npmmirror.com/@laraveladmin/dsh-stay-awake/0.16.0/files/market/index.json`

### Seçenek 3 — DSH arayüzünden kurulum (yerel kaynak dizini)

Kodu değiştirmek istediğinizde veya npm kullanmayı tercih etmediğinizde bunu kullanın:

1. Depoyu klonlayın:

   ```bash
   git clone https://gitee.com/laravel-admin/dsh-stay-awake.git
   ```

2. DSH'yi açın ve **Eklentiler** bölümüne gidin.
3. **Eklenti ekle**yi seçin ve klonlanan dizini (`package.json` içeren dizin) gösterin.
4. Kurulumdan sonra **oturum sayfasını yeniden yükleyin** (macOS'ta `Cmd + R`, Windows'ta `Ctrl + R`).

### Seçenek 4 — kurulumu ajana yaptırın

Bunu DSH'deki ajana gönderin:

> @laraveladmin/dsh-stay-awake paketini mevcut DSH profiline kur (veya https://gitee.com/laravel-admin/dsh-stay-awake adresinden klonlayıp kur).

### Kurulum sonrası kontroller

| Kontrol | Beklenen |
|---|---|
| Giriş alanı durum çubuğu | "Uyanık kal" göstergesi görünür |
| Eklentiler sayfası | Başlığı ve açıklaması arayüz dilini izleyen bir "Uyanık kal" satırı |
| macOS kilidi | Bir oturum çalışırken `pmset -g assertions \| grep caffeinate` bir kayıt gösterir |
| Boşta bırakma | Oturum bittikten yaklaşık 30 saniye sonra aynı komut hiçbir şey yazdırmaz |

## Güncelleme

Eklentinin nasıl güncelleneceği kurulum şekline bağlıdır:

| Kurulum kaynağı | Güncelleme yolu |
|---|---|
| **npm / eklenti yöneticisi** (önerilir) | **Eklentiler** sayfasını açın: araç çubuğu güncellenebilir eklentileri bildirir ve kart **Güncelleme var** gösterir. Onaylayın; DSH'nin `pluginManager.updateBundle` işlevi hedefin var olduğunu, bir paket ilan ettiğini ve çalışan DSH sürümünü kabul ettiğini doğrular, başarısızlıkta geri alır. HMR olmayan profiller yeniden başlatma ister |
| **Discover (dizin kaynağı)** | Dizin yeni bir sürüm listelediğinde giriş ikisini de gösterir; yeni sürümü kurmak onu günceller |
| **Bir Git spec'i** | Yeni bir commit'e güncelleyin (DSH yalnızca tam commit'e sabitlenmiş Git hedeflerini kabul eder) |
| **Yerel dizin (`link:`)** | Sürümleme yok: `git pull` yapın, eklenti anında yeniden yüklenir; istemde bulunursa yeniden başlatın |

Bilmeniz gerekenler:

- **Ayarlar korunur**: güncelleme yalnızca paketi değiştirir; `cordis.patch.yml` yapılandırması ve eklentinin durum dosyası (`~/.dsh/plugin-data/dsh-stay-awake/state.json`) saklanır.
- **Güncellemeler tam sürüm olarak kaydedilir**: DSH kurulu sürümü tam olarak yazar, yani `latest` izlemez; bir sonraki sürüm yine elle güncelleme gerektirir.
- **Eklenti güncellemeleri asla kendi kontrol etmez** — bilinçli bir tercihtir, ağ erişimi vaat etmez. Güncelleme algılama DSH eklenti yöneticisine aittir.
- Geçerli sürüm: açılır panelin alt bilgisi `vX.Y.Z` gösterir; `npm view @laraveladmin/dsh-stay-awake version` en son yayımlanan sürümü gösterir.

## Yapılandırma

Profilin `cordis.patch.yml` dosyasında satırı id ile geçersiz kılın:

```yaml
- id: stay-awake
  name: '@laraveladmin/dsh-stay-awake'
  config:
    enabled: true                # ana anahtar
    scope: system                # system = ekran uykusuna izin ver; display = ekranı da açık tut
    releaseDelayMs: 30000        # ms cinsinden bırakma gecikmesi, 0 = hemen bırak
    maxHoldHours: 8              # saat cinsinden tutma sınırı, 0 = sınır yok
    includeBackgroundJobs: true  # arka plan işlerini say
    includeMaintenance: true     # elle /compact bakımını say
    reconcileSeconds: 60         # mutabakat aralığı, 0 = devre dışı
    maxMaintenanceMinutes: 120   # bir bakım aralığının açık kalabileceği en uzun süre
    caffeinatePath: /usr/bin/caffeinate   # yalnızca macOS, gelişmiş geçersiz kılma
    sound: true                  # sesler ana anahtarı (panel anahtarı)
    soundOnError: true           # başarısızlıklar için farklı ses
    soundMinSeconds: 0          # bu sürenin altında sessiz kal, 0 = her zaman çal
    soundOnlyUserTasks: true     # otonom turları yoksay
    soundOnQuestion: true        # soru/onay beklerken çal (ayrı anahtar yok)
    questionSound: ''            # özel "sıra sizde" ses dosyası (mutlak yol)
    questionRepeatSeconds: 20    # yanıtlanmazken ipucunu yinele, 0 = bir kez
    questionRepeatMaxMinutes: 10 # en uzun yineleme penceresi
    language: null               # arayüz dili geçersiz kılması, null = DSH'yi izle
    supportChannels:             # panelin Destekle görünümü için bağış kanalları
      - { id: alipay, image: https://www.laraveladmin.cn/dist/img/alipay.jpg }
      - { id: wechat, image: https://www.laraveladmin.cn/dist/img/wxpay-2026.jpg }
      # her kanal isteğe bağlı fallbackImages tanımlayabilir: ana görsel yüklenemezse sırayla yedek görseller denenir (README'nin altında açıklanmıştır)
    questionPollMs: 1500         # bekleyen insan girdisinin kontrol sıklığı
    soundVolume: 1               # 0-3, macOS/Linux
    successSound: ''             # özel tamamlanma dosyası (mutlak yol)
    errorSound: ''               # özel başarısızlık dosyası
    autoResume: true             # yeniden bağlanınca yeniden dene (panel anahtarı)
    autoResumeCodes: [TRANSPORT, TIMEOUT]   # tetikleyen hata kodları
    autoResumeProbeHost: api.deepseek.com   # sonda hedefi (TCP, veri gönderilmez)
    autoResumeProbePort: 443
    autoResumeProbeIntervalMs: 15000        # sonda aralığı
    autoResumeWindowMinutes: 60             # bir başarısızlığın yeniden denenebilir kaldığı süre
    autoResumeMaxAttempts: 3                # başarısızlık başına otomatik deneme
    cost:                       # maliyet istatistikleri (paneldeki anahtar/para birimi state.json'a yazılır)
      enabled: true             # ana anahtar; kapalıyken iki arayüz de gizlenir ve fiyat güncellemeleri durur
      currency: CNY             # CNY / TWD / HKD / USD / EUR / GBP / JPY / KRW / INR / IDR / THB / VND / RUB / TRY / PLN / SAR / AED / BRL
      decimals: 4               # en fazla ondalık basamak
      timezone: Asia/Shanghai   # yoğun/yoğun olmayan ve "bugün" için saat dilimi
      workdayRule: legal        # legal = resmî iş günleri (telafi hafta sonları dahil); official = Pzt-Cum eksi tatiller; weekday = yalnız hafta sonu
      includeMaintenance: true  # /compact sırasındaki kullanımı say
      subagents: aggregate      # aggregate = oluşturan tura ekle ve böl; self-only = yalnız ana ajan
      pricingUpdate:
        mode: auto              # auto = günlük güncelle; off = yalnız önbellek/gömülü fiyatlar
        intervalHours: 24       # en az güncelleme aralığı
      pricing:
        unknownModel: unpriced  # fiyatı olmayan modeller — gösterir; token'lar yine sayılır
        file: ''                # isteğe bağlı: otomatik kaynakları geçersiz kılan yerel fiyat JSON'u
        models: []              # isteğe bağlı: satır içi fiyat kuralları (match + birim fiyat/kademe/çarpan)
```

Geçersiz değerler bir uyarıyla varsayılanlarına döner; kötü bir yapılandırma yüklemeyi asla engellemez.

## Kullanım

**Gündelik kullanımda hiçbir şey yapmazsınız** — eklenti kendi karar verir. Bilinmeye değer tek elle işlemler şunlardır.

### Durumu kontrol edin

- Etiket şunlardan birini okur: Tutuyor, Tutmuyor, Bırakılıyor, Hata, Bilinmiyor.
- Açmak için tıklayın: etkin kaynaklar (oturumlar / bakım / arka plan işleri), kapsam, arka uç, tutma süresi, hata nedeni ve sürümle birlikte ayarlar paneli açılır.

### Ayarlar paneli

Simgeye veya "Uyanık kal" etiketine tıklamak, **durum çubuğunun üstünde** bir panel açar; hazır gelen `activity` / `usage` açılır pencereleriyle aynı yüzeyi, köşe yarıçapını, gölgeyi ve tipografiyi kullanır:

| Kontrol | Etkisi |
|---|---|
| Etkin | Kapatmak kilidi hemen bırakır |
| Ekran uykusuna izin ver | Açık = yalnızca sistem uykusunu engelle; kapalı = ekranı da açık tut |
| Sesler | Bir görev bittiğinde, başarısız olduğunda veya yanıtınıza ihtiyaç duyduğunda tek ipucu; üç düğme her birini dinletir |
| Yeniden bağlanınca dene | Çevrimdışı başarısız olan turu ağ geri gelince yeniden dener (varsayılan açık) |
| Arayüz dili | DSH'yi izle veya eklentinin kendi dilini sabitle (19 dil, yerel ad ve geçerli dil) |
| Süre tut | 30 dk / 2 sa / 4 sa / 8 sa / Sürekli / iptal, geçici veya uzun tutmalar için |
| Durum bloğu | Etkin kaynaklar, kapsam, arka uç, tutma süresi, hata nedeni |
| Alt bilgi | Gelişmiş seçeneklerin yeri, Destekle (kalp), kaynak bağlantısı, sürüm |
| Destekle | Kalp bağış görünümünü açar: Alipay / WeChat Pay sekmeleri, gecikmeli yüklenen görseller, QR'ı **uygulama içinde** büyütmek için tıklayın (tarayıcıya atlamaz), ayrıca açık bir orijinali aç bağlantısı |

**Etkin** ve **ekran uykusuna izin ver** tercihleri `~/.dsh/plugin-data/dsh-stay-awake/state.json` içinde saklanır ve yeniden başlatmadan sonra da kalır; geri kalan her şey `cordis.patch.yml` içinde kalır (yama katmanı varsayılandır, panel onu geçersiz kılar). Kapatmak için `Esc` tuşuna basın veya dışına tıklayın.

### Yapılandırmayı değiştirin

Profilin `cordis.patch.yml` dosyasını yukarıda gösterildiği gibi düzenleyin; kaydetmek eklentiyi anında yeniden yükler. Etkili olmazsa DSH'yi yeniden başlatın.

### Geçici olarak kapatın

`enabled: false` yapın veya eklentiyi Eklentiler sayfasında devre dışı bırakın. İkisi de kilidi 30 saniyelik gecikmeyi beklemeden **hemen** bırakır.

### Kaldırma

Paketi Eklentiler sayfasından kaldırın; kilit de onunla bırakılır ve geride hiçbir süreç kalmaz.

## Doğrulama

Gösterge, giriş alanı durum çubuğunda, hazır gelen `activity` ve `usage` girişlerinden sonra yer alır. Şunlardan birini bildirir: Tutuyor, Tutmuyor, Bırakılıyor, Hata, Bilinmiyor (ana makineye ulaşılamıyor) veya kapalı. **Ayarlar panelini açmak için tıklayın.**

```bash
# macOS: çalışırken tam olarak bir kilit, boştayken çıktı yok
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

## Sınırlamalar

**Hiçbir kullanıcı alanı aracının engelleyemeyeceği şeyler**: kapak kapatma uykusu, elle uyku, kritik pil uykusu ve MDM ilkeleri. macOS'ta kapak kapalıyken yalnızca clamshell moduyla (güç ve harici ekran) çalışmaya devam eder. WSL içinde eklenti yalnızca dağıtımı engelleyebilir, Windows ana makinesini değil.

**Doğrulama kapsamı**: macOS, yazarın gerçek donanım kabul platformudur; durum bazında kanıtlar için [doğrulama kaydına](https://gitee.com/laravel-admin/dsh-stay-awake/blob/main/docs/VERIFICATION.md) (Çince) bakın. Windows ve Linux uygulamalar ve birim testleriyle gelir, ancak güç etkileri ilgili makinede doğrulanmalıdır. Bir sürüm notu "uygulandı"yı asla "doğrulandı" olarak sunmaz.

**Uyumluluk**: `package.json`, eklenti pazarının uyumluluk rozeti için kullandığı `engines.dsh: >=0.2.0` bildirimini yapar; daha eski DSH sürümleri reddedilir.

**Yerel yazmalar ve ağ**: tam olarak bir durum dosyası, `~/.dsh/plugin-data/dsh-stay-awake/state.json` (panel tercihleri). Sistem güç planlarını değiştirmez, ayrıcalık istemez, oturum içeriğini okumaz ve güncelleme kontrolü için ağı kullanmaz. Tek dışa dönük işlem, Yeniden bağlanınca yeniden dene etkinken yapılan **TCP erişilebilirlik sondasıdır** (varsayılan `api.deepseek.com:443`, yalnızca el sıkışma, veri yok); bu anahtarı kapatmak onu durdurur.

## Arayüz dili

Panelin son anahtar bölümü satırı olarak bir **Arayüz dili** seçicisi vardır:

- **DSH'yi izle** varsayılandır: eklenti DSH yerel ayarını izler ve seçenek geçerli olanı gösterir (`DSH'yi izle · 日本語`).
- Bir dil seçmek yalnızca bu eklenti için **geçersiz kılar** — DSH'nin geri kalanı kendi yerel ayarını korur. Seçim hemen uygulanır ve `~/.dsh/plugin-data/dsh-stay-awake/state.json` içinde saklanır, böylece yenilemelerden ve yeniden başlatmalardan sonra da kalır.
- Yeniden "DSH'yi izle" seçmek otomatik davranışı geri getirir.
- Her seçenek `native（current interface language）` biçiminde okunur; örneğin Türkçe arayüzde `English（İngilizce）`, İngilizce arayüzde `简体中文（Simplified Chinese）`; adlar `i18n/language-names.json` içinde yaşar (tam 19×19 tablo, hyperf-admin'in `common.locales` yapısıyla uyumlu ve Felemenkçe/Lehçe/Tayca ile genişletilmiş).
- Liste `i18n/<locale>.json` dosyalarından gelir ve **19 dil** içerir: Basitleştirilmiş ve Geleneksel Çince, İngilizce, Japonca, Korece, Almanca, İspanyolca, Fransızca, İtalyanca, Portekizce, Rusça, Felemenkçe, Lehçe, Türkçe, Tayca, Hintçe, Endonezce, Vietnamca ve Arapça.
- `zh-CN / zh-Hans → Simplified`, `zh-TW / zh-HK → Traditional`, diğer yerel ayarlar dil önekiyle eşleşir, bilinmeyenler İngilizceye döner.
- Metin yönü **etkin** dili izler: Arapçaya geçersiz kılmak, DSH'nin geri kalanı LTR kalsa bile paneli RTL'ye çevirir.

## Uluslararasılaştırma

- Arayüz **19 dil** içerir: Basitleştirilmiş ve Geleneksel Çince, İngilizce, Japonca, Korece, Almanca, İspanyolca, Fransızca, İtalyanca, Portekizce, Rusça, Felemenkçe, Lehçe, Türkçe, Tayca, Hintçe, Endonezce, Vietnamca ve Arapça.
- Eklenti kendi dilini yönetir (yukarıdaki Arayüz dili bölümüne bakın): varsayılan olarak DSH yerel ayarını izler ve panel bir geçersiz kılma sabitleyebilir. Artık DSH'nin genel menüsüne dil eklemez veya paylaşılan sözlükler kaydetmez, böylece GUI'de başka hiçbir şey değişmez.
- Çeviriler `i18n/<locale>.json` içinde yaşar; `npm run i18n` gömülü sözlükleri üretir ve testler aynı anahtar kümesini, boş değer olmamasını, Latin alfabeli yerel ayarlarda CJK kalıntısı bulunmamasını ve üretilen paketin kaynaklarla eşleşmesini zorunlu kılar.
- **Arapça sağdan soldadır** (`dir="rtl"`, mantıksal hizalama, panel tetikleyicinin sağ kenarından büyür); `v0.6.1` gibi Latin parçacıkları `dir="auto"` ile kendi yönlerini korur.
- **Çeviriler yapay zekâ tarafından üretilmiş ilk taslaklardır**, ana dili konuşanlarca incelenmemiştir; ilgili `i18n/<locale>.json` dosyasına PR (ardından `npm run i18n`) ile düzeltmeler memnuniyetle karşılanır.

## Geliştirme

```bash
node --test test/*.test.js              # 134 birim, bağlantı ve i18n testi; DSH çalışma zamanı gerekmez
node --test test/integration/*.test.js  # macOS entegrasyon testleri (gerçek caffeinate + çekirdek kaydı)
```

Yerleşim:

```
index.js          ana makine girişi: olay bağlama, mutabakat, rota, yaşam döngüsü
client.js         tarayıcı yarısı: gösterge, panel ve destek görünümü (derleme 19 sözlük gömer)
lib/config.js     yapılandırma doğrulama ve varsayılanlar
lib/activity.js   etkinlik defteri (saf veri yapısı)
lib/controller.js kilit durum makinesi (enjekte edilebilir saat ve güç)
lib/platform.js   platform başına komut üretimi (saf fonksiyonlar)
lib/power.js      kilit süreci yaşam döngüsü
lib/resume.js     ağ hatası yeniden deneme uygunluğu (conversationContinuation'ı yansıtır)
lib/probe.js      TCP erişilebilirlik sondası
lib/auto-resume.js ağ döndükten sonra yeniden deneme zamanlayıcısı
lib/server.js     aynı kaynaklı durum rotası
i18n/             çeviri kaynakları (yerel ayar başına bir JSON + bir ad tablosu)
scripts/build-i18n.mjs  gömülü sözlükleri ve locale/<locale>.json üretir
docs/DETAIL*.md   eklenti ayrıntı sayfası belgeleri (indicator + panel + detail)
docs/images/detail.en.svg  eklenti ayrıntı sayfası önizlemesi
docs/REQUIREMENTS.md  gereksinimler ve kabul ölçütleri
docs/VERIFICATION.md  gerçek makine doğrulama kaydı ve bilinen açıklar
test/             birim ve bağlantı testleri
test/integration/ entegrasyon testleri (macOS)
```

## Yayınlama (bakımcılar)

```bash
npm login --registry https://registry.npmjs.org   # @laraveladmin kapsam erişimi gerektirir
npm publish                                        # package.json publishConfig'i ayarlar: public + npmjs kayıt defteri
```

`npm pack --dry-run` paket içeriğini gösterir (yaklaşık 20 dosya, testler hariç).

## Tartışmaya katılın

Sorularınız, geri bildiriminiz veya DSH eklentileri hakkında sohbet etmek ister misiniz? LaravelAdmin QQ grubuna katılın: **391528810**.

<img src="https://cdn.jsdelivr.net/gh/laraveladmin-cn/dsh-stay-awake@main/docs/images/qq-group.png" width="320" alt="LaravelAdmin QQ grup QR kodu">

## Projeyi destekle

Stay awake işinize yaradıysa yazara bir kahve ısmarlayabilirsiniz. Bağışlar tamamen isteğe bağlıdır ve **lisansı, özellikleri veya güncelleme sıklığını asla değiştirmez**, hiçbir şeyin kilidini açmaz.

<p align="center">
  <a href="https://www.laraveladmin.cn/dist/img/alipay.jpg"><img src="https://www.laraveladmin.cn/dist/img/alipay.jpg" width="200" alt="Alipay bağış QR kodu"></a>
  <a href="https://www.laraveladmin.cn/dist/img/wxpay-2026.jpg"><img src="https://www.laraveladmin.cn/dist/img/wxpay-2026.jpg" width="200" alt="WeChat Pay bağış QR kodu"></a>
</p>

> Panelde aynı giriş vardır (alt bilgideki kalp simgesi → Destekle); görseller yalnızca o görünüm açıldığında yüklenir. Bir ödeme kanalı eklemek `cordis.patch.yml` içindeki `supportChannels` altında tek satırdır (`id` / `image`, isteğe bağlı `label` ve `url`); sekme metni `support.channel.<id>` üzerinden okunur ve `label` veya `id` değerine döner.

## Lisans

[MIT](https://gitee.com/laravel-admin/dsh-stay-awake/blob/main/LICENSE) lisansı altında yayımlanmıştır: telif hakkı ve izin bildirimi korunduğu sürece özgürce kullanın, değiştirin, yeniden dağıtın ve satın.
