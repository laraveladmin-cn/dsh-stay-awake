# Tetap bangun · 守夜

**Plugin DeepSeek Harness yang menjaga mesin tetap bangun hanya selama ada pekerjaan tanpa pengawasan yang masih berjalan, lalu melepasnya secara otomatis.**

[简体中文](../README.md) · [繁體中文](zh-Hant.md) · [English](en.md) · [العربية](ar.md) · [Deutsch](de.md) · [Español](es.md) · [Français](fr.md) · [हिन्दी](hi.md) · **Bahasa Indonesia** · [Italiano](it.md) · [日本語](ja.md) · [한국어](ko.md) · [Nederlands](nl.md) · [Polski](pl.md) · [Português](pt.md) · [Русский](ru.md) · [ไทย](th.md) · [Türkçe](tr.md) · [Tiếng Việt](vi.md)

*Terjemahan berbantuan mesin; README bahasa Mandarin adalah acuan utama.*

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

## Mengapa ini ada

Tugas DSH yang panjang mati diam-diam saat mesin tidur karena idle: proses ditangguhkan, stream terputus, permintaan model kehabisan waktu, dan build latar belakang berhenti di tengah jalan. Sistem operasi tidak bisa tahu bahwa pekerjaannya masih hidup — **Stay Awake** bisa. Plugin ini menahan asersi daya sistem selama pekerjaan berjalan dan melepasnya saat tidak ada pekerjaan, jadi Anda tidak perlu ingat untuk menyalakan atau mematikannya.

## Apa yang dihitung sebagai pekerjaan

Sebagian besar plugin yang ada menyamakan "tugas" dengan "sesi dalam status berjalan". DSH setidaknya punya tiga keadaan di mana **sesi tidak berjalan tetapi pekerjaan berlanjut**:

| Sumber | Sinyal | Mengapa perlu penanganan sendiri |
|---|---|---|
| Giliran agen yang berjalan | `agent/status` + `ctx.agents.list()` | Jalur utama: output streaming dan eksekusi tool |
| Tugas latar belakang | `ctx.jobs` plus peristiwa tahan lama `job/registered` / `job/settled` | `run_in_background` tetap berjalan setelah agen idle |
| Pemeliharaan | peristiwa sesi `compaction/start` → `compaction/end` | `Agent.status` melaporkan idle selama `/compact` manual |

Aturannya adalah fungsi murni: `wanted = enabled && (agents + maintenance + jobs > 0)`. Tepat satu asersi daya sistem ditahan di seluruh proses.

## Suara

Tiga momen masing-masing mendapat satu isyarat, diputar di mesin yang menjalankan host DSH — isyarat itu sampai kepada Anda bahkan saat jendela diperkecil.

- **Selesai**: satu denting per segmen kerja (dari pekerjaan mulai hingga semuanya selesai), termasuk tugas latar belakang dan beberapa sesi. `Glass` secara default.
- **Anda menekan stop**: senyap. Anda sedang di keyboard, dan denting "selesai" akan menjadi kebohongan.
- **Tujuan / pekerjaan otonom**: penyelesaian tahap tetap senyap; seluruh tujuan berbunyi sekali saat dilepas; pertanyaan atau persetujuan di tengahnya tetap berbunyi.
- **Gagal**: hanya saat giliran **benar-benar galat** (`error`). Stop yang Anda tekan, persetujuan yang ditolak, subagent yang dihentikan induknya, `max-tokens` atau `forked` tidak dihitung; saat satu segmen kerja berisi beberapa giliran, **giliran sesi biasa terakhir** yang menentukan, jadi giliran yang berhasil setelah dicoba ulang tidak lagi membunyikan isyarat gagal.
- **Giliran Anda**: agen mengajukan pertanyaan (`ask_user_question`) atau panggilan tool menunggu persetujuan — langsung berbunyi, `Ping` secara default. Ini satu-satunya isyarat yang bisa berbunyi saat giliran masih terbuka; tanpanya agen akan menunggu Anda dalam senyap. Isyarat ini dideteksi dengan membaca `sessionState.pendingInput` milik Host setiap 1,5 detik (lokal, tanpa jaringan). Satu isyarat pendek mudah terlewat, jadi **isyarat ini berulang setiap 20 detik sampai Anda menjawab** (maksimal 10 menit) dan berhenti begitu pertanyaan dijawab.
- Segmen yang lebih pendek dari 20 detik tetap senyap; giliran otonom tujuan/terjadwal tetap senyap (pertanyaan dan persetujuan tetap berbunyi).
- Sakelar utama **Suara** di panel mencakup ketiganya; tiga tombol kecil (Selesai / Galat / Peringatan) menguji tiap isyarat.
- Berkas suara, volume, durasi minimum, dan apakah pertanyaan berbunyi ada di `cordis.patch.yml`.

