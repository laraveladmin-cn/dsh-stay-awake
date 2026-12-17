# Wach bleiben · 守夜

**Ein DeepSeek-Harness-Plugin, das den Rechner nur wach hält, solange unbeaufsichtigte Arbeit noch läuft, und danach automatisch freigibt.**

[简体中文](../README.md) · [繁體中文](zh-Hant.md) · [English](en.md) · [العربية](ar.md) · **Deutsch** · [Español](es.md) · [Français](fr.md) · [हिन्दी](hi.md) · [Bahasa Indonesia](id.md) · [Italiano](it.md) · [日本語](ja.md) · [한국어](ko.md) · [Nederlands](nl.md) · [Polski](pl.md) · [Português](pt.md) · [Русский](ru.md) · [ไทย](th.md) · [Türkçe](tr.md) · [Tiếng Việt](vi.md)

*Maschinell unterstützte Übersetzung; maßgeblich ist das chinesische README.*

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

## Warum es das gibt

Lange DSH-Aufgaben sterben still, wenn der Rechner wegen Inaktivität in den Ruhezustand geht: Prozesse werden angehalten, Streams brechen ab, Modellanfragen laufen in Timeouts, und Hintergrund-Builds bleiben auf halber Strecke stehen. Das Betriebssystem kann nicht erkennen, dass die Arbeit noch läuft — **Wach bleiben** kann es. Es hält die System-Energiesperre, solange Arbeit läuft, und gibt sie frei, wenn keine mehr da ist; so musst du nie daran denken, sie ein- oder auszuschalten.

## Was als Arbeit zählt

Die meisten bestehenden Plugins setzen „eine Aufgabe“ mit „einer Sitzung im Zustand `running`“ gleich. In DSH gibt es mindestens drei Zustände, in denen **die Sitzung nicht läuft, die Arbeit aber weitergeht**:

| Quelle | Signal | Warum sie eigene Behandlung braucht |
|---|---|---|
| Laufende Agent-Turns | `agent/status` + `ctx.agents.list()` | Der Hauptpfad: Streaming-Ausgabe und Tool-Ausführung |
| Hintergrundjobs | `ctx.jobs` plus persistente Ereignisse `job/registered` / `job/settled` | `run_in_background` läuft weiter, nachdem der Agent idle wird |
| Wartung | Sitzungsereignisse `compaction/start` → `compaction/end` | `Agent.status` meldet während eines manuellen `/compact` idle |

Die Regel ist eine reine Funktion: `wanted = enabled && (agents + maintenance + jobs > 0)`. Prozessweit wird genau eine System-Energiesperre gehalten.

## Töne

Drei Momente erhalten jeweils einen Ton, gespielt auf dem Rechner, auf dem der DSH-Host läuft — du hörst sie auch, wenn das Fenster minimiert ist.

- **Fertig**: ein Signalton pro Arbeitsabschnitt (vom Beginn der Arbeit bis zum Abschluss aller Arbeiten), inklusive Hintergrundjobs und mehrerer Sitzungen. Standardmäßig `Glass`.
- **Du hast gestoppt**: stumm. Du sitzt an der Tastatur, und ein „Fertig“-Ton wäre eine Lüge.
- **Ziele / autonome Arbeit**: Abschlüsse einzelner Phasen bleiben stumm; das gesamte Ziel läutet einmal, sobald es abgeschlossen ist; eine Frage oder Freigabe zwischendurch läutet weiterhin.
- **Fehlgeschlagen**: nur wenn der Turn **wirklich fehlgeschlagen** ist (`error`). Ein von dir ausgelöster Stopp, eine abgelehnte Freigabe, ein vom übergeordneten Turn beendeter Subagent, `max-tokens` oder `forked` zählen nicht; enthält ein Arbeitsabschnitt mehrere Turns, entscheidet der **letzte Turn einer gewöhnlichen Sitzung**, sodass ein wiederholter Erfolg den Fehlerton nicht mehr auslöst.
- **Du bist dran**: Der Agent hat eine Frage gestellt (`ask_user_question`), oder ein Tool-Aufruf wartet auf Freigabe — läutet sofort, standardmäßig `Ping`. Dies ist der einzige Ton, der ausgelöst werden kann, solange der Turn noch offen ist; ohne ihn würde der Agent schweigend auf dich warten. Erkannt wird das, indem alle 1,5 Sekunden `sessionState.pendingInput` des Hosts gelesen wird (lokal, ohne Netzwerk). Ein einzelner kurzer Ton wird leicht überhört, daher **wiederholt er sich alle 20 Sekunden, bis du antwortest** (begrenzt auf 10 Minuten), und endet in dem Moment, in dem die Frage beantwortet ist.
- Abschnitte unter 20 Sekunden bleiben stumm; autonome Ziel- und geplante Runden bleiben stumm (Fragen und Freigaben läuten weiterhin).
- Der **Töne**-Hauptschalter des Panels deckt alle drei ab; drei kleine Schaltflächen (Fertig / Fehler / Hinweis) spielen jeden Ton zur Probe ab.
- Audiodateien, Lautstärke, die Mindestdauer und ob Fragen läuten, stehen in `cordis.patch.yml`.

