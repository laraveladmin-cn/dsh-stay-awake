# Wakker blijven · 守夜

**Een DeepSeek Harness-plug-in die de machine alleen wakker houdt zolang er onbeheerd werk loopt, en daarna automatisch vrijgeeft.**

[简体中文](../README.md) · [繁體中文](zh-Hant.md) · [English](en.md) · [العربية](ar.md) · [Deutsch](de.md) · [Español](es.md) · [Français](fr.md) · [हिन्दी](hi.md) · [Bahasa Indonesia](id.md) · [Italiano](it.md) · [日本語](ja.md) · [한국어](ko.md) · **Nederlands** · [Polski](pl.md) · [Português](pt.md) · [Русский](ru.md) · [ไทย](th.md) · [Türkçe](tr.md) · [Tiếng Việt](vi.md)

*Machineondersteunde vertaling; de Chinese README is leidend.*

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

## Waarom dit bestaat

Lange DSH-taken sterven stilletjes wanneer de machine door inactiviteit in slaap valt: processen worden opgeschort, streams vallen weg, modelverzoeken verlopen en achtergrondbuilds stoppen halverwege. Het besturingssysteem kan niet zien dat het werk nog leeft — **Stay awake** wel. De plug-in houdt de energieclaim van het systeem vast zolang er werk loopt en laat los wanneer er geen werk is, zodat je nooit hoeft te onthouden hem aan of uit te zetten.

## Wat als werk telt

De meeste bestaande plug-ins stellen "een taak" gelijk aan "een sessie in de status running". DSH kent minstens drie toestanden waarin **de sessie niet draait, maar het werk doorgaat**:

| Bron | Signaal | Waarom eigen afhandeling nodig is |
|---|---|---|
| Lopende agentbeurten | `agent/status` + `ctx.agents.list()` | Het hoofdpad: streaminguitvoer en gereedschapsuitvoering |
| Achtergrondtaken | `ctx.jobs` plus duurzame gebeurtenissen `job/registered` / `job/settled` | `run_in_background` blijft draaien nadat de agent inactief is |
| Onderhoud | sessiegebeurtenissen `compaction/start` → `compaction/end` | `Agent.status` meldt inactief tijdens een handmatige `/compact` |

De regel is een pure functie: `wanted = enabled && (agents + maintenance + jobs > 0)`. Precies één energieclaim van het systeem wordt procesbreed vastgehouden.

## Geluiden

Drie momenten krijgen elk één signaal, afgespeeld op de machine die de DSH-host uitvoert — ze bereiken je ook wanneer het venster geminimaliseerd is.

- **Klaar**: één klank per werksegment (van de start van het werk tot alles klaar is), inclusief achtergrondtaken en meerdere sessies. Standaard `Glass`.
- **Je drukte op stop**: stil. Je zit achter het toetsenbord en een "klaar"-klank zou een leugen zijn.
- **Doelen / autonoom werk**: voltooiing van fasen blijft stil; het hele doel klinkt één keer wanneer het wordt ontwapend; een vraag of goedkeuring tussendoor klinkt nog steeds.
- **Mislukt**: alleen wanneer de beurt **echt een fout gaf** (`error`). Een stop die je zelf indrukte, een afgewezen goedkeuring, een subagent die door zijn ouder wordt gestopt, `max-tokens` of `forked` tellen niet; als een werksegment meerdere beurten bevat, beslist de **laatste gewone-sessiebeurt**, zodat een opnieuw geslaagde poging niet langer het faalsignaal laat klinken.
- **Jouw beurt**: de agent stelde een vraag (`ask_user_question`) of een gereedschapsaanroep wacht op goedkeuring — klinkt onmiddellijk, standaard `Ping`. Dit is het enige signaal dat kan afgaan terwijl de beurt nog open is; zonder dit signaal zou de agent in stilte op je wachten. Het wordt gedetecteerd door elke 1,5 seconde `sessionState.pendingInput` van de host te lezen (lokaal, geen netwerk). Eén kort signaal is makkelijk te missen, daarom **herhaalt het zich elke 20 seconden tot je antwoordt** (maximaal 10 minuten) en stopt het zodra de vraag is beantwoord.
- Segmenten korter dan 20 seconden blijven stil; autonome doel- en geplande rondes blijven stil (vragen en goedkeuringen klinken nog wel).
- De hoofdschakelaar **Geluiden** in het paneel dekt alle drie; drie kleine knoppen (Klaar / Fout / Melding) beluisteren elk signaal.
- Geluidsbestanden, volume, de minimale duur en of vragen klinken staan in `cordis.patch.yml`.