## Coba lagi setelah tersambung kembali

Menutup tutup laptop menjatuhkan koneksi di tengah giliran yang berjalan: DSH mencoba ulang `TRANSPORT` / `TIMEOUT` lima kali dengan backoff, lalu berhenti dan menunggu Anda menekan Retry. Fitur ini **menekan tombol itu untuk Anda begitu jaringan kembali**.

- **Pemicu**: giliran berakhir dengan kegagalan kelas jaringan (default `TRANSPORT` / `TIMEOUT`) setelah Anda mengirim input dan permintaan model benar-benar dicoba. Pembatalan pengguna, penantian persetujuan, batas laju, dan galat server tidak pernah memicunya.
- **Kapan aktif**: setiap 15 detik plugin melakukan **probe koneksi TCP** ke `api.deepseek.com:443` — hanya handshake, tanpa data permintaan, tanpa membaca konten sesi. Percobaan ulang terjadi pada probe pertama yang berhasil. Timer ditangguhkan saat host tidur, jadi setelah bangun ia cukup terus menunggu sampai Wi-Fi benar-benar aktif.
- **Cara mencoba ulang**: persis seperti tombol Retry — **pesan `retry` kosong** menjalankan ulang langkah yang gagal. Tidak ada teks yang disuntikkan ke percakapan dan panggilan tool yang selesai tidak diputar ulang.
- **Anggaran**: paling banyak **3** percobaan ulang otomatis per kegagalan, berlaku **60 menit**. Pesan yang Anda kirim sendiri, atau giliran sukses berikutnya, mereset anggaran. Sesi subagent dibiarkan (induknya yang memiliki kegagalan).
- **Mati berarti mati**: mematikan sakelar panel langsung membersihkan antrean; mulai ulang host tidak menyimpan percobaan ulang yang tertunda.
- **Ketergantungan**: membutuhkan layanan `sessionController` DSH (tersedia di Desktop dan Web). Tanpanya fitur ini menurun diam-diam — penjagaan tetap bangun dan suara tetap berfungsi.

## Statistik biaya

Menampilkan di dalam percakapan berapa biaya setiap permintaan model. Perhitungan dilakukan lokal dari event `usage` yang sudah dipancarkan host; prompt dan balasan tidak dibaca.

![Cost statistics schematic](../images/cost.en.svg)