## Erneuter Versuch nach Wiederverbindung

Ein geschlossener Deckel kappt die Verbindung unter einem laufenden Turn: DSH wiederholt `TRANSPORT` / `TIMEOUT` fünfmal mit Backoff und hält dann an, bis du auf „Retry“ drückst. Diese Funktion **drückt diese Schaltfläche für dich, sobald das Netzwerk wieder da ist**.

- **Auslöser**: Ein Turn endete mit einem Netzwerkfehler (standardmäßig `TRANSPORT` / `TIMEOUT`), nachdem du Eingaben gesendet hattest und tatsächlich eine Modellanfrage versucht wurde. Benutzerabbrüche, wartende Freigaben, Rate-Limits und Serverfehler lösen ihn nie aus.
- **Wann er greift**: Alle 15 Sekunden führt das Plugin eine **TCP-Verbindungsprobe** zu `api.deepseek.com:443` aus — nur Handshake, keine Anfragedaten, kein Lesen von Sitzungsinhalten. Der erneute Versuch erfolgt bei der ersten erfolgreichen Probe. Timer sind während des Host-Schlafs ausgesetzt, sodass nach dem Aufwachen einfach weiter gewartet wird, bis das WLAN wirklich steht.
- **Wie er wiederholt**: genau wie die Schaltfläche Retry — eine **leere `retry`-Nachricht** lässt den fehlgeschlagenen Schritt erneut laufen. Es wird kein Text in die Unterhaltung injiziert, und abgeschlossene Tool-Aufrufe werden nicht erneut ausgeführt.
- **Budget**: höchstens **3** automatische Wiederholungen pro Fehler, gültig für **60 Minuten**. Eine von dir selbst gesendete Nachricht oder ein später erfolgreicher Turn setzt das Budget zurück. Subagent-Sitzungen bleiben unangetastet (deren übergeordnete Sitzung kümmert sich um den Fehler).
- **Aus bleibt aus**: Das Ausschalten des Schalters im Panel leert die Warteschlange sofort; ein Host-Neustart behält keine ausstehenden Wiederholungen.
- **Abhängigkeit**: benötigt den Dienst `sessionController` von DSH (in Desktop und Web vorhanden). Ohne ihn degradiert die Funktion still — Wachhalten und Ton funktionieren weiter.

## Kostenstatistik

Zeigt direkt im Gespräch, was jede Modellanfrage gekostet hat. Berechnet lokal aus den usage-Ereignissen des Hosts – Prompt- und Antwortinhalte werden nicht gelesen.

![Cost statistics schematic](../images/cost.en.svg)

