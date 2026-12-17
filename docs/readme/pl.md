# Nie usypiaj · 守夜

**Wtyczka DeepSeek Harness, która utrzymuje komputer w stanie aktywnym tylko wtedy, gdy trwa praca bez nadzoru, a potem automatycznie zwalnia.**

[简体中文](../README.md) · [繁體中文](zh-Hant.md) · [English](en.md) · [العربية](ar.md) · [Deutsch](de.md) · [Español](es.md) · [Français](fr.md) · [हिन्दी](hi.md) · [Bahasa Indonesia](id.md) · [Italiano](it.md) · [日本語](ja.md) · [한국어](ko.md) · [Nederlands](nl.md) · **Polski** · [Português](pt.md) · [Русский](ru.md) · [ไทย](th.md) · [Türkçe](tr.md) · [Tiếng Việt](vi.md)

*Tłumaczenie wspomagane maszynowo; wiążąca jest wersja chińska README.*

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

## Dlaczego to istnieje

Długie zadania DSH cicho umierają, gdy komputer zasypia z powodu bezczynności: procesy są wstrzymywane, strumienie padają, żądania do modelu przekraczają limit czasu, a kompilacje w tle zatrzymują się w połowie. System operacyjny nie potrafi rozpoznać, że praca wciąż trwa — **Stay awake** potrafi. Utrzymuje asercję zasilania systemu, gdy trwa praca, i zwalnia ją, gdy pracy nie ma, więc nigdy nie musisz pamiętać o jej włączaniu ani wyłączaniu.

## Co liczy się jako praca

Większość istniejących wtyczek utożsamia «zadanie» z «sesją w stanie running». DSH ma co najmniej trzy stany, w których **sesja nie działa, ale praca jest kontynuowana**:

| Źródło | Sygnał | Dlaczego wymaga osobnej obsługi |
|---|---|---|
| Trwające tury agenta | `agent/status` + `ctx.agents.list()` | Główna ścieżka: strumieniowe wyjście i wykonywanie narzędzi |
| Zadania w tle | `ctx.jobs` oraz trwałe zdarzenia `job/registered` / `job/settled` | `run_in_background` działa dalej, gdy agent jest bezczynny |
| Konserwacja | zdarzenia sesji `compaction/start` → `compaction/end` | `Agent.status` zgłasza bezczynność podczas ręcznego `/compact` |

Reguła jest czystą funkcją: `wanted = enabled && (agents + maintenance + jobs > 0)`. W całym procesie utrzymywana jest dokładnie jedna asercja zasilania systemu.

## Dźwięki

Trzy momenty mają po jednym sygnale odtwarzanym na maszynie, na której działa host DSH — docierają do Ciebie nawet przy zminimalizowanym oknie.

- **Gotowe**: jeden dźwięk na segment pracy (od rozpoczęcia pracy do zakończenia wszystkiego), w tym zadania w tle i wiele sesji. Domyślnie `Glass`.
- **Nacisnąłeś stop**: cisza. Jesteś przy klawiaturze, a dźwięk «gotowe» byłby kłamstwem.
- **Cele / praca autonomiczna**: zakończenia etapów pozostają ciche; cały cel dzwoni raz, gdy zostaje rozbrojony; pytanie lub zgoda w trakcie nadal dzwonią.
- **Niepowodzenie**: tylko gdy tura **naprawdę zakończyła się błędem** (`error`). Naciśnięty przez Ciebie stop, odrzucona zgoda, subagent zatrzymany przez rodzica, `max-tokens` czy `forked` się nie liczą; jeśli segment pracy obejmuje kilka tur, decyduje **ostatnia tura zwykłej sesji**, więc ponowiony sukces nie odtwarza już sygnału błędu.
- **Twoja kolej**: agent zadał pytanie (`ask_user_question`) lub wywołanie narzędzia czeka na zgodę — dzwoni natychmiast, domyślnie `Ping`. To jedyny sygnał, który może zadzwonić, gdy tura jest jeszcze otwarta; bez niego agent czekałby na Ciebie w ciszy. Jest wykrywany przez odczytywanie `sessionState.pendingInput` hosta co 1,5 sekundy (lokalnie, bez sieci). Krótki sygnał łatwo przegapić, dlatego **powtarza się co 20 sekund, aż odpowiesz** (maksymalnie 10 minut) i zatrzymuje się w chwili udzielenia odpowiedzi.
- Segmenty krótsze niż 20 sekund pozostają ciche; autonomiczne tury celów i harmonogramu pozostają ciche (pytania i zgody nadal dzwonią).
- Główny przełącznik **Dźwięki** w panelu obejmuje wszystkie trzy; trzy małe przyciski (Gotowe / Błąd / Alert) odtwarzają każdy sygnał.
- Pliki dźwiękowe, głośność, minimalny czas trwania i to, czy pytania dzwonią, znajdują się w `cordis.patch.yml`.