- **Per giliran**: nominal giliran (mis. `¥0.0123`) tampil di bilah aksi di bawah balasan, di kanan penggunaan, bukan di baris terpisah. Biaya subagen digabungkan ke giliran pembuat dan dipecah di detail menjadi `utama / sub / total`.
- **Total sesi**: pil biaya di samping `activity` / `usage` di bawah kotak input menampilkan total sesi (termasuk pohon subagen); popover-nya memakai tampilan yang sama dengan panel lain.
- **Nominal adalah pintu masuknya**: arahkan kursor 200 ms untuk melihat subtotal (input meleset / kena / tulis cache / output, puncak / luar puncak, permintaan); klik untuk membuka detail per permintaan dan aturan perhitungan — model, waktu, empat keranjang token, harga satuan, pengali, dan nominal akhir. Tidak ada tombol "klik untuk memperluas".
- **Aturan penagihan**: setiap permintaan dihitung dengan snapshot harga/kurs saat itu, sehingga perubahan harga berikutnya tidak menulis ulang riwayat. Mendukung tingkatan, biaya per permintaan, pengali, CNY/USD, serta baca/tulis cache; secara internal dijumlahkan dalam bilangan bulat 1e-6 CNY dan ditampilkan 4 desimal (di bawah `0.0001` muncul `<0.0001`). Puncak/luar puncak DeepSeek mengikuti **hari kerja resmi Tiongkok (termasuk akhir pekan pengganti)**: puncak 09:00–12:00 dan 14:00–18:00 Waktu Beijing, luar puncak setengah harga; `workdayRule` dapat diganti ke `official` atau `weekday`.
- **Harga / kurs / kalender diperbarui otomatis**: setiap hari plugin menyusun sumber publik — halaman harga resmi DeepSeek (Markdown), XML kurs referensi ECB, dan pemberitahuan hari libur gov.cn. Jika sumber resmi tidak tersedia, ia beralih ke sumber komunitas (LiteLLM, holiday-cn) dan menandai sumbernya di panel; saat gagal, cache terakhir yang baik dipertahankan dan data bawaan 2025–2027 menjadi cadangan terakhir, jadi **tidak perlu memelihara JSON harga secara manual**. Data terbaru disimpan di `pricing-cache.json`, sehingga mulai ulang langsung berfungsi.
- **Model pihak ketiga**: aturan dicocokkan dengan provider/model setiap permintaan (`assistant/message.source`). Model umum tersedia sebagai list price dari sumber komunitas; markup gateway atau harga privat dapat ditimpa lewat `cost.pricing.models` / `cost.pricing.file`; mengganti model di tengah sesi membuat giliran lama tetap memakai aturan lamanya.
- **Sakelar dan mata uang**: panel biaya hanya-baca. Semua preferensi — sakelar "Statistik biaya", mata uang global (CNY / TWD / HKD / USD / EUR / GBP / JPY / KRW / INR / IDR / THB / VND / RUB / TRY / PLN / SAR / AED / BRL) dan perlakuan subagen — diubah di panel pengaturan Stay Awake dan disimpan di `state.json`; menonaktifkan menyembunyikan kedua UI dan menghentikan pembaruan harga. Saat sakelar utama mati, statistik biaya juga disembunyikan (preferensi tetap disimpan).
- **Model tanpa harga**: token tetap dihitung dan nominal menampilkan `—` beserta petunjuk konfigurasi; harga model lain tidak pernah disubstitusikan diam-diam.
- **Privasi**: hanya nama model dan pemakaian token dari event host yang dibaca; prompt dan balasan tidak pernah disentuh dan tidak ada data percakapan yang dikirim ke pihak ketiga.

## Perilaku

- **Debounce pelepasan** (30 dtk): berakhirnya item kerja terakhir tidak langsung melepas; giliran baru di dalam jendela itu membatalkannya.
- **Batas penahanan** (8 jam): asersi dibangun ulang, bukan ditinggalkan, sehingga tugas sepanjang hari tidak terpengaruh.
- **Keamanan crash**: asersi terikat ke proses host DSH — `caffeinate -w <pid>` di macOS, EOF stdin di Windows, watchdog host di Linux. Crash host tidak akan pernah menahan mesin tetap bangun selamanya.
- **Tangga percobaan ulang**: keluarnya asersi yang tak terduga dicoba ulang dengan backoff 1s → 60s, tidak pernah menyerah, dan mencatat log sekali per putaran kegagalan.
- **Rekonsiliasi**: setiap 60 detik registri langsung mengoreksi status, mencakup peristiwa yang terlewat dan muat ulang plugin.

## Tangkapan layar