## Opnieuw proberen na herverbinden

Een gesloten deksel verbreekt de verbinding tijdens een lopende beurt: DSH probeert `TRANSPORT` / `TIMEOUT` vijf keer opnieuw met backoff, stopt dan en wacht tot je op Retry drukt. Deze functie **drukt die knop voor je in zodra het netwerk terug is**.

- **Aanleiding**: een beurt eindigde met een netwerkfout (standaard `TRANSPORT` / `TIMEOUT`) nadat je invoer had gestuurd en er echt een modelverzoek was geprobeerd. Door de gebruiker afgebroken beurten, wachtende goedkeuringen, snelheidslimieten en serverfouten activeren het nooit.
- **Wanneer het in actie komt**: elke 15 seconden doet de plug-in een **TCP-verbindingsprobe** naar `api.deepseek.com:443` — alleen handshake, geen verzoekgegevens, geen sessie-inhoud wordt gelezen. De nieuwe poging volgt bij de eerste geslaagde probe. Timers worden opgeschort terwijl de host slaapt, dus na het ontwaken blijft het gewoon wachten tot wifi echt actief is.
- **Hoe het opnieuw probeert**: precies zoals de knop Retry — een **leeg `retry`-bericht** voert de mislukte stap opnieuw uit. Er wordt geen tekst in het gesprek geïnjecteerd en voltooide gereedschapsaanroepen worden niet herhaald.
- **Budget**: maximaal **3** automatische nieuwe pogingen per fout, geldig gedurende **60 minuten**. Een bericht dat je zelf stuurt, of een latere geslaagde beurt, reset het budget. Subagentsessies blijven met rust (hun ouder is eigenaar van de fout).
- **Uit is uit**: de schakelaar in het paneel uitzetten wist de wachtrij onmiddellijk; een herstart van de host bewaart geen openstaande nieuwe pogingen.
- **Afhankelijkheid**: vereist de `sessionController`-service van DSH (aanwezig in Desktop en Web). Zonder deze service degradeert de functie stil — wakker houden en het geluid blijven werken.

## Kostenstatistieken

Laat in het gesprek zien wat elk modelverzoek kost. De berekening gebeurt lokaal op basis van de `usage`-gebeurtenissen die de host al uitzendt; prompts en antwoorden worden niet gelezen.

![Cost statistics schematic](../images/cost.en.svg)