## Ponawianie po ponownym połączeniu

Zamknięta pokrywa zrywa połączenie w trakcie działającej tury: DSH ponawia `TRANSPORT` / `TIMEOUT` pięć razy z backoffem, po czym zatrzymuje się i czeka, aż naciśniesz Retry. Ta funkcja **naciska ten przycisk za Ciebie, gdy sieć wróci**.

- **Wyzwalacz**: tura zakończyła się awarią sieciową (domyślnie `TRANSPORT` / `TIMEOUT`) po tym, jak wysłano dane wejściowe i rzeczywiście podjęto próbę żądania do modelu. Przerwania przez użytkownika, oczekiwanie na zgodę, limity szybkości i błędy serwera nigdy go nie wyzwalają.
- **Kiedy się uruchamia**: co 15 sekund wtyczka wykonuje **sondę połączenia TCP** do `api.deepseek.com:443` — tylko uzgadnianie, bez danych żądania, bez odczytywania zawartości sesji. Ponowienie następuje po pierwszej udanej sondzie. Liczniki czasu są wstrzymywane, gdy host śpi, więc po wybudzeniu po prostu czeka, aż Wi-Fi naprawdę zacznie działać.
- **Jak ponawia**: dokładnie jak przycisk Retry — **pusta wiadomość `retry`** ponownie wykonuje nieudany krok. Do rozmowy nie jest wstrzykiwany żaden tekst, a ukończone wywołania narzędzi nie są powtarzane.
- **Budżet**: maksymalnie **3** automatyczne ponowienia na awarię, ważne przez **60 minut**. Wysłana przez Ciebie wiadomość lub późniejsza udana tura resetują budżet. Sesje subagentów są pozostawiane w spokoju (awaria należy do ich rodzica).
- **Wyłączone znaczy wyłączone**: wyłączenie przełącznika w panelu natychmiast czyści kolejkę; restart hosta nie zachowuje oczekujących ponowień.
- **Zależność**: wymaga usługi `sessionController` DSH (obecnej w Desktop i Web). Bez niej funkcja po cichu degraduje — utrzymywanie czuwania i dźwięk nadal działają.

## Statystyki kosztów

Pokazuje w rozmowie, ile kosztowało każde zapytanie do modelu. Obliczenia są lokalne, na podstawie zdarzeń `usage`, które host już emituje; prompty i odpowiedzi nie są czytane.

![Cost statistics schematic](../images/cost.en.svg)