- **Pro Runde**: Der Betrag der Runde (z. B. `¥0.0123`) steht in der Aktionsleiste unter der Antwort rechts neben der Nutzungsanzeige, nicht in einer eigenen Zeile. Subagenten-Kosten werden standardmäßig der erzeugenden Runde zugerechnet und im Detail als `Haupt / Sub / Gesamt` aufgeteilt.
- **Sitzungssumme**: Eine Kosten-Pille neben `activity` / `usage` unter dem Eingabefeld zeigt die Sitzungssumme inklusive des Subagenten-Baums; ihr Popover nutzt dieselbe Oberfläche wie die anderen Panels.
- **Der Betrag ist der Einstieg**: 200 ms Hover zeigen die Aufschlüsselung (Input-Miss / Hit / Cache-Write / Output, Peak / Off-Peak, Anfragen); Klick öffnet die Detailansicht pro Anfrage und die Rechenregeln – Modell, Zeit, die vier Token-Töpfe, Einzelpreise, Multiplikator und Endbetrag. Es gibt keinen „zum Aufklappen klicken"-Button.
- **Abrechnungsregeln**: Jede Anfrage wird mit dem Preis-/Kurs-Snapshot ihres Zeitpunkts berechnet, spätere Preisänderungen schreiben die Historie nicht um. Staffelpreise, Anfragegebühren, Multiplikatoren, CNY/USD und Cache-Lesen/-Schreiben werden unterstützt; intern wird in 1e-6-CNY-Ganzzahlen summiert und mit 4 Nachkommastellen angezeigt (unter `0.0001` als `<0.0001`). DeepSeek Peak/Off-Peak folgt **chinesischen gesetzlichen Arbeitstagen (inkl. Ausgleichswochenenden)**: Peak 09:00–12:00 und 14:00–18:00 Pekinger Zeit, Off-Peak zum halben Preis; `workdayRule` schaltet auf `official` oder `weekday`.
- **Automatisch aktualisierte Preise / Kurse / Kalender**: Täglich werden öffentliche Quellen zusammengesetzt – die offizielle DeepSeek-Preisseite (Markdown), die ECB-Referenzkurs-XML und gov.cn-Ferienhinweise. Ist eine offizielle Quelle nicht verfügbar, wird auf Community-Quellen (LiteLLM, holiday-cn) zurückgegriffen und die Quelle im Panel genannt; bei Fehlern bleibt der letzte gute Cache, eingebaute Daten 2025–2027 sind die letzte Reserve – **eine Preis-JSON muss nie von Hand gepflegt werden**. Aktualisierte Daten liegen in `pricing-cache.json`, ein Neustart funktioniert sofort.
- **Drittanbieter-Modelle**: Regeln passen auf provider/model jeder Anfrage (`assistant/message.source`). Gängige Modelle liefert die Community-Quelle als Listenpreis; Gateway-Aufschläge oder Privatpreise überschreibt man mit `cost.pricing.models` / `cost.pricing.file`; ein Modellwechsel mitten in der Sitzung lässt alte Runden auf ihren alten Regeln.
- **Schalter und Währung**: Das Kosten-Panel ist eine schreibgeschützte Statistik. Alle Einstellungen – Schalter „Kostenstatistik“, globale Anzeigewährung (CNY / TWD / HKD / USD / EUR / GBP / JPY / KRW / INR / IDR / THB / VND / RUB / TRY / PLN / SAR / AED / BRL) und Subagenten-Zurechnung – werden im Stay-Awake-Einstellungs-Panel geändert und in `state.json` gespeichert; Ausschalten blendet beide UIs aus und stoppt die Preisaktualisierung. Ist der Hauptschalter aus, wird auch die Kostenstatistik ausgeblendet (die Einstellung bleibt erhalten).
- **Unbepreiste Modelle**: Token werden weiter gezählt, der Betrag zeigt `—` mit Konfigurationshinweis; der Preis eines anderen Modells wird nie stillschweigend eingesetzt.
- **Datenschutz**: Gelesen werden nur Modellnamen und Token-Verbrauch aus Host-Ereignissen, nie Prompts oder Antworten; Gesprächsdaten werden an keine dritte Partei gesendet.

## Verhalten

- **Freigabe-Entprellung** (30 s): Das Ende des letzten Arbeitsvorgangs gibt nicht sofort frei; ein neuer Turn innerhalb des Fensters bricht die Freigabe ab.
- **Haltegrenze** (8 h): Die Sperre wird neu aufgebaut statt aufgegeben, damit tageslange Aufgaben unberührt bleiben.
- **Absturzsicherheit**: Die Sperre ist an den DSH-Hostprozess gebunden — `caffeinate -w <pid>` unter macOS, stdin-EOF unter Windows, ein Host-Watchdog unter Linux. Ein Host-Absturz kann den Rechner nie dauerhaft wach halten.
- **Wiederholungsleiter**: Ein unerwartetes Ende der Sperre wird mit 1s → 60s Backoff erneut versucht, nie aufgegeben und einmal pro Fehlerrunde protokolliert.
- **Abgleich**: Alle 60 Sekunden korrigiert die Live-Registry den Zustand und fängt verpasste Ereignisse und Plugin-Neuladungen auf.

## Screenshots