Skema di atas dihasilkan per bahasa. Tangkapan panel yang sedang berjalan ada di [README bahasa Mandarin](../README.md#效果预览), karena GUI hanya ditangkap dalam bahasa Mandarin.

## Antarmuka

**Indikator bilah status composer** (di bawah input, setelah entri `activity` dan `usage` bawaan):

![Indikator bilah status](../images/indicator.id.svg)

**Panel pengaturan** (klik indikator):

![Panel pengaturan](../images/panel.id.svg)

> Ini adalah **skema** yang digambar dari tata letak sebenarnya; palet mengikuti tema DSH aktif dan teks serta kontrolnya cocok dengan implementasi. Tangkapan layar nyata harus diambil dari GUI yang berjalan dan belum disertakan.
>
> Halaman plugin DSH menampilkan `docs/images/detail.en.svg` (pratinjau fitur tanpa teks; `meta.detail` menunjuk ke `docs/DETAIL*.md`).

## Instalasi

**Persyaratan**: DSH 0.2.x (Desktop atau `dsh web`). Plugin tidak memiliki dependensi runtime pihak ketiga dan tidak memerlukan toolchain Node.

Diterbitkan di npm: [`@laraveladmin/dsh-stay-awake@0.16.0`](https://www.npmjs.com/package/@laraveladmin/dsh-stay-awake)

### Opsi 1 — instal dari npm (disarankan)

Jalankan ini di sesi DSH:

```text
plugin_manager action: install_bundle target: @laraveladmin/dsh-stay-awake
```

Lalu **muat ulang halaman sesi** (`Cmd + R` di macOS, `Ctrl + R` di Windows); indikator `☾ Tetap bangun · …` muncul di bilah status composer.

### Opsi 2 — instal dari Discover (sumber indeks mandiri)

DSH tidak menyertakan sumber indeks apa pun. Tambahkan berkas indeks yang diterbitkan paket npm ini dan plugin muncul di **Discover**:

1. Buka **Plugin** → **Lainnya** → **Plugin eksperimental** dan aktifkan **Indeks plugin kustom**.
2. Buka **Discover** → **Tambahkan sumber indeks** dan tempel:

   ```text
   https://raw.githubusercontent.com/laraveladmin-cn/dsh-stay-awake/main/market/index.json
   ```

3. Cari "Stay awake" atau `dsh-stay-awake` dan pasang sebuah versi.

> Indeks adalah dokumen plugin-market format 1, diperbarui setiap rilis dan divalidasi dengan validator milik DSH.
> Alternatif: jsDelivr `https://cdn.jsdelivr.net/npm/@laraveladmin/dsh-stay-awake/market/index.json` (cache-nya harus dibersihkan sebelum menampilkan rilis baru);
> atau URL mirror yang dipatok versi: `https://registry.npmmirror.com/@laraveladmin/dsh-stay-awake/0.16.0/files/market/index.json`

### Opsi 3 — instal dari UI DSH (direktori sumber lokal)

Gunakan ini saat Anda ingin mengubah kode atau lebih memilih tidak memakai npm:

1. Kloning repositori:

   ```bash
   git clone https://gitee.com/laravel-admin/dsh-stay-awake.git
   ```

2. Buka DSH dan masuk ke **Plugin**.
3. Pilih **Tambahkan plugin** dan pilih direktori hasil kloning (yang berisi `package.json`).
4. Setelah instalasi, **muat ulang halaman sesi** (`Cmd + R` di macOS, `Ctrl + R` di Windows).

### Opsi 4 — minta agen memasangnya

Kirim ini ke agen di DSH:

> Pasang @laraveladmin/dsh-stay-awake ke profil DSH saat ini (atau kloning https://gitee.com/laravel-admin/dsh-stay-awake lalu pasang).

### Pemeriksaan pasca-instal

| Pemeriksaan | Yang diharapkan |
|---|---|
| Bilah status composer | Indikator "Tetap bangun" muncul |
| Halaman Plugin | Baris "Tetap bangun" yang judul dan deskripsinya mengikuti bahasa UI |
| Asersi macOS | `pmset -g assertions \| grep caffeinate` menampilkan entri saat sesi berjalan |
| Pelepasan saat idle | Sekitar 30 detik setelah sesi berakhir, perintah yang sama tidak mencetak apa pun |

## Pembaruan

Cara plugin diperbarui bergantung pada cara pemasangannya:

| Dipasang dari | Cara memperbarui |
|---|---|
| **npm / manajer plugin** (disarankan) | Buka **Plugin**: bilah alat melaporkan plugin yang dapat diperbarui dan kartu menampilkan **Pembaruan tersedia**. Konfirmasi; `pluginManager.updateBundle` DSH memverifikasi target ada, mendeklarasikan bundel, dan menerima versi DSH yang berjalan, serta melakukan rollback jika gagal. Profil tanpa HMR meminta mulai ulang |
| **Discover (sumber indeks)** | Begitu indeks mencantumkan versi yang lebih baru, entri menampilkan keduanya; memasang versi baru akan memperbaruinya |
| **Spec Git** | Perbarui ke commit baru (DSH hanya menerima target Git yang dipatok ke commit penuh) |
| **Direktori lokal (`link:`)** | Tanpa versi: `git pull`, plugin dimuat ulang panas; mulai ulang jika diminta |

Yang perlu diketahui:

- **Pengaturan tetap bertahan**: pembaruan hanya mengganti paket; konfigurasi `cordis.patch.yml` dan berkas status plugin (`~/.dsh/plugin-data/dsh-stay-awake/state.json`) dipertahankan.
- **Pembaruan disimpan sebagai versi persis**: DSH menulis versi terpasang secara persis, jadi tidak mengikuti `latest`; rilis berikutnya memerlukan pembaruan manual lagi.
- **Plugin tidak pernah memeriksa pembaruan sendiri** — disengaja, plugin ini tidak menjanjikan akses jaringan. Deteksi pembaruan milik manajer plugin DSH.
- Versi saat ini: footer popover menampilkan `vX.Y.Z`; `npm view @laraveladmin/dsh-stay-awake version` menampilkan versi terbaru yang diterbitkan.

## Konfigurasi

Timpa baris berdasarkan id di `cordis.patch.yml` profil:

```yaml
- id: stay-awake
  name: '@laraveladmin/dsh-stay-awake'
  config:
    enabled: true                # sakelar utama
    scope: system                # system = izinkan layar tidur; display = jaga layar tetap menyala juga
    releaseDelayMs: 30000        # debounce pelepasan dalam ms, 0 = langsung lepas
    maxHoldHours: 8              # batas penahanan dalam jam, 0 = tanpa batas
    includeBackgroundJobs: true  # hitung tugas latar belakang
    includeMaintenance: true     # hitung pemeliharaan /compact manual
    reconcileSeconds: 60         # interval rekonsiliasi, 0 = nonaktif
    maxMaintenanceMinutes: 120   # paling lama rentang pemeliharaan boleh terbuka
    caffeinatePath: /usr/bin/caffeinate   # hanya macOS, penimpaan lanjutan
    sound: true                  # sakelar utama suara (sakelar panel)
    soundOnError: true           # suara berbeda untuk kegagalan
    soundMinSeconds: 0          # senyap di bawah durasi ini, 0 = selalu
    soundOnlyUserTasks: true     # abaikan putaran otonom
    soundOnQuestion: true        # bunyi saat pertanyaan/persetujuan menunggu (tanpa sakelar terpisah)
    questionSound: ''            # berkas suara "giliran Anda" khusus (jalur absolut)
    questionRepeatSeconds: 20    # ulangi isyarat selama belum dijawab, 0 = sekali
    questionRepeatMaxMinutes: 10 # jendela pengulangan terpanjang
    language: null               # penimpaan bahasa antarmuka, null = ikuti DSH
    supportChannels:             # kanal donasi untuk tampilan Dukung di panel
      - { id: alipay, image: https://www.laraveladmin.cn/dist/img/alipay.jpg }
      - { id: wechat, image: https://www.laraveladmin.cn/dist/img/wxpay-2026.jpg }
      # setiap kanal dapat memberikan fallbackImages opsional: gambar cermin dicoba berurutan jika gambar utama gagal dimuat (dijelaskan di bagian bawah README)
    questionPollMs: 1500         # seberapa sering input manusia yang tertunda diperiksa
    soundVolume: 1               # 0-3, macOS/Linux
    successSound: ''             # berkas penyelesaian khusus (jalur absolut)
    errorSound: ''               # berkas kegagalan khusus
    autoResume: true             # coba lagi setelah tersambung kembali (sakelar panel)
    autoResumeCodes: [TRANSPORT, TIMEOUT]   # kode kegagalan yang memicunya
    autoResumeProbeHost: api.deepseek.com   # target probe (TCP, tanpa data dikirim)
    autoResumeProbePort: 443
    autoResumeProbeIntervalMs: 15000        # interval probe
    autoResumeWindowMinutes: 60             # berapa lama kegagalan tetap dapat dicoba ulang
    autoResumeMaxAttempts: 3                # percobaan ulang otomatis per kegagalan
    cost:                       # statistik biaya (sakelar/mata uang di panel ditulis ke state.json)
      enabled: true             # sakelar utama; nonaktif menyembunyikan kedua UI dan menghentikan pembaruan harga
      currency: CNY             # CNY / TWD / HKD / USD / EUR / GBP / JPY / KRW / INR / IDR / THB / VND / RUB / TRY / PLN / SAR / AED / BRL
      decimals: 4               # maksimum digit desimal
      timezone: Asia/Shanghai   # zona waktu untuk puncak/luar puncak dan "hari ini"
      workdayRule: legal        # legal = hari kerja resmi termasuk akhir pekan pengganti; official = Sen-Jum dikurangi libur; weekday = hanya akhir pekan
      includeMaintenance: true  # hitung pemakaian selama /compact
      subagents: aggregate      # aggregate = gabungkan ke giliran pembuat dan pecah; self-only = hanya agen utama
      pricingUpdate:
        mode: auto              # auto = perbarui harian; off = hanya cache/harga bawaan
        intervalHours: 24       # interval pembaruan minimum
      pricing:
        unknownModel: unpriced  # model tanpa harga menampilkan —; token tetap dihitung
        file: ''                # opsional: JSON harga lokal yang menimpa sumber otomatis
        models: []              # opsional: aturan harga inline (match + harga satuan/tingkatan/pengali)
```

Nilai yang tidak valid kembali ke defaultnya dengan peringatan; konfigurasi yang buruk tidak pernah menghalangi pemuatan.

## Penggunaan

**Sehari-hari Anda tidak melakukan apa pun** — plugin memutuskan sendiri. Ini satu-satunya tindakan manual yang perlu diketahui.

### Periksa status

- Label membaca salah satu dari: Menahan, Tidak menahan, Melepas, Galat, Tidak diketahui.
- Klik untuk membuka panel pengaturan dengan sumber aktif (sesi / pemeliharaan / tugas latar belakang), cakupan, backend, durasi penahanan, alasan galat, dan versi.

### Panel pengaturan

Mengklik ikon atau label "Tetap bangun" membuka panel **di atas bilah status**, memakai permukaan, radius, bayangan, dan tipografi yang sama dengan popover `activity` / `usage` bawaan:

| Kontrol | Efek |
|---|---|
| Aktif | Mematikannya langsung melepas asersi |
| Izinkan tidur layar | Aktif = hanya mencegah tidur sistem; nonaktif = jaga layar tetap menyala juga |
| Suara | Satu isyarat saat tugas selesai, gagal, atau membutuhkan jawaban Anda; tiga tombol menguji masing-masing |
| Coba lagi setelah tersambung | Coba ulang giliran yang gagal offline begitu jaringan kembali (aktif secara default) |
| Bahasa antarmuka | Ikuti DSH atau patok bahasa plugin sendiri (19 bahasa, nama asli plus bahasa saat ini) |
| Tahan selama | 30 mnt / 2 j / 4 j / 8 j / Selalu / batal, untuk penahanan sementara atau lama |
| Blok status | Sumber aktif, cakupan, backend, durasi penahanan, alasan galat |
| Footer | Tempat opsi lanjutan, Dukung (hati), tautan sumber, versi |
| Dukung | Hati membuka tampilan donasi: tab Alipay / WeChat Pay, gambar dimuat lambat, klik QR untuk memperbesarnya **di dalam aplikasi** (tanpa lompat ke browser), plus tautan buka asli yang eksplisit |

Preferensi **Aktif** dan **izinkan tidur layar** disimpan di `~/.dsh/plugin-data/dsh-stay-awake/state.json` dan bertahan setelah mulai ulang; sisanya tetap di `cordis.patch.yml` (lapisan patch adalah default, panel menimpanya). Tekan `Esc` atau klik di luar untuk menutup.

### Ubah konfigurasi

Edit `cordis.patch.yml` profil seperti ditunjukkan di atas; menyimpan akan memuat ulang plugin. Jika tidak berlaku, mulai ulang DSH.

### Matikan untuk sementara

Setel `enabled: false`, atau nonaktifkan plugin di halaman Plugin. Keduanya melepas asersi **segera**, tanpa menunggu debounce 30 detik.

### Copot pemasangan

Hapus bundel dari halaman Plugin; asersi dilepas bersamanya dan tidak ada proses yang tertinggal.

## Verifikasi

Indikator berada di bilah status composer, setelah entri `activity` dan `usage` bawaan. Indikator melaporkan salah satu dari: Menahan, Tidak menahan, Melepas, Galat, Tidak diketahui (host tidak terjangkau), atau mati. **Klik untuk membuka panel pengaturan.**

```bash
# macOS: tepat satu asersi saat bekerja, tanpa keluaran saat idle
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

## Batasan

**Yang tidak dapat dicegah oleh alat ruang pengguna mana pun**: tidur saat tutup ditutup, tidur manual, tidur baterai kritis, dan kebijakan MDM. Di macOS, tutup yang ditutup hanya tetap berjalan lewat mode clamshell (daya plus layar eksternal). Di dalam WSL plugin hanya dapat menghambat distribusi, bukan host Windows.

**Cakupan verifikasi**: macOS adalah platform penerimaan perangkat keras nyata penulis; lihat [catatan verifikasi](https://gitee.com/laravel-admin/dsh-stay-awake/blob/main/docs/VERIFICATION.md) (bahasa Mandarin) untuk bukti per kasus. Windows dan Linux hadir dengan implementasi dan unit test, tetapi efek daya keduanya harus dikonfirmasi di mesin yang sesuai. Catatan rilis tidak akan pernah menyajikan "diimplementasikan" sebagai "terverifikasi".

**Kompatibilitas**: `package.json` mendeklarasikan `engines.dsh: >=0.2.0`, yang dipakai pasar plugin untuk lencana kompatibilitasnya; versi DSH yang lebih lama ditolak.

**Penulisan lokal dan jaringan**: tepat satu berkas status, `~/.dsh/plugin-data/dsh-stay-awake/state.json` (preferensi panel). Plugin tidak mengubah rencana daya sistem, tidak meminta hak istimewa, tidak membaca konten sesi, atau memakai jaringan untuk pemeriksaan pembaruan. Satu-satunya tindakan keluar adalah **probe keterjangkauan TCP** (default `api.deepseek.com:443`, hanya handshake, tanpa data) selama Coba lagi setelah tersambung aktif; mematikan sakelar itu menghentikannya.

## Bahasa antarmuka

Panel memiliki pemilih **Bahasa antarmuka** sebagai baris terakhir bagian sakelarnya:

- **Ikuti DSH** adalah default: plugin mengikuti lokal DSH dan opsi menampilkan lokal saat ini (`Ikuti DSH · 日本語`).
- Memilih bahasa **menimpanya** hanya untuk plugin ini — sisa DSH mempertahankan lokalnya sendiri. Pilihan berlaku segera dan disimpan di `~/.dsh/plugin-data/dsh-stay-awake/state.json`, jadi bertahan setelah muat ulang dan mulai ulang.
- Memilih "Ikuti DSH" lagi mengembalikan perilaku otomatis.
- Setiap opsi berbunyi `native（current interface language）`, misalnya `English（Inggris）` di UI Indonesia dan `简体中文（Simplified Chinese）` di UI Inggris; namanya ada di `i18n/language-names.json` (tabel 19×19 lengkap, selaras dengan `common.locales` hyperf-admin dan diperluas dengan Belanda/Polandia/Thai).
- Daftar berasal dari `i18n/<locale>.json` dan menyertakan **19 bahasa**: Tionghoa Sederhana dan Tradisional, Inggris, Jepang, Korea, Jerman, Spanyol, Prancis, Italia, Portugis, Rusia, Belanda, Polandia, Turki, Thai, Hindi, Indonesia, Vietnam, dan Arab.
- `zh-CN / zh-Hans → Simplified`, `zh-TW / zh-HK → Traditional`, lokal lain cocok berdasarkan prefiks bahasa, yang tidak dikenal kembali ke Inggris.
- Arah teks mengikuti bahasa **efektif**: menimpa ke Arab membalik panel ke RTL meskipun sisa DSH tetap LTR.

## Internasionalisasi

- UI menyertakan **19 bahasa**: Tionghoa Sederhana dan Tradisional, Inggris, Jepang, Korea, Jerman, Spanyol, Prancis, Italia, Portugis, Rusia, Belanda, Polandia, Turki, Thai, Hindi, Indonesia, Vietnam, dan Arab.
- Plugin memiliki bahasanya sendiri (lihat Bahasa antarmuka di atas): secara default mengikuti lokal DSH dan panel dapat mematok penimpaan. Plugin tidak lagi menambahkan bahasa ke menu global DSH atau mendaftarkan kamus bersama, jadi tidak ada hal lain di GUI yang berubah.
- Terjemahan berada di `i18n/<locale>.json`; `npm run i18n` menghasilkan kamus tertanam, dan pengujian menegakkan set kunci identik, tanpa nilai kosong, tanpa sisa CJK di lokal beraksara Latin, dan bundel hasil generate cocok dengan sumbernya.
- **Bahasa Arab adalah kanan-ke-kiri** (`dir="rtl"`, perataan logis, panel tumbuh dari tepi kanan pemicunya); fragmen Latin seperti `v0.6.1` mempertahankan arahnya sendiri lewat `dir="auto"`.
- **Terjemahan adalah draf pertama buatan AI**, belum ditinjau penutur asli; koreksi lewat PR ke `i18n/<locale>.json` yang sesuai (lalu `npm run i18n`) sangat diterima.

## Pengembangan

```bash
node --test test/*.test.js              # 134 unit, wiring, dan i18n test; tidak perlu runtime DSH
node --test test/integration/*.test.js  # tes integrasi macOS (caffeinate asli + kernel ledger)
```

Tata letak:

```
index.js          entri host: wiring peristiwa, rekonsiliasi, rute, siklus hidup
client.js         separuh browser: indikator, panel, dan tampilan dukungan (19 kamus ditanam oleh build)
lib/config.js     validasi konfigurasi dan default
lib/activity.js   pembukuan aktivitas (struktur data murni)
lib/controller.js mesin status asersi (jam dan daya yang dapat diinjeksi)
lib/platform.js   pembuatan perintah per platform (fungsi murni)
lib/power.js      siklus hidup proses asersi
lib/resume.js     kelayakan percobaan ulang kegagalan jaringan (meniru conversationContinuation)
lib/probe.js      probe keterjangkauan TCP
lib/auto-resume.js penjadwal percobaan ulang setelah jaringan kembali
lib/server.js     rute status same-origin
i18n/             sumber terjemahan (satu JSON per lokal + tabel nama)
scripts/build-i18n.mjs  menghasilkan kamus tertanam dan locale/<locale>.json
docs/DETAIL*.md   dokumen halaman detail plugin (indicator + panel + detail)
docs/images/detail.en.svg  pratinjau halaman detail plugin
docs/REQUIREMENTS.md  persyaratan dan kriteria penerimaan
docs/VERIFICATION.md  catatan verifikasi mesin nyata dan celah yang diketahui
test/             unit dan wiring test
test/integration/ tes integrasi (macOS)
```

## Publikasi (pemelihara)

```bash
npm login --registry https://registry.npmjs.org   # memerlukan akses scope @laraveladmin
npm publish                                        # package.json menyetel publishConfig: public + registri npmjs
```

`npm pack --dry-run` menampilkan isi tarball (sekitar 20 berkas, pengujian dikecualikan).

## Bergabung dalam diskusi

Ada pertanyaan, masukan, atau ingin mengobrol tentang plugin DSH? Bergabunglah dengan grup QQ LaravelAdmin: **391528810**.

<img src="https://cdn.jsdelivr.net/gh/laraveladmin-cn/dsh-stay-awake@main/docs/images/qq-group.png" width="320" alt="Kode QR grup QQ LaravelAdmin">

## Dukung proyek

Jika Stay awake membantu Anda, Anda dapat mentraktir penulis secangkir kopi. Donasi sepenuhnya sukarela dan **tidak pernah mengubah lisensi, fitur, atau irama pembaruan**, dan tidak membuka apa pun.

<p align="center">
  <a href="https://www.laraveladmin.cn/dist/img/alipay.jpg"><img src="https://www.laraveladmin.cn/dist/img/alipay.jpg" width="200" alt="Kode QR donasi Alipay"></a>
  <a href="https://www.laraveladmin.cn/dist/img/wxpay-2026.jpg"><img src="https://www.laraveladmin.cn/dist/img/wxpay-2026.jpg" width="200" alt="Kode QR donasi WeChat Pay"></a>
</p>

> Panel memiliki entri yang sama (ikon hati di footer → Dukung); gambar hanya dimuat saat tampilan itu dibuka. Menambahkan kanal pembayaran adalah satu baris di bawah `supportChannels` di `cordis.patch.yml` (`id` / `image`, opsional `label` dan `url`), dengan teks tab dibaca dari `support.channel.<id>` dan kembali ke `label` atau `id`.

## Lisensi

Dirilis di bawah lisensi [MIT](https://gitee.com/laravel-admin/dsh-stay-awake/blob/main/LICENSE): gunakan, ubah, distribusikan ulang, dan jual dengan bebas, selama pemberitahuan hak cipta dan izin dipertahankan.