- **Per beurt**: het bedrag van de beurt (bijv. `¥0.0123`) staat in de actiebalk onder het antwoord, rechts van het gebruik, niet op een aparte regel. Subagent-kosten worden bij de aanmakende beurt opgeteld en in het detail verdeeld als `hoofd / sub / totaal`.
- **Sessietotaal**: een kostenpil naast `activity` / `usage` onder het invoerveld toont het sessietotaal (inclusief de subagent-boom); de popover gebruikt dezelfde oppervlakte als de andere panelen.
- **Het bedrag is de ingang**: 200 ms hover toont de subtotalen (invoer miss / hit / cache-schrijf / uitvoer, piek / dal, verzoeken); klikken opent het detail per verzoek en de rekenregels — model, tijd, de vier token-buckets, eenheidsprijzen, multiplier en eindbedrag. Er is geen knop "klik om uit te klappen".
- **Factureringsregels**: elk verzoek wordt berekend met de prijs- en wisselkoerssnapshot van dat moment, dus latere prijswijzigingen herschrijven de historie niet. Staffels, kosten per verzoek, multipliers, CNY/USD en cache-lezen/-schrijven worden ondersteund; intern wordt opgeteld in 1e-6 CNY-gehele getallen en getoond met 4 decimalen (onder `0.0001` verschijnt `<0.0001`). DeepSeek-piek/dal volgt **Chinese wettelijke werkdagen (inclusief inhaaldagen in het weekend)**: piek 09:00–12:00 en 14:00–18:00 Pekingse tijd, dal voor de halve prijs; `workdayRule` kan naar `official` of `weekday`.
- **Automatisch bijgewerkte prijzen / koersen / kalender**: dagelijks stelt de plugin openbare bronnen samen — de officiële DeepSeek-prijspagina (Markdown), de ECB-referentekoers-XML en de feestdagberichten van gov.cn. Is een officiële bron niet beschikbaar, dan valt hij terug op communitybronnen (LiteLLM, holiday-cn) en vermeldt de bron in het paneel; bij fouten blijft de laatste goede cache staan en ingebouwde gegevens 2025–2027 zijn het laatste redmiddel, dus **er is nooit een prijs-JSON om met de hand bij te houden**. Bijgewerkte gegevens worden in `pricing-cache.json` bewaard, zodat een herstart direct werkt.
- **Diensten van derden**: regels matchen op de provider/model van elk verzoek (`assistant/message.source`). Gangbare modellen komen als list price van de communitybron; gateway-opslagen of privéprijzen overschrijf je met `cost.pricing.models` / `cost.pricing.file`; bij een modelwissel midden in een sessie houden oude beurten hun oude regels.
- **Schakelaar en valuta**: het kostenpaneel is alleen-lezen. Alle voorkeuren — schakelaar "Kostenstatistieken", globale valuta (CNY / TWD / HKD / USD / EUR / GBP / JPY / KRW / INR / IDR / THB / VND / RUB / TRY / PLN / SAR / AED / BRL) en subagent-toerekening — stel je in het Stay Awake-instellingenpaneel in en worden in `state.json` opgeslagen; uitschakelen verbergt beide UI's en stopt de prijsupdates. Staat de hoofdschakelaar uit, dan worden de kostenstatistieken ook verborgen (de voorkeur blijft bewaard).
- **Modellen zonder prijs**: tokens worden toch geteld en het bedrag toont `—` met een configuratietip; de prijs van een ander model wordt nooit stilzwijgend ingevuld.
- **Privacy**: alleen modelnamen en tokenverbruik uit host-gebeurtenissen worden gelezen; prompts en antwoorden worden nooit aangeraakt en er gaan geen gespreksgegevens naar derden.

## Gedrag

- **Vrijgave-debounce** (30 s): het einde van het laatste werkitem geeft niet onmiddellijk vrij; een nieuwe beurt binnen het venster annuleert de vrijgave.
- **Vasthoudlimiet** (8 u): de energieclaim wordt opnieuw opgebouwd in plaats van opgegeven, zodat taken van een hele dag onaangetast blijven.
- **Crashbestendigheid**: de energieclaim is gebonden aan het DSH-hostproces — `caffeinate -w <pid>` op macOS, stdin EOF op Windows, een host-watchdog op Linux. Een crash van de host kan de machine nooit voorgoed wakker houden.
- **Pogingenladder**: een onverwachte beëindiging van de energieclaim wordt opnieuw geprobeerd met backoff van 1 s → 60 s, geeft nooit op en logt één keer per foutronde.
- **Reconciliatie**: elke 60 seconden corrigeert het live register de toestand, inclusief gemiste gebeurtenissen en herladen plug-ins.

## Schermafbeeldingen

De schema's hierboven worden per taal gegenereerd. Een echte opname van het draaiende paneel staat in de [Chinese README](../README.md#效果预览), omdat de GUI alleen in het Chinees is vastgelegd.


## Interface

**Statusbalkindicator in de composer** (onder het invoerveld, na de meegeleverde items `activity` en `usage`):

![Statusbalkindicator](../images/indicator.nl.svg)

**Instellingenpaneel** (klik op de indicator):

![Instellingenpaneel](../images/panel.nl.svg)

> Dit zijn **schema's** getekend naar de echte indeling; het palet volgt het actieve DSH-thema en de bewoording en bediening komen overeen met de implementatie. Echte schermafbeeldingen moeten worden gemaakt vanuit een draaiende GUI en zijn nog niet meegeleverd.
>
> De DSH-plug-inpagina toont `docs/images/detail.en.svg` (een tekstvrije functiepreview; `meta.detail` wijst naar `docs/DETAIL*.md`).

## Installatie

**Vereisten**: DSH 0.2.x (Desktop of `dsh web`). De plug-in heeft geen externe runtimeafhankelijkheden en heeft geen Node-toolchain nodig.