Die oben gezeigten Schemata werden pro Sprache erzeugt. Eine echte Aufnahme des laufenden Panels findet sich im [chinesischen README](../README.md#效果预览), da die GUI nur auf Chinesisch aufgenommen wurde.

## Oberfläche

**Statusleisten-Indikator im Composer** (unter dem Eingabefeld, nach den mitgelieferten Einträgen `activity` und `usage`):

![Statusleisten-Indikator](../images/indicator.de.svg)

**Einstellungs-Panel** (Klick auf den Indikator):

![Einstellungs-Panel](../images/panel.de.svg)

> Dies sind **Schemas**, gezeichnet nach dem realen Layout; die Farbpalette folgt dem aktiven DSH-Theme, und Wortlaut und Bedienelemente entsprechen der Implementierung. Echte Screenshots müssen aus einer laufenden GUI aufgenommen werden und sind noch nicht mitgeliefert.
>
> Die DSH-Plugin-Seite zeigt `docs/images/detail.en.svg` (eine textfreie Funktionsvorschau; `meta.detail` verweist auf `docs/DETAIL*.md`).

## Installation

**Voraussetzungen**: DSH 0.2.x (Desktop oder `dsh web`). Das Plugin hat keine Laufzeit-Abhängigkeiten von Drittanbietern und braucht keine Node-Toolchain.

Auf npm veröffentlicht: [`@laraveladmin/dsh-stay-awake@0.16.0`](https://www.npmjs.com/package/@laraveladmin/dsh-stay-awake)

### Option 1 — Installation von npm (empfohlen)

Führe dies in einer DSH-Sitzung aus:

```text
plugin_manager action: install_bundle target: @laraveladmin/dsh-stay-awake
```

Lade danach **die Sitzungsseite neu** (`Cmd + R` unter macOS, `Ctrl + R` unter Windows); der Indikator `☾ Wach bleiben · …` erscheint in der Statusleiste des Composers.

### Option 2 — Installation über Discover (selbst gehosteter Index)

DSH bringt keine Indexquelle mit. Füge die Indexdatei hinzu, die dieses npm-Paket veröffentlicht, und das Plugin erscheint in **Discover**:

1. Öffne **Plugins** → **Mehr** → **Experimentelle Plugins** und aktiviere **Benutzerdefinierte Plugin-Indizes**.
2. Öffne **Discover** → **Indexquelle hinzufügen** und füge Folgendes ein:

   ```text
   https://raw.githubusercontent.com/laraveladmin-cn/dsh-stay-awake/main/market/index.json
   ```

3. Suche nach „Wach bleiben“ oder `dsh-stay-awake` und installiere eine Version.

> Der Index ist ein Plugin-Market-Dokument im Format 1, wird mit jeder Veröffentlichung aktualisiert und mit dem Validator von DSH geprüft.
> Alternative: jsDelivr `https://cdn.jsdelivr.net/npm/@laraveladmin/dsh-stay-awake/market/index.json` (der Cache muss geleert werden, bevor eine neue Version sichtbar ist);
> oder eine versionsfeste Mirror-URL: `https://registry.npmmirror.com/@laraveladmin/dsh-stay-awake/0.16.0/files/market/index.json`

### Option 3 — Installation über die DSH-Oberfläche (lokales Quellverzeichnis)

Nutze dies, wenn du den Code ändern möchtest oder npm lieber vermeidest:

1. Klone das Repository:

   ```bash
   git clone https://gitee.com/laravel-admin/dsh-stay-awake.git
   ```

2. Öffne DSH und gehe zu **Plugins**.
3. Wähle **Plugin hinzufügen** und das geklonte Verzeichnis aus (das mit der `package.json`).
4. Lade nach der Installation **die Sitzungsseite neu** (`Cmd + R` unter macOS, `Ctrl + R` unter Windows).

### Option 4 — den Agenten bitten, es zu installieren

Sende dies an den Agenten in DSH:

> Installiere @laraveladmin/dsh-stay-awake im aktuellen DSH-Profil (oder klone https://gitee.com/laravel-admin/dsh-stay-awake und installiere es).

### Prüfungen nach der Installation

| Prüfung | Erwartet |
|---|---|
| Composer-Statusleiste | Der Indikator „Wach bleiben“ erscheint |
| Plugins-Seite | Ein Eintrag „Wach bleiben“, dessen Titel und Beschreibung der UI-Sprache folgen |
| macOS-Energiesperre | `pmset -g assertions \| grep caffeinate` zeigt einen Eintrag, solange eine Sitzung läuft |
| Freigabe im Leerlauf | Etwa 30 Sekunden nach dem Ende der Sitzung gibt derselbe Befehl nichts aus |

## Aktualisierung

Wie das Plugin aktualisiert wird, hängt von der Art der Installation ab:

| Installiert über | Aktualisierung |
|---|---|
| **npm / Plugin-Manager** (empfohlen) | Öffne **Plugins**: Die Symbolleiste meldet aktualisierbare Plugins, und die Karte zeigt **Update verfügbar**. Bestätige; `pluginManager.updateBundle` von DSH prüft, ob das Ziel existiert, ein Bundle deklariert und die laufende DSH-Version akzeptiert, und macht bei einem Fehler ein Rollback. Profile ohne HMR bitten um einen Neustart |
| **Discover (Indexquelle)** | Sobald der Index eine neuere Version listet, zeigt der Eintrag beide an; das Installieren der neuen Version aktualisiert sie |
| **Eine Git-Spezifikation** | Auf einen neuen Commit aktualisieren (DSH akzeptiert nur Git-Ziele, die an einen vollständigen Commit gebunden sind) |
| **Ein lokales Verzeichnis (`link:`)** | Keine Versionierung: `git pull`, das Plugin lädt per Hot-Reload neu; bei Aufforderung neu starten |

Wissenswert:

- **Einstellungen überleben**: Eine Aktualisierung ersetzt nur das Paket; die Konfiguration in `cordis.patch.yml` und die Zustandsdatei des Plugins (`~/.dsh/plugin-data/dsh-stay-awake/state.json`) bleiben erhalten.
- **Updates werden als exakte Version gespeichert**: DSH schreibt die exakt installierte Version und folgt damit nicht `latest`; die nächste Veröffentlichung erfordert ein weiteres manuelles Update.
- **Das Plugin prüft nie selbst auf Updates** — das ist Absicht, es verspricht keinen Netzwerkzugriff. Die Update-Erkennung gehört zum DSH-Plugin-Manager.
- Aktuelle Version: Die Fußzeile des Popovers zeigt `vX.Y.Z`; `npm view @laraveladmin/dsh-stay-awake version` zeigt die neueste veröffentlichte Version.

## Konfiguration

Überschreibe die Zeile anhand der id in der `cordis.patch.yml` des Profils:

```yaml
- id: stay-awake
  name: '@laraveladmin/dsh-stay-awake'
  config:
    enabled: true                # Hauptschalter
    scope: system                # system = Bildschirmschlaf zulassen; display = den Bildschirm auch anlassen
    releaseDelayMs: 30000        # Freigabe-Entprellung in ms, 0 = sofort freigeben
    maxHoldHours: 8              # Haltegrenze in Stunden, 0 = keine Grenze
    includeBackgroundJobs: true  # Hintergrundjobs mitzählen
    includeMaintenance: true     # manuelle /compact-Wartung mitzählen
    reconcileSeconds: 60         # Abgleichintervall, 0 = deaktiviert
    maxMaintenanceMinutes: 120   # wie lange ein Wartungsfenster offen bleiben darf
    caffeinatePath: /usr/bin/caffeinate   # nur macOS, erweitertes Override
    sound: true                  # Hauptschalter für Töne (Panel-Schalter)
    soundOnError: true           # anderer Ton bei Fehlern
    soundMinSeconds: 0          # unter dieser Dauer stumm, 0 = immer
    soundOnlyUserTasks: true     # autonome Runden ignorieren
    soundOnQuestion: true        # läuten, wenn eine Frage/Freigabe wartet (kein eigener Schalter)
    questionSound: ''            # eigene „Du bist dran“-Audiodatei (absoluter Pfad)
    questionRepeatSeconds: 20    # Ton wiederholen, solange unbeantwortet, 0 = einmal
    questionRepeatMaxMinutes: 10 # längstes Wiederholungsfenster
    language: null               # Override der Anzeigesprache, null = DSH folgen
    supportChannels:             # Spendenkanäle für die Ansicht „Unterstützen“ des Panels
      - { id: alipay, image: https://www.laraveladmin.cn/dist/img/alipay.jpg }
      - { id: wechat, image: https://www.laraveladmin.cn/dist/img/wxpay-2026.jpg }
      # Jeder Kanal kann optional fallbackImages haben: Fällt das Hauptbild aus, werden Mirrors der Reihe nach versucht (weiter unten im README beschrieben)
    questionPollMs: 1500         # wie oft auf ausstehende menschliche Eingaben geprüft wird
    soundVolume: 1               # 0-3, macOS/Linux
    successSound: ''             # eigene Datei für den Abschlusston (absoluter Pfad)
    errorSound: ''               # eigene Datei für den Fehlerton
    autoResume: true             # nach Wiederverbindung wiederholen (Panel-Schalter)
    autoResumeCodes: [TRANSPORT, TIMEOUT]   # Fehlercodes, die ihn auslösen
    autoResumeProbeHost: api.deepseek.com   # Ziel der Probe (TCP, keine Daten gesendet)
    autoResumeProbePort: 443
    autoResumeProbeIntervalMs: 15000        # Probeintervall
    autoResumeWindowMinutes: 60             # wie lange ein Fehler wiederholbar bleibt
    autoResumeMaxAttempts: 3                # automatische Wiederholungen pro Fehler
    cost:                       # Kostenstatistik (Schalter/Währung im Panel schreiben state.json)
      enabled: true             # Hauptschalter; aus blendet beide UIs aus und stoppt Preisupdates
      currency: CNY             # CNY / TWD / HKD / USD / EUR / GBP / JPY / KRW / INR / IDR / THB / VND / RUB / TRY / PLN / SAR / AED / BRL
      decimals: 4               # maximale Nachkommastellen
      timezone: Asia/Shanghai   # Zeitzone für Peak/Off-Peak und "heute"
      workdayRule: legal        # legal = gesetzliche Arbeitstage inkl. Ausgleichswochenenden; official = Mo–Fr minus Feiertage; weekday = nur Wochenende
      includeMaintenance: true  # Verbrauch während /compact mitzählen
      subagents: aggregate      # aggregate = in erzeugende Runde einrechnen und aufteilen; self-only = nur Hauptagent
      pricingUpdate:
        mode: auto              # auto = täglich aktualisieren; off = nur Cache/eingebaute Preise
        intervalHours: 24       # minimales Aktualisierungsintervall
      pricing:
        unknownModel: unpriced  # unbepreiste Modelle zeigen —; Token werden weiter gezählt
        file: ''                # optional: lokale Preis-JSON, überschreibt Auto-Quellen
        models: []              # optional: Inline-Preisregeln (match + Einzelpreise/Staffeln/Multiplikatoren)
```

Ungültige Werte fallen mit einer Warnung auf ihre Standardwerte zurück; eine fehlerhafte Konfiguration blockiert das Laden nie.

## Verwendung

**Im Alltag tust du nichts** — das Plugin entscheidet selbst. Dies sind die einzigen manuellen Aktionen, die du kennen musst.

### Status prüfen

- Die Beschriftung zeigt eines von: Hält, Hält nicht, Wird freigegeben, Fehler, Unbekannt.
- Ein Klick darauf öffnet das Einstellungs-Panel mit aktiven Quellen (Sitzungen / Wartung / Hintergrundjobs), Umfang, Backend, Haltedauer, Fehlergrund und Version.

### Einstellungs-Panel

Ein Klick auf das Symbol oder die Beschriftung „Wach bleiben“ öffnet ein Panel **über der Statusleiste**, mit derselben Oberfläche, demselben Radius, demselben Schatten und derselben Typografie wie die mitgelieferten Popovers `activity` / `usage`:

| Bedienelement | Wirkung |
|---|---|
| Aktiviert | Ausschalten gibt die Energiesperre sofort frei |
| Bildschirm schlafen lassen | Ein = nur Systemschlaf blockieren; aus = auch den Bildschirm anlassen |
| Töne | Ein Ton, wenn eine Aufgabe endet, fehlschlägt oder eine Antwort von dir braucht; drei Schaltflächen spielen jeden zur Probe ab |
| Nach Wiederverbindung wiederholen | Wiederholt den offline fehlgeschlagenen Turn, sobald das Netzwerk wieder da ist (standardmäßig an) |
| Anzeigesprache | DSH folgen oder die eigene Sprache des Plugins festlegen (19 Sprachen, Eigenname plus aktuelle) |
| Halten für | 30 Min. / 2 Std. / 4 Std. / 8 Std. / Dauerhaft / Abbrechen, für temporäres oder langes Wachhalten |
| Statusblock | Aktive Quellen, Umfang, Backend, Haltedauer, Fehlergrund |
| Fußzeile | Wo die erweiterten Optionen liegen, Unterstützen (Herz), Quellcode-Link, Version |
| Unterstützen | Das Herz öffnet die Spendenansicht: Registerkarten für Alipay / WeChat Pay, verzögert geladene Bilder, Klick auf einen QR-Code vergrößert ihn **in der App** (kein Browserwechsel), dazu ein expliziter Link zum Öffnen des Originals |

Die Einstellungen **Aktiviert** und **Bildschirm schlafen lassen** werden in `~/.dsh/plugin-data/dsh-stay-awake/state.json` gespeichert und überstehen einen Neustart; alles andere bleibt in `cordis.patch.yml` (die Patch-Ebene liefert die Standardwerte, das Panel überschreibt sie). Drücke `Esc` oder klicke außerhalb, um zu schließen.

### Die Konfiguration ändern

Bearbeite die `cordis.patch.yml` des Profils wie oben gezeigt; das Speichern lädt das Plugin per Hot-Reload neu. Wenn es nicht wirkt, starte DSH neu.

### Vorübergehend ausschalten

Setze `enabled: false` oder deaktiviere das Plugin auf der Plugins-Seite. Beides gibt die Energiesperre **sofort** frei, ohne auf die 30-sekündige Entprellung zu warten.

### Deinstallieren

Entferne das Bundle auf der Plugins-Seite; die Energiesperre wird mit ihm freigegeben, und es bleibt kein Prozess zurück.

## Überprüfung

Der Indikator sitzt in der Statusleiste des Composers, nach den mitgelieferten Einträgen `activity` und `usage`. Er meldet eines von: Hält, Hält nicht, Wird freigegeben, Fehler, Unbekannt (Host nicht erreichbar) oder Aus. **Klicke darauf, um das Einstellungs-Panel zu öffnen.**

```bash
# macOS: genau eine Energiesperre während der Arbeit, keine Ausgabe im Leerlauf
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

## Grenzen und Einschränkungen

**Was kein Userspace-Werkzeug blockieren kann**: den Ruhezustand beim Schließen des Deckels, manuellen Ruhezustand, den Ruhezustand bei kritischem Akkustand und MDM-Richtlinien. Unter macOS läuft ein geschlossener Deckel nur im Clamshell-Modus weiter (Stromanschluss plus externes Display). In WSL kann das Plugin nur die Distribution hemmen, nicht den Windows-Host.

**Prüfumfang**: macOS ist die Abnahmeplattform des Autors auf echter Hardware; die [Verifikationsaufzeichnung](https://gitee.com/laravel-admin/dsh-stay-awake/blob/main/docs/VERIFICATION.md) (chinesisch) enthält Belege für jeden Einzelfall. Windows und Linux werden mit Implementierungen und Unit-Tests ausgeliefert, ihre Energiewirkung muss aber auf der jeweiligen Maschine bestätigt werden. Ein Versionshinweis wird „implementiert“ niemals als „verifiziert“ darstellen.

**Kompatibilität**: `package.json` deklariert `engines.dsh: >=0.2.0`, was der Plugin-Market für sein Kompatibilitäts-Badge nutzt; ältere DSH-Versionen werden abgelehnt.

**Lokale Schreibzugriffe und Netzwerk**: genau eine Zustandsdatei, `~/.dsh/plugin-data/dsh-stay-awake/state.json` (die Einstellungen des Panels). Das Plugin ändert keine System-Energiepläne, fordert keine Berechtigungen an, liest keine Sitzungsinhalte und nutzt das Netzwerk nicht für Update-Prüfungen. Die einzige ausgehende Aktion ist die **TCP-Erreichbarkeitsprobe** (standardmäßig `api.deepseek.com:443`, nur Handshake, keine Daten), solange „Nach Wiederverbindung wiederholen“ aktiviert ist; das Ausschalten dieses Schalters beendet sie.

## Anzeigesprache

Das Panel hat eine Auswahl **Anzeigesprache** als letzte Zeile des Schalterbereichs:

- **DSH folgen** ist die Standardeinstellung: Das Plugin folgt der DSH-Sprache, und die Option zeigt die aktuelle an (`DSH folgen · 日本語`).
- Die Wahl einer Sprache **überschreibt** die DSH-Sprache nur für dieses Plugin — der Rest von DSH behält seine eigene Sprache. Die Auswahl gilt sofort und wird in `~/.dsh/plugin-data/dsh-stay-awake/state.json` gespeichert, sodass sie Aktualisierungen und Neustarts übersteht.
- Die erneute Auswahl von „DSH folgen“ stellt das automatische Verhalten wieder her.
- Jede Option wird als `Eigenname（aktuelle Oberflächensprache）`, z. B. `English（英语）` in einer chinesischen Oberfläche und `简体中文（Simplified Chinese）` in einer englischen; die Namen liegen in `i18n/language-names.json` (vollständige 19×19-Tabelle, abgestimmt auf hyperf-admins `common.locales` und um Niederländisch/Polnisch/Thailändisch erweitert).
- Die Liste stammt aus `i18n/<locale>.json` und umfasst **19 Sprachen**: Vereinfachtes und traditionelles Chinesisch, Englisch, Japanisch, Koreanisch, Deutsch, Spanisch, Französisch, Italienisch, Portugiesisch, Russisch, Niederländisch, Polnisch, Türkisch, Thailändisch, Hindi, Indonesisch, Vietnamesisch und Arabisch.
- `zh-CN / zh-Hans → vereinfacht`, `zh-TW / zh-HK → traditionell`, andere Sprachen werden über das Sprachpräfix zugeordnet, unbekannte fallen auf Englisch zurück.
- Die Textrichtung folgt der **effektiven** Sprache: Beim Überschreiben auf Arabisch wechselt das Panel auf RTL, während der Rest von DSH LTR bleibt.

## Internationalisierung

- Die Oberfläche umfasst **19 Sprachen**: Vereinfachtes und traditionelles Chinesisch, Englisch, Japanisch, Koreanisch, Deutsch, Spanisch, Französisch, Italienisch, Portugiesisch, Russisch, Niederländisch, Polnisch, Türkisch, Thailändisch, Hindi, Indonesisch, Vietnamesisch und Arabisch.
- Das Plugin verwaltet seine Sprache selbst (siehe Anzeigesprache oben): Standardmäßig folgt es der DSH-Sprache, und das Panel kann eine eigene Sprache festlegen. Es fügt dem globalen Menü von DSH keine Sprachen mehr hinzu und registriert keine gemeinsamen Wörterbücher, sodass sich sonst nichts in der GUI ändert.
- Die Übersetzungen liegen in `i18n/<locale>.json`; `npm run i18n` erzeugt die eingebetteten Wörterbücher, und Tests erzwingen einen identischen Schlüsselsatz, keine leeren Werte, keine CJK-Reste in Sprachen mit lateinischer Schrift und dass das erzeugte Bundle mit den Quellen übereinstimmt.
- **Arabisch ist von rechts nach links** (`dir="rtl"`, logische Ausrichtung, das Panel öffnet sich von der rechten Kante des Auslösers aus); lateinische Fragmente wie `v0.6.1` behalten ihre eigene Richtung über `dir="auto"`.
- **Übersetzungen sind KI-Erstentwürfe**, nicht von Muttersprachlern geprüft; Korrekturen über einen PR an der passenden `i18n/<locale>.json` (danach `npm run i18n`) sind willkommen.

## Entwicklung

```bash
node --test test/*.test.js              # 134 Unit-, Wiring- und i18n-Tests; keine DSH-Laufzeit nötig
node --test test/integration/*.test.js  # macOS-Integrationstests (echtes caffeinate + Kernel-Ledger)
```

Struktur:

```
index.js          Host-Einstieg: Ereignisverdrahtung, Abgleich, Route, Lebenszyklus
client.js         Browser-Hälfte: Indikator, Panel und Support-Ansicht (19 beim Build eingebettete Wörterbücher)
lib/config.js     Konfigurationsprüfung und Standardwerte
lib/activity.js   Aktivitätsbuchhaltung (reine Datenstruktur)
lib/controller.js Zustandsmaschine der Energiesperre (injizierbare Uhr und Energie)
lib/platform.js   Befehlserzeugung je Plattform (reine Funktionen)
lib/power.js      Lebenszyklus des Sperrprozesses
lib/resume.js     Eignung für Netzwerkfehler-Wiederholung (spiegelt conversationContinuation)
lib/probe.js      TCP-Erreichbarkeitsprobe
lib/auto-resume.js Wiederholungsplaner nach Rückkehr des Netzwerks
lib/server.js     Statusroute gleicher Herkunft
i18n/             Übersetzungsquellen (ein JSON pro Sprache + eine Namenstabelle)
scripts/build-i18n.mjs  erzeugt die eingebetteten Wörterbücher und locale/<locale>.json
docs/DETAIL*.md   Dokumente der Plugin-Detailseite (indicator + panel + detail)
docs/images/detail.en.svg  Vorschau der Plugin-Detailseite
docs/REQUIREMENTS.md  Anforderungen und Abnahmekriterien
docs/VERIFICATION.md  Verifikationsaufzeichnung auf echter Hardware und bekannte Lücken
test/             Unit- und Wiring-Tests
test/integration/ Integrationstests (macOS)
```

## Veröffentlichung (Maintainer)

```bash
npm login --registry https://registry.npmjs.org   # erfordert Zugriff auf den Scope @laraveladmin
npm publish                                        # package.json setzt publishConfig: public + npmjs-Registry
```

`npm pack --dry-run` zeigt den Inhalt des Tarballs (etwa 20 Dateien, Tests ausgenommen).

## Mitdiskutieren

Fragen, Feedback oder einfach Lust, über DSH-Plugins zu sprechen? Tritt der LaravelAdmin-QQ-Gruppe bei: **391528810**.

<img src="https://cdn.jsdelivr.net/gh/laraveladmin-cn/dsh-stay-awake@main/docs/images/qq-group.png" width="320" alt="QR-Code der LaravelAdmin-QQ-Gruppe">

## Das Projekt unterstützen

Wenn dir „Wach bleiben“ hilft, kannst du dem Autor einen Kaffee spendieren. Spenden sind völlig freiwillig und **ändern weder die Lizenz noch die Funktionen oder den Update-Rhythmus**, und sie schalten nichts frei.

<p align="center">
  <a href="https://www.laraveladmin.cn/dist/img/alipay.jpg"><img src="https://www.laraveladmin.cn/dist/img/alipay.jpg" width="200" alt="Alipay-Spenden-QR-Code"></a>
  <a href="https://www.laraveladmin.cn/dist/img/wxpay-2026.jpg"><img src="https://www.laraveladmin.cn/dist/img/wxpay-2026.jpg" width="200" alt="WeChat-Pay-Spenden-QR-Code"></a>
</p>

> Das Panel hat denselben Einstieg (Herzsymbol in der Fußzeile → Unterstützen); Bilder werden erst geladen, wenn diese Ansicht geöffnet wird. Einen Zahlungskanal hinzuzufügen ist eine Zeile unter `supportChannels` in `cordis.patch.yml` (`id` / `image`, optional `label` und `url`); der Text der Registerkarte wird aus `support.channel.<id>` gelesen und fällt auf `label` oder `id` zurück.

## Lizenz

Veröffentlicht unter der [MIT](https://gitee.com/laravel-admin/dsh-stay-awake/blob/main/LICENSE)-Lizenz: frei verwenden, ändern, weitergeben und verkaufen, solange der Urheberrechts- und Erlaubnishinweis erhalten bleibt.