- **Na turę**: kwota tury (np. `¥0.0123`) jest w pasku akcji pod odpowiedzią, po prawej stronie zużycia, a nie w osobnym wierszu. Koszt podagentów jest doliczany do tury tworzącej i dzielony w szczegółach na `główny / podagent / razem`.
- **Suma sesji**: pigułka kosztów obok `activity` / `usage` pod polem wejściowym pokazuje sumę sesji (wraz z drzewem podagentów); jej popover używa tej samej powierzchni co inne panele.
- **Kwota jest wejściem**: 200 ms najechania pokazuje sumy częściowe (wejście niedopasowane / trafione / zapis cache / wyjście, szczyt / poza szczytem, zapytania); kliknięcie otwiera szczegóły per zapytanie i reguły obliczeń — model, czas, cztery koszyki tokenów, ceny jednostkowe, mnożnik i kwotę końcową. Nie ma przycisku „kliknij, aby rozwinąć".
- **Zasady rozliczeń**: każde zapytanie liczone jest według migawki cen i kursu z chwili wysłania, więc późniejsze zmiany cen nie przepisują historii. Obsługiwane są progi, opłata za zapytanie, mnożniki, CNY/USD oraz odczyt/zapis cache; wewnętrznie sumuje się w liczbach całkowitych 1e-6 CNY i pokazuje 4 miejsca po przecinku (poniżej `0.0001` wyświetla się `<0.0001>`). Szczyt/poza szczytem DeepSeek wynika z **chińskich ustawowych dni roboczych (w tym weekendów odrabianych)**: szczyt 09:00–12:00 i 14:00–18:00 czasu pekińskiego, poza szczytem pół ceny; `workdayRule` przełącza na `official` lub `weekday`.
- **Automatycznie aktualizowane ceny / kursy / kalendarz**: codziennie plugin składa publiczne źródła — oficjalną stronę cen DeepSeek (Markdown), XML kursów referencyjnych EBC i komunikaty o świętach gov.cn. Gdy oficjalne źródło jest niedostępne, sięga po źródła społecznościowe (LiteLLM, holiday-cn) i oznacza źródło w panelu; przy błędach zostaje ostatni dobry cache, a wbudowane dane 2025–2027 są ostatnią deską ratunku, więc **nigdy nie trzeba ręcznie utrzymywać JSON-a z cenami**. Zaktualizowane dane trafiają do `pricing-cache.json`, więc restart działa od razu.
- **Modele innych dostawców**: reguły dopasowują provider/model każdego zapytania (`assistant/message.source`). Popularne modele pochodzą ze źródeł społecznościowych jako list price; narzuty bramy lub ceny prywatne nadpisuje się przez `cost.pricing.models` / `cost.pricing.file`; zmiana modelu w trakcie sesji zostawia stare tury na ich regułach.
- **Przełącznik i waluta**: panel kosztów jest tylko do odczytu. Wszystkie ustawienia — przełącznik „Statystyki kosztów“, globalna waluta (CNY / TWD / HKD / USD / EUR / GBP / JPY / KRW / INR / IDR / THB / VND / RUB / TRY / PLN / SAR / AED / BRL) i sposób liczenia podagentów — zmienia się w panelu ustawień Stay Awake i zapisuje w `state.json`; wyłączenie ukrywa oba UI i zatrzymuje aktualizacje cen. Przy wyłączonym głównym przełączniku statystyki kosztów są również ukrywane (ustawienie zostaje zapisane).
- **Modele bez ceny**: tokeny nadal są liczone, a kwota pokazuje `—` z podpowiedzią konfiguracji; cena innego modelu nigdy nie jest podstawiana po cichu.
- **Prywatność**: czytane są tylko nazwy modeli i zużycie tokenów ze zdarzeń hosta; prompty i odpowiedzi nigdy nie są dotykane, a żadne dane rozmowy nie są wysyłane osobom trzecim.

## Zachowanie

- **Opóźnienie zwolnienia** (30 s): zakończenie ostatniego elementu pracy nie zwalnia asercji natychmiast; nowa tura w tym oknie anuluje zwolnienie.
- **Limit utrzymania** (8 godz.): asercja jest odbudowywana, a nie porzucana, więc zadania trwające cały dzień nie są dotknięte.
- **Odporność na awarie**: asercja jest powiązana z procesem hosta DSH — `caffeinate -w <pid>` w macOS, EOF stdin w Windows, watchdog hosta w Linux. Awaria hosta nigdy nie może utrzymywać komputera w czuwaniu na zawsze.
- **Drabinka ponowień**: nieoczekiwane zakończenie asercji jest ponawiane z backoffem 1 s → 60 s, nigdy się nie poddaje i loguje raz na rundę awarii.
- **Uzgadnianie**: co 60 sekund aktywny rejestr koryguje stan, obejmując pominięte zdarzenia i przeładowania wtyczki.

## Zrzuty ekranu