Gepubliceerd op npm: [`@laraveladmin/dsh-stay-awake@0.16.0`](https://www.npmjs.com/package/@laraveladmin/dsh-stay-awake)

### Optie 1 — installeren via npm (aanbevolen)

Voer dit uit in een DSH-sessie:

```text
plugin_manager action: install_bundle target: @laraveladmin/dsh-stay-awake
```

**Herlaad daarna de sessiepagina** (`Cmd + R` op macOS, `Ctrl + R` op Windows); de indicator `☾ Wakker blijven · …` verschijnt in de statusbalk van de composer.

### Optie 2 — installeren via Discover (eigen indexbron)

DSH levert geen indexbron mee. Voeg het indexbestand toe dat dit npm-pakket publiceert en de plug-in verschijnt in **Discover**:

1. Open **Plug-ins** → **Meer** → **Experimentele plug-ins** en zet **Eigen plug-inindexen** aan.
2. Open **Discover** → **Indexbron toevoegen** en plak:

   ```text
   https://raw.githubusercontent.com/laraveladmin-cn/dsh-stay-awake/main/market/index.json
   ```

3. Zoek naar "Stay awake" of `dsh-stay-awake` en installeer een versie.

> De index is een document in plug-inmarktformaat 1, bijgewerkt bij elke release en gevalideerd met de validator van DSH zelf.
> Alternatief: jsDelivr `https://cdn.jsdelivr.net/npm/@laraveladmin/dsh-stay-awake/market/index.json` (de cache moet worden geleegd voordat een nieuwe release zichtbaar wordt);
> of een mirror-URL met vastgezette versie: `https://registry.npmmirror.com/@laraveladmin/dsh-stay-awake/0.16.0/files/market/index.json`

### Optie 3 — installeren via de DSH-interface (lokale bronmap)

Gebruik dit wanneer je de code wilt aanpassen of liever geen npm gebruikt:

1. Kloon de repository:

   ```bash
   git clone https://gitee.com/laravel-admin/dsh-stay-awake.git
   ```

2. Open DSH en ga naar **Plug-ins**.
3. Kies **Plug-in toevoegen** en selecteer de gekloonde map (de map die `package.json` bevat).
4. **Herlaad na de installatie de sessiepagina** (`Cmd + R` op macOS, `Ctrl + R` op Windows).

### Optie 4 — de agent laten installeren

Stuur dit naar de agent in DSH:

> Installeer @laraveladmin/dsh-stay-awake in het huidige DSH-profiel (of kloon https://gitee.com/laravel-admin/dsh-stay-awake en installeer het).

### Controles na installatie

| Controle | Verwachting |
|---|---|
| Statusbalk van de composer | De indicator "Stay awake" verschijnt |
| Plug-ins-pagina | Een rij "Stay awake" waarvan titel en beschrijving de interfacetaal volgen |
| Energieclaim op macOS | `pmset -g assertions \| grep caffeinate` toont een item terwijl een sessie draait |
| Vrijgave bij inactiviteit | Ongeveer 30 seconden na het einde van de sessie drukt dezelfde opdracht niets af |

## Bijwerken

Hoe de plug-in wordt bijgewerkt, hangt af van de installatiemethode:

| Geïnstalleerd vanuit | Hoe bij te werken |
|---|---|
| **npm / plug-inbeheer** (aanbevolen) | Open **Plug-ins**: de werkbalk meldt bij te werken plug-ins en de kaart toont **Update beschikbaar**. Bevestig; `pluginManager.updateBundle` van DSH controleert of het doel bestaat, een bundel aangeeft en de draaiende DSH-versie accepteert, en draait bij een fout terug. Profielen zonder HMR vragen om een herstart |
| **Discover (indexbron)** | Zodra de index een nieuwere versie vermeldt, toont de vermelding beide; de nieuwe versie installeren werkt bij |
| **Een Git-specificatie** | Werk bij naar een nieuwe commit (DSH accepteert alleen Git-doelen die aan een volledige commit zijn vastgezet) |
| **Een lokale map (`link:`)** | Geen versionering: `git pull`, de plug-in herlaadt heet; herstart als daarom wordt gevraagd |

Goed om te weten:

- **Instellingen blijven behouden**: een update vervangt alleen het pakket; de `cordis.patch.yml`-configuratie en het statusbestand van de plug-in (`~/.dsh/plugin-data/dsh-stay-awake/state.json`) blijven bewaard.
- **Updates worden als exacte versie opgeslagen**: DSH schrijft de exact geïnstalleerde versie, dus volgt niet `latest`; de volgende release vereist weer een handmatige update.
- **De plug-in controleert nooit zelf op updates** — bewust, hij belooft geen netwerktoegang. Het detecteren van updates is de taak van de DSH-plug-inbeheerder.
- Huidige versie: de voettekst van de popover toont `vX.Y.Z`; `npm view @laraveladmin/dsh-stay-awake version` toont de laatst gepubliceerde.

## Configureren

Overschrijf de rij op id in de `cordis.patch.yml` van het profiel:

```yaml
- id: stay-awake
  name: '@laraveladmin/dsh-stay-awake'
  config:
    enabled: true                # hoofdschakelaar
    scope: system                # system = schermslaap toestaan; display = ook het scherm aanhouden
    releaseDelayMs: 30000        # debounce voor vrijgave in ms, 0 = onmiddellijk vrijgeven
    maxHoldHours: 8              # vasthoudlimiet in uren, 0 = geen limiet
    includeBackgroundJobs: true  # achtergrondtaken meetellen
    includeMaintenance: true     # handmatig /compact-onderhoud meetellen
    reconcileSeconds: 60         # reconciliatie-interval, 0 = uitgeschakeld
    maxMaintenanceMinutes: 120   # maximale duur dat een onderhoudsblok open mag blijven
    caffeinatePath: /usr/bin/caffeinate   # alleen macOS, geavanceerde overschrijving
    sound: true                  # hoofdschakelaar voor geluiden (paneelschakelaar)
    soundOnError: true           # ander geluid voor fouten
    soundMinSeconds: 0          # stil onder deze duur, 0 = altijd
    soundOnlyUserTasks: true     # autonome rondes negeren
    soundOnQuestion: true        # klinken wanneer een vraag/goedkeuring wacht (geen aparte schakelaar)
    questionSound: ''            # eigen geluidsbestand voor "jouw beurt" (absoluut pad)
    questionRepeatSeconds: 20    # signaal herhalen zolang onbeantwoord, 0 = één keer
    questionRepeatMaxMinutes: 10 # langste herhaalvenster
    language: null               # overschrijving van de interfacetaal, null = DSH volgen
    supportChannels:             # donatiekanalen voor de Steunen-weergave van het paneel
      - { id: alipay, image: https://www.laraveladmin.cn/dist/img/alipay.jpg }
      - { id: wechat, image: https://www.laraveladmin.cn/dist/img/wxpay-2026.jpg }
      # elk kanaal kan fallbackImages opgeven: spiegels die in volgorde worden geprobeerd als de hoofdafbeelding faalt (hieronder in de README toegelicht)
    questionPollMs: 1500         # hoe vaak er op openstaande menselijke invoer wordt gecontroleerd
    soundVolume: 1               # 0-3, macOS/Linux
    successSound: ''             # eigen voltooiingsbestand (absoluut pad)
    errorSound: ''               # eigen foutbestand
    autoResume: true             # opnieuw proberen na herverbinden (paneelschakelaar)
    autoResumeCodes: [TRANSPORT, TIMEOUT]   # foutcodes die het activeren
    autoResumeProbeHost: api.deepseek.com   # probe-doel (TCP, er worden geen gegevens verstuurd)
    autoResumeProbePort: 443
    autoResumeProbeIntervalMs: 15000        # probe-interval
    autoResumeWindowMinutes: 60             # hoe lang een fout opnieuw geprobeerd kan worden
    autoResumeMaxAttempts: 3                # automatische nieuwe pogingen per fout
    cost:                       # kostenstatistieken (schakelaar/valuta in het paneel schrijven state.json)
      enabled: true             # hoofdschakelaar; uit verbergt beide UI's en stopt prijsupdates
      currency: CNY             # CNY / TWD / HKD / USD / EUR / GBP / JPY / KRW / INR / IDR / THB / VND / RUB / TRY / PLN / SAR / AED / BRL
      decimals: 4               # maximaal aantal decimalen
      timezone: Asia/Shanghai   # tijdzone voor piek/dal en "vandaag"
      workdayRule: legal        # legal = wettelijke werkdagen incl. inhaaldagen; official = ma-vr min feestdagen; weekday = alleen weekend
      includeMaintenance: true  # verbruik tijdens /compact meetellen
      subagents: aggregate      # aggregate = bij de aanmakende beurt optellen en splitsen; self-only = alleen hoofdagent
      pricingUpdate:
        mode: auto              # auto = dagelijks bijwerken; off = alleen cache/ingebouwde prijzen
        intervalHours: 24       # minimale update-interval
      pricing:
        unknownModel: unpriced  # modellen zonder prijs tonen —; tokens worden toch geteld
        file: ''                # optioneel: lokale prijs-JSON die de automatische bronnen overschrijft
        models: []              # optioneel: inline prijsregels (match + eenheidsprijzen/staffels/multipliers)
```

Ongeldige waarden vallen met een waarschuwing terug op hun standaardwaarden; een slechte configuratie blokkeert het laden nooit.

## Gebruik

**Dagelijks doe je niets** — de plug-in beslist zelf. Dit zijn de enige handmatige acties die je moet kennen.

### De status controleren

- Het label leest een van: Vasthouden, Houdt niet vast, Vrijgeven, Fout, Onbekend.
- Klik erop om het instellingenpaneel te openen: Actieve bronnen (Sessies / Onderhoud / Achtergrondtaken), Bereik, Backend, Vastgehouden, Reden en versie.

### Instellingenpaneel

Klikken op het pictogram of op het label "Stay awake" opent een paneel **boven de statusbalk**, met dezelfde oppervlakte, radius, schaduw en typografie als de meegeleverde popovers `activity` / `usage`:

| Bediening | Effect |
|---|---|
| Ingeschakeld | Uitzetten geeft de energieclaim onmiddellijk vrij |
| Schermslaap toestaan | Aan = alleen systeemslaap blokkeren; uit = ook het scherm aanhouden |
| Geluiden | Eén signaal wanneer een taak eindigt, mislukt of jouw antwoord nodig heeft; drie knoppen beluisteren elk signaal |
| Opnieuw proberen na herverbinden | Probeert de beurt die offline mislukte opnieuw zodra het netwerk terug is (standaard aan) |
| Weergavetaal | DSH volgen of de eigen taal van de plug-in vastzetten (19 talen, eigen naam plus de huidige) |
| Vasthouden | 30 min / 2 uur / 4 uur / 8 uur / Altijd / Annuleren, voor tijdelijk of langdurig vasthouden |
| Statusblok | Actieve bronnen, Bereik, Backend, Vastgehouden, Reden |
| Voettekst | Geavanceerde opties in cordis.patch.yml, Steunen (hart), Open de bronrepository, Bekijk deze versie op npm, versie |
| Steunen | Het hart opent de donatieweergave: tabbladen Alipay / WeChat Pay, lui geladen afbeeldingen, klik op een QR om hem **in de app** te vergroten (geen sprong naar de browser), plus een expliciete link "Origineel openen" |

De voorkeuren **Ingeschakeld** en **Schermslaap toestaan** worden opgeslagen in `~/.dsh/plugin-data/dsh-stay-awake/state.json` en overleven een herstart; al het overige blijft in `cordis.patch.yml` (de patchlaag is de standaard, het paneel overschrijft die). Druk op `Esc` of klik buiten het paneel om te sluiten.

### De configuratie wijzigen

Bewerk de `cordis.patch.yml` van het profiel zoals hierboven; opslaan herlaadt de plug-in heet. Als het geen effect heeft, herstart DSH.

### Tijdelijk uitschakelen

Zet `enabled: false`, of schakel de plug-in uit op de Plug-ins-pagina. Beide geven de energieclaim **onmiddellijk** vrij, zonder te wachten op de debounce van 30 seconden.

### Verwijderen

Verwijder de bundel van de Plug-ins-pagina; de energieclaim wordt daarmee vrijgegeven en er blijft geen proces achter.

## Verifiëren

De indicator staat in de statusbalk van de composer, na de meegeleverde items `activity` en `usage`. Hij meldt een van: Vasthouden, Houdt niet vast, Vrijgeven, Fout, Onbekend (host onbereikbaar) of Uit. **Klik erop om het instellingenpaneel te openen.**

```bash
# macOS: precies één energieclaim tijdens werk, geen uitvoer bij inactiviteit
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

## Beperkingen

**Wat geen enkel hulpmiddel in gebruikersruimte kan blokkeren**: slaap bij gesloten deksel, handmatige slaap, slaap bij kritieke batterij en MDM-beleid. Op macOS blijft een gesloten deksel alleen draaien via clamshellmodus (stroom plus een extern scherm). Binnen WSL kan de plug-in alleen de distributie tegenhouden, niet de Windows-host.

**Reikwijdte van de verificatie**: macOS is het acceptatieplatform van de auteur op echte hardware; zie het [verificatieverslag](https://gitee.com/laravel-admin/dsh-stay-awake/blob/main/docs/VERIFICATION.md) (Chinees) voor bewijs per geval. Windows en Linux worden geleverd met implementaties en unit tests, maar hun effect op de voeding moet op de betreffende machine worden bevestigd. Een release-opmerking zal "geïmplementeerd" nooit als "geverifieerd" presenteren.

**Compatibiliteit**: `package.json` verklaart `engines.dsh: >=0.2.0`, wat de plug-inmarkt gebruikt voor zijn compatibiliteitsbadge; oudere DSH-versies worden geweigerd.

**Lokale schrijfacties en netwerk**: precies één statusbestand, `~/.dsh/plugin-data/dsh-stay-awake/state.json` (de paneelvoorkeuren). Het wijzigt geen systeem-energieplannen, vraagt geen rechten, leest geen sessie-inhoud en gebruikt het netwerk niet voor updatecontroles. De enige uitgaande actie is de **TCP-bereikbaarheidsprobe** (standaard `api.deepseek.com:443`, alleen handshake, geen gegevens) terwijl Opnieuw proberen na herverbinden aan staat; die schakelaar uitzetten stopt hem.

## Weergavetaal

Het paneel heeft een selector **Weergavetaal** als laatste rij van de schakelsectie:

- **DSH volgen** is de standaard: de plug-in volgt de DSH-locale en de optie toont de huidige (`DSH volgen · 日本語`).
- Een taal kiezen **overschrijft** die alleen voor deze plug-in — de rest van DSH houdt zijn eigen locale. De keuze geldt onmiddellijk en wordt opgeslagen in `~/.dsh/plugin-data/dsh-stay-awake/state.json`, dus overleeft verversingen en herstarts.
- Opnieuw "DSH volgen" kiezen herstelt het automatische gedrag.
- Elke optie leest `eigen naam（huidige interfacetaal）`, bijvoorbeeld `English（英语）` in een Chinese interface en `简体中文（Simplified Chinese）` in een Engelse; de namen staan in `i18n/language-names.json` (volledige 19×19-tabel, afgestemd op `common.locales` van hyperf-admin en uitgebreid met Nederlands/Pools/Thai).
- De lijst komt uit `i18n/<locale>.json` en bevat **19 talen**: Vereenvoudigd en Traditioneel Chinees, Engels, Japans, Koreaans, Duits, Spaans, Frans, Italiaans, Portugees, Russisch, Nederlands, Pools, Turks, Thai, Hindi, Indonesisch, Vietnamees en Arabisch.
- `zh-CN / zh-Hans → Simplified`, `zh-TW / zh-HK → Traditional`, andere locales matchen op taalprefix, onbekende vallen terug op Engels.
- De tekstrichting volgt de **effectieve** taal: overschrijven naar Arabisch klapt het paneel naar RTL, ook terwijl de rest van DSH LTR blijft.

## Internationalisering

- De interface bevat **19 talen**: Vereenvoudigd en Traditioneel Chinees, Engels, Japans, Koreaans, Duits, Spaans, Frans, Italiaans, Portugees, Russisch, Nederlands, Pools, Turks, Thai, Hindi, Indonesisch, Vietnamees en Arabisch.
- De plug-in bezit zijn eigen taal (zie Weergavetaal hierboven): standaard volgt hij de DSH-locale en het paneel kan een overschrijving vastzetten. Hij voegt geen talen meer toe aan het globale menu van DSH en registreert geen gedeelde woordenboeken, dus niets anders in de GUI verandert.
- Vertalingen staan in `i18n/<locale>.json`; `npm run i18n` genereert de ingebedde woordenboeken, en tests dwingen een identieke sleutelset af, geen lege waarden, geen CJK-resten in Latijns-schriftige locales en dat de gegenereerde bundel overeenkomt met de bronnen.
- **Arabisch is rechts-naar-links** (`dir="rtl"`, logische uitlijning, het paneel groeit vanaf de rechterrand van de trigger); Latijnse fragmenten zoals `v0.6.1` behouden hun eigen richting via `dir="auto"`.
- **Vertalingen zijn door AI gemaakte eerste concepten**, niet beoordeeld door moedertaalsprekers; correcties via een PR naar de bijbehorende `i18n/<locale>.json` (daarna `npm run i18n`) zijn welkom.

## Ontwikkeling

```bash
node --test test/*.test.js              # 134 unit-, wiring- en i18n-tests; geen DSH-runtime nodig
node --test test/integration/*.test.js  # macOS-integratietests (echte caffeinate + kerneljournaal)
```

Indeling:

```
index.js          host-entry: gebeurtenissen koppelen, reconciliatie, route, levenscyclus
client.js         browserhelft: indicator, paneel en steunweergave (19 woordenboeken ingebed door de build)
lib/config.js     configuratievalidatie en standaardwaarden
lib/activity.js   activiteitenboekhouding (pure datastructuur)
lib/controller.js toestandsmachine van de energieclaim (injecteerbare klok en voeding)
lib/platform.js   opdrachtgeneratie per platform (pure functies)
lib/power.js      levenscyclus van het claimproces
lib/resume.js     geschiktheid voor nieuwe poging bij netwerkfout (spiegelt conversationContinuation)
lib/probe.js      TCP-bereikbaarheidsprobe
lib/auto-resume.js planner voor nieuwe pogingen nadat het netwerk terug is
lib/server.js     statusroute op dezelfde origin
i18n/             vertalingsbronnen (één JSON per locale + een namtabel)
scripts/build-i18n.mjs  genereert de ingebedde woordenboeken en locale/<locale>.json
docs/DETAIL*.md   documenten voor de detailpagina van de plug-in (indicator + panel + detail)
docs/images/detail.en.svg  preview van de detailpagina van de plug-in
docs/REQUIREMENTS.md  vereisten en acceptatiecriteria
docs/VERIFICATION.md  verificatieverslag op echte machines en bekende hiaten
test/             unit- en wiring-tests
test/integration/ integratietests (macOS)
```

## Publiceren (beheerders)

```bash
npm login --registry https://registry.npmjs.org   # vereist toegang tot de @laraveladmin-scope
npm publish                                        # package.json zet publishConfig: public + npmjs-registry
```

`npm pack --dry-run` toont de inhoud van de tarball (ongeveer 20 bestanden, tests uitgesloten).

## Doe mee aan de discussie

Vragen, feedback of gewoon zin om over DSH-plugins te praten? Sluit je aan bij de LaravelAdmin QQ-groep: **391528810**.

<img src="https://cdn.jsdelivr.net/gh/laraveladmin-cn/dsh-stay-awake@main/docs/images/qq-group.png" width="320" alt="QR-code van de LaravelAdmin QQ-groep">

## Steun het project

Als Stay awake je helpt, kun je de auteur een koffie aanbieden. Donaties zijn volledig vrijwillig en **veranderen nooit de licentie, de functies of de updatefrequentie**, en ze ontgrendelen niets.

<p align="center">
  <a href="https://www.laraveladmin.cn/dist/img/alipay.jpg"><img src="https://www.laraveladmin.cn/dist/img/alipay.jpg" width="200" alt="QR-code voor donatie via Alipay"></a>
  <a href="https://www.laraveladmin.cn/dist/img/wxpay-2026.jpg"><img src="https://www.laraveladmin.cn/dist/img/wxpay-2026.jpg" width="200" alt="QR-code voor donatie via WeChat Pay"></a>
</p>

> Het paneel heeft dezelfde ingang (hartpictogram in de voettekst → Steunen; de weergave heet "Stay awake steunen"); afbeeldingen laden pas wanneer die weergave wordt geopend. Een betaalkanaal toevoegen is één regel onder `supportChannels` in `cordis.patch.yml` (`id` / `image`, optioneel `label` en `url`), waarbij de tabtekst uit `support.channel.<id>` wordt gelezen en terugvalt op `label` of `id`.

## Licentie

Gepubliceerd onder de [MIT](https://gitee.com/laravel-admin/dsh-stay-awake/blob/main/LICENSE)-licentie: gebruik, wijzig, herdistribueer en verkoop vrij, zolang de copyright- en toestemmingsvermelding behouden blijft.
