# Resta sveglio · 守夜

**Un plugin di DeepSeek Harness che tiene la macchina sveglia solo finché c'è lavoro non presidiato in corso, poi la rilascia automaticamente.**

[简体中文](../README.md) · [繁體中文](zh-Hant.md) · [English](en.md) · [العربية](ar.md) · [Deutsch](de.md) · [Español](es.md) · [Français](fr.md) · [हिन्दी](hi.md) · [Bahasa Indonesia](id.md) · **Italiano** · [日本語](ja.md) · [한국어](ko.md) · [Nederlands](nl.md) · [Polski](pl.md) · [Português](pt.md) · [Русский](ru.md) · [ไทย](th.md) · [Türkçe](tr.md) · [Tiếng Việt](vi.md)

*Traduzione assistita dalla macchina; il README cinese è la versione di riferimento.*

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

## Perché esiste

Le attività DSH lunghe muoiono in silenzio quando la macchina va in sospensione per inattività: i processi vengono sospesi, gli stream cadono, le richieste al modello vanno in timeout e le build in background si fermano a metà. Il sistema operativo non può sapere che il lavoro è ancora vivo — **Resta sveglio** sì. Mantiene l'asserzione di alimentazione del sistema finché c'è lavoro e la rilascia quando non ce n'è più, così non devi mai ricordarti di attivarla o disattivarla.

## Cosa conta come lavoro

La maggior parte dei plugin esistenti equipara «un'attività» a «una sessione nello stato `running`». In DSH ci sono almeno tre stati in cui **la sessione non è in esecuzione ma il lavoro continua**:

| Fonte | Segnale | Perché serve una gestione dedicata |
|---|---|---|
| Turni dell'agente in esecuzione | `agent/status` + `ctx.agents.list()` | Il percorso principale: output in streaming ed esecuzione degli strumenti |
| Attività in background | `ctx.jobs` più gli eventi durevoli `job/registered` / `job/settled` | `run_in_background` continua dopo che l'agente è inattivo |
| Manutenzione | Eventi di sessione `compaction/start` → `compaction/end` | `Agent.status` segnala inattivo durante un `/compact` manuale |

La regola è una funzione pura: `wanted = enabled && (agents + maintenance + jobs > 0)`. Nell'intero processo viene mantenuta esattamente un'asserzione di alimentazione di sistema.

## Suoni

Tre momenti ricevono ciascuno il proprio segnale, riprodotto sulla macchina che esegue l'host DSH — arrivano anche con la finestra ridotta a icona.