Powyższe schematy są generowane dla każdego języka. Rzeczywisty zrzut działającego panelu znajduje się w [chińskim README](../README.md#效果预览), ponieważ GUI zostało uchwycone tylko po chińsku.


## Interfejs

**Wskaźnik na pasku stanu kompozytora** (pod polem wejściowym, po dostarczonych wpisach `activity` i `usage`):

![Wskaźnik paska stanu](../images/indicator.pl.svg)

**Panel ustawień** (kliknij wskaźnik):

![Panel ustawień](../images/panel.pl.svg)

> To **schematy** narysowane na podstawie rzeczywistego układu; paleta podąża za aktywnym motywem DSH, a treść i elementy sterujące odpowiadają implementacji. Prawdziwe zrzuty ekranu trzeba wykonać z działającego GUI i nie są jeszcze dołączone.
>
> Strona wtyczki w DSH pokazuje `docs/images/detail.en.svg` (beztekstowy podgląd funkcji; `meta.detail` wskazuje na `docs/DETAIL*.md`).

## Instalacja

**Wymagania**: DSH 0.2.x (Desktop lub `dsh web`). Wtyczka nie ma zewnętrznych zależności środowiska uruchomieniowego i nie wymaga zestawu narzędzi Node.

Opublikowana w npm: [`@laraveladmin/dsh-stay-awake@0.16.0`](https://www.npmjs.com/package/@laraveladmin/dsh-stay-awake)

### Opcja 1 — instalacja z npm (zalecana)

Wykonaj to w sesji DSH:

```text
plugin_manager action: install_bundle target: @laraveladmin/dsh-stay-awake
```

Następnie **odśwież stronę sesji** (`Cmd + R` w macOS, `Ctrl + R` w Windows); wskaźnik `☾ Nie usypiaj · …` pojawi się na pasku stanu kompozytora.

### Opcja 2 — instalacja z Discover (własne źródło indeksu)

DSH nie dostarcza żadnego źródła indeksu. Dodaj plik indeksu publikowany przez ten pakiet npm, a wtyczka pojawi się w **Discover**:

1. Otwórz **Wtyczki** → **Więcej** → **Wtyczki eksperymentalne** i włącz **Własne indeksy wtyczek**.
2. Otwórz **Discover** → **Dodaj źródło indeksu** i wklej:

   ```text
   https://raw.githubusercontent.com/laraveladmin-cn/dsh-stay-awake/main/market/index.json
   ```

3. Wyszukaj «Stay awake» lub `dsh-stay-awake` i zainstaluj wersję.

> Indeks to dokument formatu 1 rynku wtyczek, aktualizowany przy każdym wydaniu i weryfikowany własnym walidatorem DSH.
> Alternatywnie: jsDelivr `https://cdn.jsdelivr.net/npm/@laraveladmin/dsh-stay-awake/market/index.json` (pamięć podręczną trzeba wyczyścić, zanim pojawi się nowe wydanie);
> lub adres lustra z przypiętą wersją: `https://registry.npmmirror.com/@laraveladmin/dsh-stay-awake/0.16.0/files/market/index.json`

### Opcja 3 — instalacja przez interfejs DSH (lokalny katalog źródłowy)

Użyj tego, gdy chcesz zmodyfikować kod lub wolisz nie korzystać z npm:

1. Sklonuj repozytorium:

   ```bash
   git clone https://gitee.com/laravel-admin/dsh-stay-awake.git
   ```

2. Otwórz DSH i przejdź do **Wtyczki**.
3. Wybierz **Dodaj wtyczkę** i wskaż sklonowany katalog (ten zawierający `package.json`).
4. Po instalacji **odśwież stronę sesji** (`Cmd + R` w macOS, `Ctrl + R` w Windows).

### Opcja 4 — poproś agenta o instalację

Wyślij to agentowi w DSH:

> Zainstaluj @laraveladmin/dsh-stay-awake w bieżącym profilu DSH (lub sklonuj https://gitee.com/laravel-admin/dsh-stay-awake i zainstaluj).

### Sprawdzenia po instalacji

| Sprawdzenie | Oczekiwany wynik |
|---|---|
| Pasek stanu kompozytora | Pojawia się wskaźnik «Stay awake» |
| Strona wtyczek | Pojawia się wiersz «Stay awake», którego tytuł i opis podążają za językiem interfejsu |
| Asercja w macOS | `pmset -g assertions \| grep caffeinate` pokazuje wpis, gdy sesja działa |
| Zwolnienie przy bezczynności | Około 30 sekund po zakończeniu sesji ta sama komenda nic nie wypisuje |

## Aktualizacja

Sposób aktualizacji wtyczki zależy od tego, jak została zainstalowana:

| Zainstalowana z | Jak zaktualizować |
|---|---|
| **npm / menedżer wtyczek** (zalecane) | Otwórz **Wtyczki**: pasek narzędzi informuje o wtyczkach do aktualizacji, a karta pokazuje **Dostępna aktualizacja**. Potwierdź; `pluginManager.updateBundle` DSH sprawdza, czy cel istnieje, deklaruje bundle i akceptuje działającą wersję DSH, a przy niepowodzeniu wycofuje zmiany. Profile bez HMR proszą o restart |
| **Discover (źródło indeksu)** | Gdy indeks wymieni nowszą wersję, wpis pokaże obie; instalacja nowej wersji aktualizuje wtyczkę |
| **Specyfikacja Git** | Zaktualizuj do nowego commita (DSH akceptuje tylko cele Git przypięte do pełnego commita) |
| **Lokalny katalog (`link:`)** | Brak wersjonowania: `git pull`, wtyczka przeładowuje się na gorąco; uruchom ponownie, jeśli zostaniesz o to poproszony |

Warto wiedzieć:

- **Ustawienia przetrwają**: aktualizacja zastępuje tylko pakiet; konfiguracja `cordis.patch.yml` i plik stanu wtyczki (`~/.dsh/plugin-data/dsh-stay-awake/state.json`) są zachowywane.
- **Aktualizacje są zapisywane jako dokładna wersja**: DSH zapisuje dokładnie zainstalowaną wersję, więc nie podąża za `latest`; następne wydanie wymaga kolejnej ręcznej aktualizacji.
- **Wtyczka nigdy sama nie sprawdza aktualizacji** — celowo, nie obiecuje dostępu do sieci. Wykrywanie aktualizacji należy do menedżera wtyczek DSH.
- Bieżąca wersja: stopka popovera pokazuje `vX.Y.Z`; `npm view @laraveladmin/dsh-stay-awake version` pokazuje najnowszą opublikowaną.

## Konfiguracja

Zastąp wiersz po id w `cordis.patch.yml` profilu:

```yaml
- id: stay-awake
  name: '@laraveladmin/dsh-stay-awake'
  config:
    enabled: true                # główny przełącznik
    scope: system                # system = zezwalaj na uśpienie ekranu; display = utrzymuj też ekran włączony
    releaseDelayMs: 30000        # opóźnienie zwolnienia w ms, 0 = zwalniaj natychmiast
    maxHoldHours: 8              # limit utrzymania w godzinach, 0 = bez limitu
    includeBackgroundJobs: true  # licz zadania w tle
    includeMaintenance: true     # licz ręczną konserwację /compact
    reconcileSeconds: 60         # interwał uzgadniania, 0 = wyłączone
    maxMaintenanceMinutes: 120   # najdłuższy czas otwarcia bloku konserwacji
    caffeinatePath: /usr/bin/caffeinate   # tylko macOS, zaawansowane nadpisanie
    sound: true                  # główny przełącznik dźwięków (przełącznik w panelu)
    soundOnError: true           # inny dźwięk dla niepowodzeń
    soundMinSeconds: 0          # cisza poniżej tego czasu, 0 = zawsze
    soundOnlyUserTasks: true     # ignoruj tury autonomiczne
    soundOnQuestion: true        # dzwoni, gdy czeka pytanie/zgoda (brak osobnego przełącznika)
    questionSound: ''            # własny plik dźwięku «twoja kolej» (ścieżka bezwzględna)
    questionRepeatSeconds: 20    # powtarzaj sygnał bez odpowiedzi, 0 = raz
    questionRepeatMaxMinutes: 10 # najdłuższe okno powtarzania
    language: null               # nadpisanie języka interfejsu, null = zgodnie z DSH
    supportChannels:             # kanały darowizn dla widoku Wesprzyj w panelu
      - { id: alipay, image: https://www.laraveladmin.cn/dist/img/alipay.jpg }
      - { id: wechat, image: https://www.laraveladmin.cn/dist/img/wxpay-2026.jpg }
      # każdy kanał może podać fallbackImages: lustra próbowane po kolei, gdy główny obraz zawiedzie (wyjaśnione niżej w README)
    questionPollMs: 1500         # jak często sprawdzane jest oczekujące wejście człowieka
    soundVolume: 1               # 0-3, macOS/Linux
    successSound: ''             # własny plik zakończenia (ścieżka bezwzględna)
    errorSound: ''               # własny plik błędu
    autoResume: true             # ponów po ponownym połączeniu (przełącznik w panelu)
    autoResumeCodes: [TRANSPORT, TIMEOUT]   # kody błędów, które go wyzwalają
    autoResumeProbeHost: api.deepseek.com   # cel sondy (TCP, żadne dane nie są wysyłane)
    autoResumeProbePort: 443
    autoResumeProbeIntervalMs: 15000        # interwał sondy
    autoResumeWindowMinutes: 60             # jak długo awaria pozostaje wznawialna
    autoResumeMaxAttempts: 3                # automatyczne ponowienia na awarię
    cost:                       # statystyki kosztów (przełącznik/waluta w panelu zapisują state.json)
      enabled: true             # główny przełącznik; wyłączenie ukrywa oba UI i zatrzymuje aktualizacje cen
      currency: CNY             # CNY / TWD / HKD / USD / EUR / GBP / JPY / KRW / INR / IDR / THB / VND / RUB / TRY / PLN / SAR / AED / BRL
      decimals: 4               # maksymalna liczba miejsc po przecinku
      timezone: Asia/Shanghai   # strefa dla szczytu/poza szczytem i "dziś"
      workdayRule: legal        # legal = ustawowe dni robocze z weekendami odrabianymi; official = pon-pt bez świąt; weekday = tylko weekend
      includeMaintenance: true  # liczyć użycie podczas /compact
      subagents: aggregate      # aggregate = doliczać do tury tworzącej i dzielić; self-only = tylko agent główny
      pricingUpdate:
        mode: auto              # auto = codzienna aktualizacja; off = tylko cache/wbudowane ceny
        intervalHours: 24       # minimalny interwał aktualizacji
      pricing:
        unknownModel: unpriced  # modele bez ceny pokazują —; tokeny nadal są liczone
        file: ''                # opcjonalnie: lokalny JSON cen nadpisujący automatyczne źródła
        models: []              # opcjonalnie: reguły cen inline (match + ceny/progi/mnożniki)
```

Nieprawidłowe wartości wracają do domyślnych z ostrzeżeniem; zła konfiguracja nigdy nie blokuje ładowania.

## Korzystanie

**Na co dzień nie robisz nic** — wtyczka decyduje sama. Oto jedyne ręczne czynności, które warto znać.

### Sprawdź stan

- Etykieta pokazuje jedno z: Utrzymuje, Nie utrzymuje, Zwalnianie, Błąd, Nieznane.
- Kliknij ją, aby otworzyć panel ustawień: «Aktywne źródła» (Sesje / Konserwacja / Zadania w tle) oraz pola «Zakres», «Silnik», «Utrzymywane», «Powód» i wersja.

### Panel ustawień

Kliknięcie ikony lub etykiety «Stay awake» otwiera panel **nad paskiem stanu**, używający tej samej powierzchni, promienia, cienia i typografii co dostarczone popovery `activity` / `usage`:

| Element | Działanie |
|---|---|
| Włączone | Wyłączenie natychmiast zwalnia asercję |
| Zezwól na uśpienie ekranu | Włączone = blokuj tylko uśpienie systemu; wyłączone = utrzymuj też ekran włączony |
| Dźwięki | Jeden sygnał, gdy zadanie się kończy, kończy błędem lub potrzebuje odpowiedzi; trzy przyciski odtwarzają każdy |
| Ponów po ponownym połączeniu | Ponawia turę, która nie powiodła się offline, gdy sieć wróci (domyślnie włączone) |
| Język interfejsu | Zgodnie z DSH lub przypnij własny język wtyczki (19 języków, nazwa rodzima plus bieżący) |
| Utrzymaj | 30 min / 2 godz. / 4 godz. / 8 godz. / Zawsze / Anuluj, do tymczasowego lub długiego utrzymywania |
| Blok stanu | Aktywne źródła, Zakres, Silnik, Utrzymywane, Powód |
| Stopka | Opcje zaawansowane w cordis.patch.yml, Wesprzyj (serce), Otwórz repozytorium źródłowe, Zobacz tę wersję na npm, wersja |
| Wesprzyj | Serce otwiera widok darowizn: karty Alipay / WeChat Pay, obrazy ładowane leniwie, kliknięcie kodu QR powiększa go **w aplikacji** (bez przejścia do przeglądarki), plus jawny link «Otwórz oryginał» |

Preferencje **Włączone** i **Zezwól na uśpienie ekranu** są zapisywane w `~/.dsh/plugin-data/dsh-stay-awake/state.json` i przetrwają restart; wszystko inne pozostaje w `cordis.patch.yml` (warstwa patcha jest domyślna, panel ją nadpisuje). Naciśnij `Esc` lub kliknij poza panelem, aby go zamknąć.

### Zmiana konfiguracji

Edytuj `cordis.patch.yml` profilu, jak pokazano powyżej; zapis przeładowuje wtyczkę na gorąco. Jeśli nie przyniesie to efektu, uruchom DSH ponownie.

### Tymczasowe wyłączenie

Ustaw `enabled: false` lub wyłącz wtyczkę na stronie Wtyczek. Oba sposoby zwalniają asercję **natychmiast**, bez czekania na 30-sekundowe opóźnienie.

### Odinstalowanie

Usuń bundle ze strony Wtyczek; asercja jest wraz z nim zwalniana i nie pozostaje żaden proces.

## Weryfikacja

Wskaźnik znajduje się na pasku stanu kompozytora, po dostarczonych wpisach `activity` i `usage`. Zgłasza jedno z: Utrzymuje, Nie utrzymuje, Zwalnianie, Błąd, Nieznane (host nieosiągalny) lub Wyłączone. **Kliknij go, aby otworzyć panel ustawień.**

```bash
# macOS: dokładnie jedna asercja podczas pracy, brak wyjścia przy bezczynności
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

## Ograniczenia

**Czego żadne narzędzie w przestrzeni użytkownika nie może zablokować**: uśpienia przy zamkniętej pokrywie, ręcznego uśpienia, uśpienia przy krytycznym poziomie baterii i polityk MDM. W macOS zamknięta pokrywa pozwala na dalszą pracę tylko w trybie clamshell (zasilanie plus zewnętrzny ekran). W WSL wtyczka może wstrzymać tylko dystrybucję, a nie hosta Windows.

**Zakres weryfikacji**: macOS to platforma akceptacji autora na rzeczywistym sprzęcie; zobacz [zapis weryfikacji](https://gitee.com/laravel-admin/dsh-stay-awake/blob/main/docs/VERIFICATION.md) (po chińsku), aby uzyskać dowody dla poszczególnych przypadków. Windows i Linux są dostarczane z implementacjami i testami jednostkowymi, ale ich wpływ na zasilanie trzeba potwierdzić na odpowiedniej maszynie. Nota wydania nigdy nie przedstawi «zaimplementowano» jako «zweryfikowano».

**Zgodność**: `package.json` deklaruje `engines.dsh: >=0.2.0`, czego rynek wtyczek używa do odznaki zgodności; starsze wersje DSH są odrzucane.

**Zapisy lokalne i sieć**: dokładnie jeden plik stanu, `~/.dsh/plugin-data/dsh-stay-awake/state.json` (preferencje panelu). Nie modyfikuje systemowych planów zasilania, nie żąda uprawnień, nie odczytuje zawartości sesji ani nie używa sieci do sprawdzania aktualizacji. Jedyną akcją wychodzącą jest **sonda osiągalności TCP** (domyślnie `api.deepseek.com:443`, tylko uzgadnianie, bez danych), gdy opcja Ponów po ponownym połączeniu jest włączona; wyłączenie tego przełącznika ją zatrzymuje.

## Język interfejsu

Panel ma selektor **Język interfejsu** jako ostatni wiersz sekcji przełączników:

- **Zgodnie z DSH** jest domyślne: wtyczka podąża za lokalizacją DSH, a opcja pokazuje bieżącą (`Zgodnie z DSH · 日本語`).
- Wybór języka **nadpisuje** go tylko dla tej wtyczki — reszta DSH zachowuje własną lokalizację. Wybór działa natychmiast i jest zapisywany w `~/.dsh/plugin-data/dsh-stay-awake/state.json`, więc przetrwa odświeżenia i restarty.
- Ponowny wybór «Zgodnie z DSH» przywraca automatyczne zachowanie.
- Każda opcja brzmi `nazwa rodzima（bieżący język interfejsu）`, np. `English（英语）` w chińskim interfejsie i `简体中文（Simplified Chinese）` w angielskim; nazwy znajdują się w `i18n/language-names.json` (pełna tabela 19×19, zgodna z `common.locales` z hyperf-admin i rozszerzona o niderlandzki, polski i tajski).
- Lista pochodzi z `i18n/<locale>.json` i obejmuje **19 języków**: chiński uproszczony i tradycyjny, angielski, japoński, koreański, niemiecki, hiszpański, francuski, włoski, portugalski, rosyjski, niderlandzki, polski, turecki, tajski, hindi, indonezyjski, wietnamski i arabski.
- `zh-CN / zh-Hans → Simplified`, `zh-TW / zh-HK → Traditional`, pozostałe lokalizacje są dopasowywane po prefiksie języka, nieznane wracają do angielskiego.
- Kierunek tekstu podąża za **efektywnym** językiem: nadpisanie na arabski obraca panel na RTL, nawet gdy reszta DSH pozostaje LTR.

## Internacjonalizacja

- Interfejs obejmuje **19 języków**: chiński uproszczony i tradycyjny, angielski, japoński, koreański, niemiecki, hiszpański, francuski, włoski, portugalski, rosyjski, niderlandzki, polski, turecki, tajski, hindi, indonezyjski, wietnamski i arabski.
- Wtyczka sama zarządza swoim językiem (zob. Język interfejsu powyżej): domyślnie podąża za lokalizacją DSH, a panel może przypiąć nadpisanie. Nie dodaje już języków do globalnego menu DSH ani nie rejestruje wspólnych słowników, więc nic innego w interfejsie się nie zmienia.
- Tłumaczenia znajdują się w `i18n/<locale>.json`; `npm run i18n` generuje wbudowane słowniki, a testy wymuszają identyczny zestaw kluczy, brak pustych wartości, brak pozostałości CJK w lokalizacjach z pismem łacińskim oraz zgodność wygenerowanego bundla ze źródłami.
- **Arabski jest pisany od prawej do lewej** (`dir="rtl"`, wyrównanie logiczne, panel rośnie od prawej krawędzi wyzwalacza); fragmenty łacińskie, takie jak `v0.6.1`, zachowują własny kierunek dzięki `dir="auto"`.
- **Tłumaczenia to pierwsze szkice wygenerowane przez AI**, niezweryfikowane przez native speakerów; poprawki przez PR do odpowiedniego `i18n/<locale>.json` (a następnie `npm run i18n`) są mile widziane.

## Rozwój

```bash
node --test test/*.test.js              # 134 testy jednostkowe, wiązania i i18n; nie wymaga środowiska DSH
node --test test/integration/*.test.js  # testy integracyjne macOS (prawdziwe caffeinate + dziennik jądra)
```

Układ:

```
index.js          wejście hosta: wiązanie zdarzeń, uzgadnianie, trasa, cykl życia
client.js         część przeglądarkowa: wskaźnik, panel i widok wsparcia (19 słowników wbudowanych przez build)
lib/config.js     walidacja konfiguracji i wartości domyślne
lib/activity.js   księgowość aktywności (czysta struktura danych)
lib/controller.js maszyna stanów asercji (wstrzykiwany zegar i zasilanie)
lib/platform.js   generowanie poleceń dla platform (czyste funkcje)
lib/power.js      cykl życia procesu asercji
lib/resume.js     kwalifikowalność ponowienia po awarii sieci (odzwierciedla conversationContinuation)
lib/probe.js      sonda osiągalności TCP
lib/auto-resume.js harmonogram ponowień po powrocie sieci
lib/server.js     trasa stanu w tej samej origin
i18n/             źródła tłumaczeń (jeden JSON na lokalizację + tabela nazw)
scripts/build-i18n.mjs  generuje wbudowane słowniki i locale/<locale>.json
docs/DETAIL*.md   dokumenty strony szczegółów wtyczki (indicator + panel + detail)
docs/images/detail.en.svg  podgląd strony szczegółów wtyczki
docs/REQUIREMENTS.md  wymagania i kryteria akceptacji
docs/VERIFICATION.md  zapis weryfikacji na rzeczywistej maszynie i znane luki
test/             testy jednostkowe i wiązania
test/integration/ testy integracyjne (macOS)
```

## Publikacja (opiekunowie)

```bash
npm login --registry https://registry.npmjs.org   # wymaga dostępu do zakresu @laraveladmin
npm publish                                        # package.json ustawia publishConfig: public + rejestr npmjs
```

`npm pack --dry-run` pokazuje zawartość tarballa (około 20 plików, testy wyłączone).

## Dołącz do dyskusji

Pytania, opinie albo chęć pogadania o wtyczkach DSH? Dołącz do grupy QQ LaravelAdmin: **391528810**.

<img src="https://cdn.jsdelivr.net/gh/laraveladmin-cn/dsh-stay-awake@main/docs/images/qq-group.png" width="320" alt="Kod QR grupy QQ LaravelAdmin">

## Wesprzyj projekt

Jeśli Stay awake Ci pomaga, możesz postawić autorowi kawę. Darowizny są całkowicie dobrowolne i **nigdy nie zmieniają licencji, funkcji ani częstotliwości aktualizacji**, i niczego nie odblokowują.

<p align="center">
  <a href="https://www.laraveladmin.cn/dist/img/alipay.jpg"><img src="https://www.laraveladmin.cn/dist/img/alipay.jpg" width="200" alt="Kod QR do darowizny przez Alipay"></a>
  <a href="https://www.laraveladmin.cn/dist/img/wxpay-2026.jpg"><img src="https://www.laraveladmin.cn/dist/img/wxpay-2026.jpg" width="200" alt="Kod QR do darowizny przez WeChat Pay"></a>
</p>

> Panel ma ten sam wpis (ikona serca w stopce → Wesprzyj; widok nazywa się «Wesprzyj Stay awake»); obrazy ładują się dopiero po otwarciu tego widoku. Dodanie kanału płatności to jedna linia w `supportChannels` w `cordis.patch.yml` (`id` / `image`, opcjonalne `label` i `url`), a tekst karty jest czytany z `support.channel.<id>` i wraca do `label` lub `id`.

## Licencja

Wydana na licencji [MIT](https://gitee.com/laravel-admin/dsh-stay-awake/blob/main/LICENSE): używaj, modyfikuj, redystrybuuj i sprzedawaj swobodnie, o ile zachowana zostanie informacja o prawach autorskich i pozwoleniu.