- **Fatto**: un suono per segmento di lavoro (dall'inizio del lavoro fino alla fine di tutto), comprese le attività in background e più sessioni. `Glass` per impostazione predefinita.
- **Hai premuto stop**: silenzio. Sei alla tastiera e un suono «fatto» sarebbe una bugia.
- **Obiettivi / lavoro autonomo**: i completamenti di fase restano silenziosi; l'obiettivo complessivo suona una volta quando la sua attivazione termina; una domanda o un'approvazione nel mezzo suona comunque.
- **Non riuscito**: solo quando il turno **è davvero fallito** (`error`). Uno stop premuto da te, un'approvazione rifiutata, un subagente chiuso dal suo genitore, `max-tokens` o `forked` non contano; quando un segmento di lavoro contiene più turni, decide l'**ultimo turno di una sessione ordinaria**, così un nuovo tentativo riuscito non fa più suonare il segnale di errore.
- **Tocca a te**: l'agente ha fatto una domanda (`ask_user_question`) o una chiamata a uno strumento attende un'approvazione — suona subito, `Ping` per impostazione predefinita. È l'unico segnale che può scattare mentre il turno è ancora aperto; senza di esso l'agente ti aspetterebbe in silenzio. Viene rilevato leggendo `sessionState.pendingInput` dell'host ogni 1,5 secondi (in locale, senza rete). Un solo suono breve sfugge facilmente, quindi **si ripete ogni 20 secondi finché non rispondi** (al massimo 10 minuti) e si ferma nel momento in cui la domanda riceve risposta.
- I segmenti più corti di 20 secondi restano silenziosi; i turni autonomi di obiettivo o pianificati restano silenziosi (domande e approvazioni suonano comunque).
- L'interruttore principale **Suoni** del pannello copre tutti e tre; tre piccoli pulsanti (Fatto / Errore / Avviso) fanno ascoltare ciascun suono.
- File audio, volume, durata minima e se le domande suonano si configurano in `cordis.patch.yml`.

## Nuovo tentativo dopo la riconnessione

Un coperchio chiuso interrompe la connessione durante un turno in corso: DSH riprova `TRANSPORT` / `TIMEOUT` cinque volte con backoff, poi si ferma e attende che tu prema Retry. Questa funzione **preme quel pulsante al posto tuo non appena la rete torna**.

- **Innesco**: un turno è terminato con un guasto di rete (per impostazione predefinita `TRANSPORT` / `TIMEOUT`) dopo che avevi inviato input e una richiesta al modello era stata realmente tentata. Gli annullamenti dell'utente, le attese di approvazione, i limiti di frequenza e gli errori del server non lo innescano mai.
- **Quando scatta**: ogni 15 secondi il plugin esegue una **sonda di connessione TCP** verso `api.deepseek.com:443` — solo handshake, nessun dato di richiesta, nessuna lettura del contenuto della sessione. Il nuovo tentativo avviene alla prima sonda riuscita. I timer si fermano durante la sospensione dell'host, quindi dopo un risveglio continua semplicemente ad aspettare che il Wi-Fi sia realmente attivo.
- **Come riprova**: esattamente come il pulsante Retry — un **messaggio `retry` vuoto** riesegue il passo fallito. Non viene iniettato testo nella conversazione e le chiamate agli strumenti già completate non vengono ripetute.
- **Budget**: al massimo **3** nuovi tentativi automatici per guasto, validi per **60 minuti**. Un messaggio che invii tu, o un turno successivo riuscito, azzera il budget. Le sessioni dei subagenti non vengono toccate (il genitore è responsabile del guasto).
- **Spento significa spento**: disattivare l'interruttore del pannello svuota subito la coda; un riavvio dell'host non conserva nuovi tentativi in sospeso.
- **Dipendenza**: richiede il servizio `sessionController` di DSH (presente in Desktop e Web). Senza di esso la funzione degrada in silenzio — il mantenimento in veglia e il suono continuano a funzionare.

## Statistiche dei costi

Mostra nella conversazione quanto costa ogni richiesta al modello. Il calcolo è locale, dagli eventi `usage` che l'host già emette: prompt e risposte non vengono letti.

![Cost statistics schematic](../images/cost.en.svg)

- **Per turno**: l'importo del turno (es. `¥0.0123`) compare nella barra azioni sotto la risposta, a destra dell'uso, non su una riga separata. Il costo dei sotto-agenti è sommato al turno che li ha creati e diviso in `principale / sotto-agente / totale`.
- **Totale sessione**: una pillola dei costi accanto a `activity` / `usage`, sotto la casella di input, mostra il totale della sessione (incluso l'albero dei sotto-agenti); il popover usa la stessa superficie degli altri pannelli.
- **L'importo è l'ingresso**: 200 ms di hover mostrano i subtotali (input mancato / colpito / scrittura cache / output, picco / valle, richieste); il clic apre il dettaglio per richiesta e le regole di calcolo — modello, ora, i quattro gruppi di token, prezzi unitari, moltiplicatore e importo finale. Nessun pulsante "clicca per espandere".
- **Regole di fatturazione**: ogni richiesta è calcolata con lo snapshot di prezzi e cambio del momento, quindi i rincari successivi non riscrivono lo storico. Sono supportati scaglioni, costo per richiesta, moltiplicatori, CNY/USD e lettura/scrittura cache; internamente si accumula in interi da 1e-6 CNY e si mostrano 4 decimali (sotto `0.0001` compare `<0.0001`). Il picco/valle di DeepSeek segue i **giorni lavorativi legali cinesi (inclusi i fine settimana di recupero)**: picco 09:00–12:00 e 14:00–18:00 ora di Pechino, valle a metà prezzo; `workdayRule` passa a `official` o `weekday`.
- **Prezzi / cambi / calendario aggiornati da soli**: ogni giorno il plugin compone fonti pubbliche — la pagina prezzi ufficiale DeepSeek (Markdown), l'XML dei tassi di riferimento BCE e gli avvisi festivi di gov.cn. Se una fonte ufficiale non è disponibile ripiega su fonti comunitarie (LiteLLM, holiday-cn) e indica la fonte nel pannello; in caso di errore conserva l'ultima cache valida e i dati integrati 2025–2027 sono l'ultima risorsa, quindi **non c'è mai un JSON di prezzi da mantenere a mano**. I dati aggiornati sono salvati in `pricing-cache.json`, così il riavvio funziona subito.
- **Modelli di terze parti**: le regole corrispondono al provider/model di ogni richiesta (`assistant/message.source`). I modelli comuni arrivano come list price dalle fonti comunitarie; maggiorazioni del gateway o prezzi privati si sovrascrivono con `cost.pricing.models` / `cost.pricing.file`; cambiare modello a metà sessione lascia i vecchi turni con le loro regole.
- **Interruttore e valuta**: il pannello dei costi è di sola lettura. Tutte le preferenze — interruttore «Statistiche dei costi», valuta globale (CNY / TWD / HKD / USD / EUR / GBP / JPY / KRW / INR / IDR / THB / VND / RUB / TRY / PLN / SAR / AED / BRL) e criterio dei sotto-agenti — si modificano nel pannello delle impostazioni di Stay Awake e vengono salvate in `state.json`; disattivandolo entrambe le UI si nascondono e gli aggiornamenti dei prezzi si fermano. Con l'interruttore principale spento anche le statistiche dei costi si nascondono (la preferenza resta salvata).
- **Modelli senza prezzo**: i token vengono comunque contati e l'importo mostra `—` con un suggerimento di configurazione; non viene mai sostituito in silenzio il prezzo di un altro modello.
- **Privacy**: vengono letti solo nomi di modello e consumo di token dagli eventi dell'host; prompt e risposte non vengono toccati e nessun dato della conversazione è inviato a terzi.

## Comportamento

- **Antirimbalzo del rilascio** (30 s): la fine dell'ultimo elemento di lavoro non rilascia subito; un nuovo turno nella finestra annulla il rilascio.
- **Limite di mantenimento** (8 h): l'asserzione viene ricostruita anziché abbandonata, quindi le attività che durano giorni non sono interessate.
- **Sicurezza in caso di crash**: l'asserzione è legata al processo host DSH — `caffeinate -w <pid>` su macOS, EOF di stdin su Windows, un watchdog dell'host su Linux. Un crash dell'host non può mai tenere la macchina sveglia per sempre.
- **Scala dei tentativi**: un'uscita imprevista dell'asserzione viene ritentata con backoff 1 s → 60 s, senza mai arrendersi, e scrive una riga di log una volta per ciclo di errore.
- **Riconciliazione**: ogni 60 secondi il registro live corregge lo stato, coprendo eventi persi e ricariche del plugin.

## Screenshot

Gli schemi sopra sono generati per lingua. Una vera cattura del pannello in esecuzione si trova nel [README cinese](../README.md#效果预览), poiché la GUI è stata catturata solo in cinese.

## Interfaccia

**Indicatore nella barra di stato del compositore** (sotto il campo di input, dopo le voci incluse `activity` e `usage`):

![Indicatore della barra di stato](../images/indicator.it.svg)

**Pannello delle impostazioni** (fai clic sull'indicatore):

![Pannello delle impostazioni](../images/panel.it.svg)

> Questi sono **schemi** disegnati dal layout reale; la palette segue il tema DSH attivo e i testi e i controlli corrispondono all'implementazione. Le catture reali vanno prese da una GUI in esecuzione e non sono ancora incluse.
>
> La pagina del plugin in DSH mostra `docs/images/detail.en.svg` (un'anteprima funzionale senza testo; `meta.detail` punta a `docs/DETAIL*.md`).

## Installazione

**Requisiti**: DSH 0.2.x (Desktop o `dsh web`). Il plugin non ha dipendenze runtime di terze parti e non richiede una toolchain Node.

Pubblicato su npm: [`@laraveladmin/dsh-stay-awake@0.16.0`](https://www.npmjs.com/package/@laraveladmin/dsh-stay-awake)

### Opzione 1 — installare da npm (consigliato)

Esegui questo in una sessione DSH:

```text
plugin_manager action: install_bundle target: @laraveladmin/dsh-stay-awake
```

Poi **ricarica la pagina della sessione** (`Cmd + R` su macOS, `Ctrl + R` su Windows); l'indicatore `☾ Resta sveglio · …` compare nella barra di stato del compositore.

### Opzione 2 — installare da Discover (indice self-hosted)

DSH non include alcuna fonte di indice. Aggiungi il file di indice pubblicato da questo pacchetto npm e il plugin comparirà in **Discover**:

1. Apri **Plugins** → **Altro** → **Plugin sperimentali** e attiva **Indici di plugin personalizzati**.
2. Apri **Discover** → **Aggiungi fonte di indice** e incolla:

   ```text
   https://raw.githubusercontent.com/laraveladmin-cn/dsh-stay-awake/main/market/index.json
   ```

3. Cerca «Resta sveglio» o `dsh-stay-awake` e installa una versione.

> L'indice è un documento plugin-market in formato 1, aggiornato con ogni rilascio e convalidato con il validatore di DSH.
> Alternativa: jsDelivr `https://cdn.jsdelivr.net/npm/@laraveladmin/dsh-stay-awake/market/index.json` (la sua cache va svuotata prima che esponga una nuova versione);
> oppure un URL mirror bloccato sulla versione: `https://registry.npmmirror.com/@laraveladmin/dsh-stay-awake/0.16.0/files/market/index.json`

### Opzione 3 — installare dalla UI di DSH (directory sorgente locale)

Usalo se vuoi modificare il codice o preferisci non usare npm:

1. Clona il repository:

   ```bash
   git clone https://gitee.com/laravel-admin/dsh-stay-awake.git
   ```

2. Apri DSH e vai su **Plugins**.
3. Scegli **Aggiungi plugin** e seleziona la directory clonata (quella che contiene `package.json`).
4. Dopo l'installazione, **ricarica la pagina della sessione** (`Cmd + R` su macOS, `Ctrl + R` su Windows).

### Opzione 4 — chiedere all'agente di installarlo

Invia questo all'agente in DSH:

> Installa @laraveladmin/dsh-stay-awake nel profilo DSH corrente (oppure clona https://gitee.com/laravel-admin/dsh-stay-awake e installalo).

### Controlli post-installazione

| Controllo | Atteso |
|---|---|
| Barra di stato del compositore | Compare l'indicatore «Resta sveglio» |
| Pagina Plugin | Una riga «Resta sveglio» il cui titolo e la cui descrizione seguono la lingua dell'interfaccia |
| Asserzione macOS | `pmset -g assertions \| grep caffeinate` mostra una voce mentre una sessione è in esecuzione |
| Rilascio in inattività | Circa 30 secondi dopo la fine della sessione, lo stesso comando non stampa nulla |

## Aggiornamento

Come si aggiorna il plugin dipende da come è stato installato:

| Installato da | Come aggiornare |
|---|---|
| **npm / gestore di plugin** (consigliato) | Apri **Plugins**: la barra degli strumenti segnala i plugin aggiornabili e la scheda mostra **Aggiornamento disponibile**. Conferma; `pluginManager.updateBundle` di DSH verifica che la destinazione esista, dichiari un bundle e accetti la versione DSH in esecuzione, e ripristina in caso di errore. I profili senza HMR chiedono un riavvio |
| **Discover (fonte di indice)** | Non appena l'indice elenca una versione più recente, la voce mostra entrambe; installare la nuova versione l'aggiorna |
| **Una specifica Git** | Aggiorna a un nuovo commit (DSH accetta solo destinazioni Git fissate a un commit completo) |
| **Una directory locale (`link:`)** | Nessun versionamento: `git pull`, il plugin si ricarica a caldo; riavvia se richiesto |

Da sapere:

- **Le impostazioni sopravvivono**: un aggiornamento sostituisce solo il pacchetto; la configurazione in `cordis.patch.yml` e il file di stato del plugin (`~/.dsh/plugin-data/dsh-stay-awake/state.json`) vengono conservati.
- **Gli aggiornamenti vengono salvati come versione esatta**: DSH scrive la versione installata esatta, quindi non segue `latest`; la prossima release richiederà un altro aggiornamento manuale.
- **Il plugin non controlla mai gli aggiornamenti da solo** — è voluto, promette di non accedere alla rete. Il rilevamento degli aggiornamenti spetta al gestore di plugin di DSH.
- Versione corrente: il piè di pagina del popover mostra `vX.Y.Z`; `npm view @laraveladmin/dsh-stay-awake version` mostra l'ultima pubblicata.

## Configurazione

Sostituisci la riga per id nel `cordis.patch.yml` del profilo:

```yaml
- id: stay-awake
  name: '@laraveladmin/dsh-stay-awake'
  config:
    enabled: true                # interruttore principale
    scope: system                # system = consenti la sospensione dello schermo; display = tieni acceso anche lo schermo
    releaseDelayMs: 30000        # antirimbalzo del rilascio in ms, 0 = rilascia subito
    maxHoldHours: 8              # limite di mantenimento in ore, 0 = nessun limite
    includeBackgroundJobs: true  # conteggia le attività in background
    includeMaintenance: true     # conteggia la manutenzione manuale /compact
    reconcileSeconds: 60         # intervallo di riconciliazione, 0 = disattivato
    maxMaintenanceMinutes: 120   # durata massima di apertura di un intervallo di manutenzione
    caffeinatePath: /usr/bin/caffeinate   # solo macOS, override avanzato
    sound: true                  # interruttore principale dei suoni (interruttore del pannello)
    soundOnError: true           # suono diverso per i guasti
    soundMinSeconds: 0          # resta in silenzio sotto questa durata, 0 = sempre
    soundOnlyUserTasks: true     # ignora i turni autonomi
    soundOnQuestion: true        # suona quando attende una domanda/approvazione (nessun interruttore separato)
    questionSound: ''            # file audio personalizzato «tocca a te» (percorso assoluto)
    questionRepeatSeconds: 20    # ripeti il segnale finché non si risponde, 0 = una volta
    questionRepeatMaxMinutes: 10 # finestra massima di ripetizione
    language: null               # override della lingua dell'interfaccia, null = segui DSH
    supportChannels:             # canali di donazione per la vista Sostieni del pannello
      - { id: alipay, image: https://www.laraveladmin.cn/dist/img/alipay.jpg }
      - { id: wechat, image: https://www.laraveladmin.cn/dist/img/wxpay-2026.jpg }
      # Ogni canale può avere fallbackImages: se l'immagine principale non si carica, si provano i mirror in ordine (spiegato più sotto nel README)
    questionPollMs: 1500         # frequenza di controllo dell'input umano in attesa
    soundVolume: 1               # 0-3, macOS/Linux
    successSound: ''             # file di completamento personalizzato (percorso assoluto)
    errorSound: ''               # file di guasto personalizzato
    autoResume: true             # riprova dopo la riconnessione (interruttore del pannello)
    autoResumeCodes: [TRANSPORT, TIMEOUT]   # codici di guasto che lo attivano
    autoResumeProbeHost: api.deepseek.com   # destinazione della sonda (TCP, nessun dato inviato)
    autoResumeProbePort: 443
    autoResumeProbeIntervalMs: 15000        # intervallo della sonda
    autoResumeWindowMinutes: 60             # per quanto tempo un guasto resta ritentabile
    autoResumeMaxAttempts: 3                # nuovi tentativi automatici per guasto
    cost:                       # statistiche dei costi (interruttore/valuta del pannello scrivono state.json)
      enabled: true             # interruttore generale; spento nasconde le due UI e ferma gli aggiornamenti dei prezzi
      currency: CNY             # CNY / TWD / HKD / USD / EUR / GBP / JPY / KRW / INR / IDR / THB / VND / RUB / TRY / PLN / SAR / AED / BRL
      decimals: 4               # massimo numero di decimali
      timezone: Asia/Shanghai   # fuso per picco/valle e "oggi"
      workdayRule: legal        # legal = giorni lavorativi legali con fine settimana di recupero; official = lun-ven meno festivi; weekday = solo fine settimana
      includeMaintenance: true  # contare l'uso durante /compact
      subagents: aggregate      # aggregate = sommare al turno creatore e dividere; self-only = solo agente principale
      pricingUpdate:
        mode: auto              # auto = aggiornamento giornaliero; off = solo cache/prezzi integrati
        intervalHours: 24       # intervallo minimo di aggiornamento
      pricing:
        unknownModel: unpriced  # modelli senza prezzo mostrano —; i token vengono comunque contati
        file: ''                # opzionale: JSON prezzi locale che sostituisce le fonti automatiche
        models: []              # opzionale: regole prezzo inline (match + prezzi/scaglioni/moltiplicatori)
```

I valori non validi tornano ai valori predefiniti con un avviso; una configurazione errata non blocca mai il caricamento.

## Utilizzo

**Nella vita di tutti i giorni non fai nulla** — il plugin decide da solo. Queste sono le uniche azioni manuali che vale la pena conoscere.

### Controllare lo stato

- L'etichetta mostra uno di: Mantengo, Non attivo, Rilascio, Errore, Sconosciuto.
- Fai clic per aprire il pannello delle impostazioni con le sorgenti attive (sessioni / manutenzione / attività in background), l'ambito, il backend, la durata del mantenimento, il motivo dell'errore e la versione.

### Pannello delle impostazioni

Facendo clic sull'icona o sull'etichetta «Resta sveglio» si apre un pannello **sopra la barra di stato**, con la stessa superficie, raggio, ombra e tipografia dei popover inclusi `activity` / `usage`:

| Controllo | Effetto |
|---|---|
| Attivo | Disattivandolo si rilascia subito l'asserzione |
| Consenti sospensione dello schermo | Attivo = blocca solo la sospensione del sistema; disattivo = tiene acceso anche lo schermo |
| Suoni | Un suono quando un'attività termina, fallisce o richiede la tua risposta; tre pulsanti fanno ascoltare ciascun suono |
| Riprova dopo la riconnessione | Riprova il turno fallito offline quando la rete torna (attivo per impostazione predefinita) |
| Lingua dell'interfaccia | Segui DSH o fissa la lingua propria del plugin (19 lingue, nome nativo più quella attuale) |
| Mantieni per | 30 min / 2 h / 4 h / 8 h / Sempre / Annulla, per mantenimenti temporanei o lunghi |
| Blocco di stato | Sorgenti attive, ambito, backend, durata del mantenimento, motivo dell'errore |
| Piè di pagina | Dove sono le opzioni avanzate, Sostieni (cuore), link al sorgente, versione |
| Sostieni | Il cuore apre la vista delle donazioni: schede Alipay / WeChat Pay, immagini caricate su richiesta, clic su un QR per ingrandirlo **nell'app** (senza salti nel browser), più un link esplicito per aprire l'originale |

Le preferenze **Attivo** e **Consenti sospensione dello schermo** sono salvate in `~/.dsh/plugin-data/dsh-stay-awake/state.json` e sopravvivono a un riavvio; tutto il resto resta in `cordis.patch.yml` (il livello patch è il valore predefinito, il pannello lo sovrascrive). Premi `Esc` o fai clic fuori per chiudere.

### Modificare la configurazione

Modifica il `cordis.patch.yml` del profilo come mostrato sopra; il salvataggio ricarica il plugin a caldo. Se non ha effetto, riavvia DSH.

### Disattivarlo temporaneamente

Imposta `enabled: false` oppure disattiva il plugin nella pagina Plugin. Entrambe le cose rilasciano l'asserzione **immediatamente**, senza attendere l'antirimbalzo di 30 secondi.

### Disinstallare

Rimuovi il bundle dalla pagina Plugin; l'asserzione viene rilasciata con esso e non resta alcun processo.

## Verifica

L'indicatore si trova nella barra di stato del compositore, dopo le voci incluse `activity` e `usage`. Segnala uno di: Mantengo, Non attivo, Rilascio, Errore, Sconosciuto (host irraggiungibile) o Spento. **Fai clic per aprire il pannello delle impostazioni.**

```bash
# macOS: esattamente un'asserzione mentre lavora, nessun output a riposo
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

## Limitazioni

**Ciò che nessuno strumento nello spazio utente può bloccare**: la sospensione alla chiusura del coperchio, la sospensione manuale, la sospensione da batteria critica e le policy MDM. Su macOS un coperchio chiuso continua a funzionare solo in modalità clamshell (alimentazione più monitor esterno). Dentro WSL il plugin può inibire solo la distribuzione, non l'host Windows.

**Ambito della verifica**: macOS è la piattaforma di accettazione su hardware reale dell'autore; il [registro di verifica](https://gitee.com/laravel-admin/dsh-stay-awake/blob/main/docs/VERIFICATION.md) (in cinese) contiene le prove caso per caso. Windows e Linux vengono forniti con implementazione e test unitari, ma il loro effetto sull'alimentazione va confermato sulla macchina corrispondente. Una nota di rilascio non presenterà mai «implementato» come «verificato».

**Compatibilità**: `package.json` dichiara `engines.dsh: >=0.2.0`, che il marketplace dei plugin usa per il badge di compatibilità; le versioni DSH più vecchie vengono rifiutate.

**Scritture locali e rete**: esattamente un file di stato, `~/.dsh/plugin-data/dsh-stay-awake/state.json` (le preferenze del pannello). Non modifica i piani di alimentazione del sistema, non richiede privilegi, non legge il contenuto delle sessioni e non usa la rete per controllare gli aggiornamenti. L'unica azione in uscita è la **sonda di raggiungibilità TCP** (per impostazione predefinita `api.deepseek.com:443`, solo handshake, nessun dato) mentre «Riprova dopo la riconnessione» è attivo; disattivare quell'interruttore la ferma.

## Lingua dell'interfaccia

Il pannello ha un selettore **Lingua dell'interfaccia** come ultima riga della sezione degli interruttori:

- **Segui DSH** è l'impostazione predefinita: il plugin segue la lingua di DSH e l'opzione mostra quella corrente (`Segui DSH · 日本語`).
- Scegliere una lingua **sovrascrive** la lingua di DSH solo per questo plugin — il resto di DSH mantiene la propria lingua. La scelta si applica subito ed è salvata in `~/.dsh/plugin-data/dsh-stay-awake/state.json`, quindi sopravvive a ricariche e riavvii.
- Scegliere di nuovo «Segui DSH» ripristina il comportamento automatico.
- Ogni opzione si legge come `nome nativo（lingua corrente dell'interfaccia）`, ad es. `English（英语）` in un'interfaccia cinese e `简体中文（Simplified Chinese）` in una inglese; i nomi sono in `i18n/language-names.json` (tabella completa 19×19, allineata ai `common.locales` di hyperf-admin e ampliata con olandese, polacco e thailandese).
- L'elenco proviene da `i18n/<locale>.json` e include **19 lingue**: cinese semplificato e tradizionale, inglese, giapponese, coreano, tedesco, spagnolo, francese, italiano, portoghese, russo, olandese, polacco, turco, thailandese, hindi, indonesiano, vietnamita e arabo.
- `zh-CN / zh-Hans → semplificato`, `zh-TW / zh-HK → tradizionale`, le altre lingue corrispondono per prefisso e quelle sconosciute ricadono sull'inglese.
- La direzione del testo segue la lingua **effettiva**: passando all'arabo il pannello diventa RTL anche se il resto di DSH resta LTR.

## Internazionalizzazione

- L'interfaccia offre **19 lingue**: cinese semplificato e tradizionale, inglese, giapponese, coreano, tedesco, spagnolo, francese, italiano, portoghese, russo, olandese, polacco, turco, thailandese, hindi, indonesiano, vietnamita e arabo.
- Il plugin gestisce la propria lingua (vedi Lingua dell'interfaccia sopra): per impostazione predefinita segue la lingua di DSH e il pannello può fissare una lingua propria. Non aggiunge più lingue al menu globale di DSH né registra dizionari condivisi, quindi nient'altro nella GUI cambia.
- Le traduzioni sono in `i18n/<locale>.json`; `npm run i18n` genera i dizionari incorporati e i test impongono un insieme di chiavi identico, nessun valore vuoto, nessun residuo CJK nelle lingue a scrittura latina e che il bundle generato corrisponda alle fonti.
- **L'arabo è da destra a sinistra** (`dir="rtl"`, allineamento logico, il pannello si apre dal bordo destro del punto di attivazione); i frammenti latini come `v0.6.1` mantengono la propria direzione tramite `dir="auto"`.
- **Le traduzioni sono prime bozze generate dall'IA**, non riviste da madrelingua; correzioni tramite una PR al `i18n/<locale>.json` corrispondente (poi `npm run i18n`) sono benvenute.

## Sviluppo

```bash
node --test test/*.test.js              # 134 test unitari, di cablaggio e i18n; nessun runtime DSH necessario
node --test test/integration/*.test.js  # test di integrazione macOS (caffeinate reale + registro del kernel)
```

Struttura:

```
index.js          voce dell'host: cablaggio degli eventi, riconciliazione, route, ciclo di vita
client.js         metà browser: indicatore, pannello e vista di sostegno (19 dizionari incorporati alla build)
lib/config.js     validazione e valori predefiniti della configurazione
lib/activity.js   contabilità delle attività (struttura dati pura)
lib/controller.js macchina a stati dell'asserzione (orologio e alimentazione iniettabili)
lib/platform.js   generazione dei comandi per piattaforma (funzioni pure)
lib/power.js      ciclo di vita del processo di asserzione
lib/resume.js     idoneità al nuovo tentativo per guasto di rete (rispecchia conversationContinuation)
lib/probe.js      sonda di raggiungibilità TCP
lib/auto-resume.js pianificatore di nuovi tentativi dopo il ritorno della rete
lib/server.js     route di stato della stessa origine
i18n/             sorgenti di traduzione (un JSON per lingua + una tabella dei nomi)
scripts/build-i18n.mjs  genera i dizionari incorporati e locale/<locale>.json
docs/DETAIL*.md   documenti della pagina di dettaglio del plugin (indicator + panel + detail)
docs/images/detail.en.svg  anteprima della pagina di dettaglio del plugin
docs/REQUIREMENTS.md  requisiti e criteri di accettazione
docs/VERIFICATION.md  registro di verifica su macchina reale e lacune note
test/             test unitari e di cablaggio
test/integration/ test di integrazione (macOS)
```

## Pubblicazione (maintainer)

```bash
npm login --registry https://registry.npmjs.org   # richiede l'accesso allo scope @laraveladmin
npm publish                                        # package.json imposta publishConfig: public + registry npmjs
```

`npm pack --dry-run` mostra il contenuto del tarball (circa 20 file, test esclusi).

## Unisciti alla discussione

Domande, feedback o semplicemente voglia di parlare di plugin DSH? Unisciti al gruppo QQ LaravelAdmin: **391528810**.

<img src="https://cdn.jsdelivr.net/gh/laraveladmin-cn/dsh-stay-awake@main/docs/images/qq-group.png" width="320" alt="Codice QR del gruppo QQ LaravelAdmin">

## Sostieni il progetto

Se «Resta sveglio» ti è utile, puoi offrire un caffè all'autore. Le donazioni sono del tutto volontarie e **non cambiano mai la licenza, le funzionalità o la cadenza degli aggiornamenti**, e non sbloccano nulla.

<p align="center">
  <a href="https://www.laraveladmin.cn/dist/img/alipay.jpg"><img src="https://www.laraveladmin.cn/dist/img/alipay.jpg" width="200" alt="Codice QR per donare con Alipay"></a>
  <a href="https://www.laraveladmin.cn/dist/img/wxpay-2026.jpg"><img src="https://www.laraveladmin.cn/dist/img/wxpay-2026.jpg" width="200" alt="Codice QR per donare con WeChat Pay"></a>
</p>

> Il pannello ha la stessa voce (icona del cuore nel piè di pagina → Sostieni); le immagini vengono caricate solo quando si apre quella vista. Aggiungere un canale di pagamento è una riga sotto `supportChannels` in `cordis.patch.yml` (`id` / `image`, `label` e `url` opzionali); il testo della scheda viene letto da `support.channel.<id>` e ricade su `label` o `id`.

## Licenza

Rilasciato con licenza [MIT](https://gitee.com/laravel-admin/dsh-stay-awake/blob/main/LICENSE): puoi usarlo, modificarlo, ridistribuirlo e venderlo liberamente, purché l'avviso di copyright e di autorizzazione venga conservato.
