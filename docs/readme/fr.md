# Rester éveillé · 守夜

**Un plugin DeepSeek Harness qui maintient la machine éveillée uniquement tant que du travail sans surveillance est en cours, puis la libère automatiquement.**

[简体中文](../README.md) · [繁體中文](zh-Hant.md) · [English](en.md) · [العربية](ar.md) · [Deutsch](de.md) · [Español](es.md) · **Français** · [हिन्दी](hi.md) · [Bahasa Indonesia](id.md) · [Italiano](it.md) · [日本語](ja.md) · [한국어](ko.md) · [Nederlands](nl.md) · [Polski](pl.md) · [Português](pt.md) · [Русский](ru.md) · [ไทย](th.md) · [Türkçe](tr.md) · [Tiếng Việt](vi.md)

*Traduction assistée par machine ; le README chinois fait foi.*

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

## Pourquoi ce plugin existe

Les longues tâches DSH meurent en silence lorsque la machine se met en veille pour inactivité : les processus sont suspendus, les flux s'interrompent, les requêtes au modèle expirent et les builds d'arrière-plan s'arrêtent en chemin. Le système d'exploitation ne peut pas savoir que le travail est toujours en cours — **Rester éveillé** le peut. Il maintient l'assertion d'alimentation système tant qu'il y a du travail et la relâche quand il n'y en a plus, pour que vous n'ayez jamais à penser à l'activer ou à la désactiver.

## Ce qui compte comme travail

La plupart des plugins existants assimilent « une tâche » à « une session à l'état `running` ». DSH connaît au moins trois états où **la session n'est pas en cours d'exécution mais le travail continue** :

| Source | Signal | Pourquoi un traitement propre est nécessaire |
|---|---|---|
| Tours d'agent en cours | `agent/status` + `ctx.agents.list()` | Le chemin principal : sortie en streaming et exécution d'outils |
| Tâches de fond | `ctx.jobs` plus les événements durables `job/registered` / `job/settled` | `run_in_background` continue après que l'agent est inactif |
| Maintenance | Événements de session `compaction/start` → `compaction/end` | `Agent.status` signale inactif pendant un `/compact` manuel |

La règle est une fonction pure : `wanted = enabled && (agents + maintenance + jobs > 0)`. Une seule assertion d'alimentation système est maintenue à l'échelle du processus.

## Sons

Trois moments ont chacun son signal, émis sur la machine qui exécute l'hôte DSH — ils vous atteignent même lorsque la fenêtre est réduite.

- **Terminé** : un son par segment de travail (du début du travail jusqu'à la fin de tout), y compris les tâches de fond et plusieurs sessions. `Glass` par défaut.
- **Vous avez arrêté** : silencieux. Vous êtes au clavier, et un son « terminé » serait un mensonge.
- **Objectifs / travail autonome** : les fins d'étape restent silencieuses ; l'objectif entier sonne une fois lorsque son activation prend fin ; une question ou une autorisation au milieu sonne quand même.
- **Échec** : uniquement lorsque le tour **a réellement échoué** (`error`). Un arrêt que vous avez déclenché, une autorisation refusée, un sous-agent arrêté par son parent, `max-tokens` ou `forked` ne comptent pas ; lorsqu'un segment de travail contient plusieurs tours, le **dernier tour d'une session ordinaire** décide, si bien qu'un succès après nouvelle tentative ne fait plus sonner le signal d'échec.
- **Votre tour** : l'agent a posé une question (`ask_user_question`) ou un appel d'outil attend une autorisation — il sonne immédiatement, `Ping` par défaut. C'est le seul signal qui peut se déclencher alors que le tour est encore ouvert ; sans lui, l'agent vous attendrait en silence. Il est détecté en lisant `sessionState.pendingInput` de l'hôte toutes les 1,5 secondes (local, sans réseau). Un signal court est facile à manquer, il **se répète donc toutes les 20 secondes jusqu'à votre réponse** (plafonné à 10 minutes) et s'arrête dès que la question reçoit une réponse.
- Les segments de moins de 20 secondes restent silencieux ; les tours autonomes d'objectif ou planifiés restent silencieux (les questions et autorisations sonnent toujours).
- L'interrupteur principal **Sons** du panneau couvre les trois ; trois petits boutons (Terminé / Erreur / Alerte) permettent d'écouter chaque signal.
- Les fichiers son, le volume, la durée minimale et le fait que les questions sonnent se règlent dans `cordis.patch.yml`.

## Nouvelle tentative après reconnexion

Un couvercle fermé coupe la connexion pendant un tour en cours : DSH réessaie `TRANSPORT` / `TIMEOUT` cinq fois avec backoff, puis s'arrête et attend que vous appuyiez sur Retry. Cette fonctionnalité **appuie sur ce bouton à votre place dès que le réseau revient**.

- **Déclencheur** : un tour s'est terminé par une défaillance réseau (par défaut `TRANSPORT` / `TIMEOUT`) après que vous avez envoyé une entrée et qu'une requête au modèle a réellement été tentée. Les interruptions de l'utilisateur, les attentes d'autorisation, les limites de débit et les erreurs serveur ne le déclenchent jamais.
- **Quand elle se déclenche** : toutes les 15 secondes, le plugin effectue une **sonde de connexion TCP** vers `api.deepseek.com:443` — poignée de main uniquement, aucune donnée de requête, aucune lecture de contenu de session. La nouvelle tentative a lieu à la première sonde réussie. Les minuteries sont suspendues pendant la veille de l'hôte, donc après un réveil il continue simplement d'attendre que le Wi-Fi soit réellement opérationnel.
- **Comment elle réessaie** : exactement comme le bouton Retry — un **message `retry` vide** relance l'étape échouée. Aucun texte n'est injecté dans la conversation et les appels d'outils déjà terminés ne sont pas rejoués.
- **Budget** : au plus **3** nouvelles tentatives automatiques par défaillance, valables **60 minutes**. Un message que vous envoyez vous-même, ou un tour ultérieur réussi, réinitialise le budget. Les sessions de sous-agent ne sont pas touchées (leur parent est responsable de la défaillance).
- **Désactivé signifie désactivé** : couper l'interrupteur du panneau vide la file immédiatement ; un redémarrage de l'hôte ne conserve aucune nouvelle tentative en attente.
- **Dépendance** : nécessite le service `sessionController` de DSH (présent dans Desktop et Web). Sans lui, la fonctionnalité se dégrade en silence — le maintien en éveil et le son continuent de fonctionner.

## Statistiques de coût

Affiche dans la conversation ce que coûte chaque requête au modèle. Le calcul est local, à partir des événements `usage` déjà émis par l'hôte : aucun prompt ni réponse n'est lu.

![Cost statistics schematic](../images/cost.en.svg)

- **Par tour** : le montant du tour (ex. `¥0.0123`) s'affiche dans la barre d'actions sous la réponse, à droite de l'usage, et non sur une ligne séparée. Le coût des sous-agents est rattaché au tour créateur et détaillé en `principal / sous-agent / total`.
- **Total de la session** : une pastille de coût à côté de `activity` / `usage`, sous la zone de saisie, affiche le total de la session (arbre de sous-agents inclus) ; son popover reprend la même surface que les autres panneaux.
- **Le montant est l'entrée** : un survol de 200 ms affiche le détail (entrée manquée / touchée / écriture de cache / sortie, heure pleine / creuse, requêtes), un clic ouvre le détail par requête et les règles de calcul — modèle, heure, les quatre seaux de tokens, prix unitaires, multiplicateur et montant final. Aucun bouton « cliquer pour développer ».
- **Règles de facturation** : chaque requête est calculée avec l'instantané des prix et du taux de change de l'instant, donc un changement de prix ultérieur ne réécrit pas l'historique. Paliers, frais par requête, multiplicateurs, CNY/USD et lecture/écriture de cache sont pris en charge ; le cumul interne se fait en entiers de 1e-6 CNY et l'affichage garde 4 décimales (moins de `0.0001` affiche `<0.0001`). Le peak/off-peak DeepSeek suit les **jours ouvrés légaux chinois (week-ends de rattrapage inclus)** : peak 09:00–12:00 et 14:00–18:00 heure de Pékin, off-peak à moitié prix ; `workdayRule` permet `official` ou `weekday`.
- **Prix / taux / calendrier mis à jour automatiquement** : chaque jour le plugin assemble des sources publiques — la page tarifaire officielle DeepSeek (Markdown), le XML des taux de référence BCE et les avis de jours fériés de gov.cn. Si une source officielle manque, il bascule sur des sources communautaires (LiteLLM, holiday-cn) et indique la source dans le panneau ; en cas d'échec il conserve le dernier cache valide, les données intégrées 2025–2027 servant de dernier recours, donc **aucun fichier de prix à maintenir à la main**. Les données actualisées sont mises en cache dans `pricing-cache.json` : un redémarrage fonctionne immédiatement.
- **Modèles tiers** : les règles correspondent au provider/model de chaque requête (`assistant/message.source`). Les modèles courants viennent des sources communautaires en list price ; les majorations de passerelle ou prix privés se remplacent via `cost.pricing.models` / `cost.pricing.file` ; changer de modèle en cours de session laisse les anciens tours sur leurs anciennes règles.
- **Interrupteur et devise** : le panneau de coût est en lecture seule. Toutes les préférences — interrupteur « Statistiques de coût », devise globale (CNY / TWD / HKD / USD / EUR / GBP / JPY / KRW / INR / IDR / THB / VND / RUB / TRY / PLN / SAR / AED / BRL) et prise en compte des sous-agents — se règlent dans le panneau des réglages Stay Awake et sont enregistrées dans `state.json` ; désactiver masque les deux interfaces et arrête la mise à jour des prix. Interrupteur principal désactivé : les statistiques de coût sont masquées aussi (la préférence est conservée).
- **Modèles sans prix** : les tokens sont quand même comptés, le montant affiche `—` avec une indication de configuration ; le prix d'un autre modèle n'est jamais substitué en silence.
- **Confidentialité** : seuls le nom du modèle et la consommation de tokens des événements de l'hôte sont lus ; les prompts et les réponses ne sont jamais touchés et aucune donnée de conversation n'est envoyée à un tiers.

## Comportement

- **Anti-rebond de libération** (30 s) : la fin du dernier élément de travail ne libère pas immédiatement ; un nouveau tour dans la fenêtre annule la libération.
- **Plafond de maintien** (8 h) : l'assertion est reconstruite plutôt qu'abandonnée, les tâches d'une journée entière ne sont donc pas affectées.
- **Sécurité en cas de plantage** : l'assertion est liée au processus hôte DSH — `caffeinate -w <pid>` sous macOS, EOF de stdin sous Windows, un watchdog d'hôte sous Linux. Un plantage de l'hôte ne peut jamais maintenir la machine éveillée indéfiniment.
- **Échelle de nouvelles tentatives** : une sortie inattendue de l'assertion est retentée avec un backoff de 1 s → 60 s, sans jamais abandonner, et une ligne de journal est écrite une fois par cycle d'échec.
- **Réconciliation** : toutes les 60 secondes, le registre en direct corrige l'état, couvrant les événements manqués et les rechargements du plugin.

## Captures d'écran

Les schémas ci-dessus sont générés par langue. Une capture réelle du panneau en fonctionnement se trouve dans le [README chinois](../README.md#效果预览), car l'interface n'a été capturée qu'en chinois.

## Interface

**Indicateur dans la barre d'état du composeur** (sous le champ de saisie, après les entrées fournies `activity` et `usage`) :

![Indicateur de la barre d'état](../images/indicator.fr.svg)

**Panneau de réglages** (cliquez sur l'indicateur) :

![Panneau de réglages](../images/panel.fr.svg)

> Ce sont des **schémas** dessinés d'après la mise en page réelle ; la palette suit le thème DSH actif, et les libellés et contrôles correspondent à l'implémentation. Les captures réelles doivent être prises depuis une interface en fonctionnement et ne sont pas encore fournies.
>
> La page du plugin dans DSH affiche `docs/images/detail.en.svg` (un aperçu fonctionnel sans texte ; `meta.detail` pointe vers `docs/DETAIL*.md`).

## Installation

**Prérequis** : DSH 0.2.x (Desktop ou `dsh web`). Le plugin n'a aucune dépendance d'exécution tierce et ne nécessite pas de toolchain Node.

Publié sur npm : [`@laraveladmin/dsh-stay-awake@0.16.0`](https://www.npmjs.com/package/@laraveladmin/dsh-stay-awake)

### Option 1 — installer depuis npm (recommandé)

Exécutez ceci dans une session DSH :

```text
plugin_manager action: install_bundle target: @laraveladmin/dsh-stay-awake
```

Rechargez ensuite **la page de session** (`Cmd + R` sous macOS, `Ctrl + R` sous Windows) ; l'indicateur `☾ Rester éveillé · …` apparaît dans la barre d'état du composeur.

### Option 2 — installer depuis Discover (index auto-hébergé)

DSH ne fournit aucune source d'index. Ajoutez le fichier d'index publié par ce paquet npm et le plugin apparaît dans **Discover** :

1. Ouvrez **Plugins** → **Plus** → **Plugins expérimentaux** et activez **Index de plugins personnalisés**.
2. Ouvrez **Discover** → **Ajouter une source d'index** et collez :

   ```text
   https://raw.githubusercontent.com/laraveladmin-cn/dsh-stay-awake/main/market/index.json
   ```

3. Recherchez « Rester éveillé » ou `dsh-stay-awake` et installez une version.

> L'index est un document plugin-market de format 1, mis à jour à chaque version et validé avec le validateur de DSH.
> Alternative : jsDelivr `https://cdn.jsdelivr.net/npm/@laraveladmin/dsh-stay-awake/market/index.json` (son cache doit être purgé avant qu'il n'expose une nouvelle version) ;
> ou une URL de miroir figée sur la version : `https://registry.npmmirror.com/@laraveladmin/dsh-stay-awake/0.16.0/files/market/index.json`

### Option 3 — installer depuis l'interface DSH (répertoire source local)

À utiliser si vous voulez modifier le code ou préférez éviter npm :

1. Clonez le dépôt :

   ```bash
   git clone https://gitee.com/laravel-admin/dsh-stay-awake.git
   ```

2. Ouvrez DSH et allez dans **Plugins**.
3. Choisissez **Ajouter un plugin** et sélectionnez le répertoire cloné (celui qui contient `package.json`).
4. Après l'installation, **rechargez la page de session** (`Cmd + R` sous macOS, `Ctrl + R` sous Windows).

### Option 4 — demander à l'agent de l'installer

Envoyez ceci à l'agent dans DSH :

> Installe @laraveladmin/dsh-stay-awake dans le profil DSH actuel (ou clone https://gitee.com/laravel-admin/dsh-stay-awake et installe-le).

### Vérifications après installation

| Vérification | Attendu |
|---|---|
| Barre d'état du composeur | L'indicateur « Rester éveillé » apparaît |
| Page Plugins | Une entrée « Rester éveillé » dont le titre et la description suivent la langue de l'interface |
| Assertion macOS | `pmset -g assertions \| grep caffeinate` affiche une entrée pendant qu'une session est en cours |
| Libération au repos | Environ 30 secondes après la fin de la session, la même commande n'affiche rien |

## Mise à jour

La façon dont le plugin se met à jour dépend de son mode d'installation :

| Installé depuis | Comment mettre à jour |
|---|---|
| **npm / gestionnaire de plugins** (recommandé) | Ouvrez **Plugins** : la barre d'outils signale les plugins actualisables et la carte affiche **Mise à jour disponible**. Confirmez ; `pluginManager.updateBundle` de DSH vérifie que la cible existe, déclare un bundle et accepte la version DSH en cours, et revient en arrière en cas d'échec. Les profils sans HMR demandent un redémarrage |
| **Discover (source d'index)** | Dès que l'index liste une version plus récente, l'entrée affiche les deux ; installer la nouvelle version effectue la mise à jour |
| **Une spécification Git** | Mettez à jour vers un nouveau commit (DSH n'accepte que des cibles Git épinglées à un commit complet) |
| **Un répertoire local (`link:`)** | Pas de versionnement : `git pull`, le plugin se recharge à chaud ; redémarrez si demandé |

Bon à savoir :

- **Les réglages survivent** : une mise à jour ne remplace que le paquet ; la configuration `cordis.patch.yml` et le fichier d'état du plugin (`~/.dsh/plugin-data/dsh-stay-awake/state.json`) sont conservés.
- **Les mises à jour sont enregistrées comme version exacte** : DSH écrit la version installée exacte, il ne suit donc pas `latest` ; la version suivante nécessitera une nouvelle mise à jour manuelle.
- **Le plugin ne vérifie jamais les mises à jour lui-même** — c'est délibéré, il promet de ne pas accéder au réseau. La détection des mises à jour incombe au gestionnaire de plugins de DSH.
- Version actuelle : le pied du panneau affiche `vX.Y.Z` ; `npm view @laraveladmin/dsh-stay-awake version` affiche la dernière publiée.

## Configuration

Surchargez la ligne par id dans le `cordis.patch.yml` du profil :

```yaml
- id: stay-awake
  name: '@laraveladmin/dsh-stay-awake'
  config:
    enabled: true                # interrupteur principal
    scope: system                # system = autoriser la veille de l'écran ; display = garder aussi l'écran allumé
    releaseDelayMs: 30000        # anti-rebond de libération en ms, 0 = libérer immédiatement
    maxHoldHours: 8              # plafond de maintien en heures, 0 = aucun plafond
    includeBackgroundJobs: true  # compter les tâches de fond
    includeMaintenance: true     # compter la maintenance manuelle /compact
    reconcileSeconds: 60         # intervalle de réconciliation, 0 = désactivé
    maxMaintenanceMinutes: 120   # durée maximale d'ouverture d'une plage de maintenance
    caffeinatePath: /usr/bin/caffeinate   # macOS uniquement, surcharge avancée
    sound: true                  # interrupteur principal des sons (interrupteur du panneau)
    soundOnError: true           # son différent pour les échecs
    soundMinSeconds: 0          # rester silencieux en dessous de cette durée, 0 = toujours
    soundOnlyUserTasks: true     # ignorer les tours autonomes
    soundOnQuestion: true        # sonner quand une question/autorisation attend (pas d'interrupteur séparé)
    questionSound: ''            # fichier son personnalisé « votre tour » (chemin absolu)
    questionRepeatSeconds: 20    # répéter le signal tant qu'il n'y a pas de réponse, 0 = une fois
    questionRepeatMaxMinutes: 10 # fenêtre de répétition maximale
    language: null               # surcharge de la langue de l'interface, null = suivre DSH
    supportChannels:             # canaux de don pour la vue Soutenir du panneau
      - { id: alipay, image: https://www.laraveladmin.cn/dist/img/alipay.jpg }
      - { id: wechat, image: https://www.laraveladmin.cn/dist/img/wxpay-2026.jpg }
      # Chaque canal peut avoir fallbackImages : si l'image principale échoue, des miroirs sont essayés dans l'ordre (expliqué plus bas dans le README)
    questionPollMs: 1500         # fréquence de vérification d'une entrée humaine en attente
    soundVolume: 1               # 0-3, macOS/Linux
    successSound: ''             # fichier de fin personnalisé (chemin absolu)
    errorSound: ''               # fichier d'échec personnalisé
    autoResume: true             # réessayer après reconnexion (interrupteur du panneau)
    autoResumeCodes: [TRANSPORT, TIMEOUT]   # codes d'échec qui le déclenchent
    autoResumeProbeHost: api.deepseek.com   # cible de la sonde (TCP, aucune donnée envoyée)
    autoResumeProbePort: 443
    autoResumeProbeIntervalMs: 15000        # intervalle de la sonde
    autoResumeWindowMinutes: 60             # durée pendant laquelle un échec reste réessayable
    autoResumeMaxAttempts: 3                # nouvelles tentatives automatiques par échec
    cost:                       # statistiques de coût (interrupteur/devise du panneau écrivent state.json)
      enabled: true             # interrupteur principal ; désactivé masque les deux UI et arrête les mises à jour de prix
      currency: CNY             # CNY / TWD / HKD / USD / EUR / GBP / JPY / KRW / INR / IDR / THB / VND / RUB / TRY / PLN / SAR / AED / BRL
      decimals: 4               # nombre maximal de décimales
      timezone: Asia/Shanghai   # fuseau pour peak/off-peak et « aujourd'hui »
      workdayRule: legal        # legal = jours ouvrés légaux avec week-ends de rattrapage ; official = lun-ven moins fériés ; weekday = week-ends seulement
      includeMaintenance: true  # compter l'usage pendant /compact
      subagents: aggregate      # aggregate = rattacher au tour créateur et détailler ; self-only = agent principal seul
      pricingUpdate:
        mode: auto              # auto = mise à jour quotidienne ; off = cache/prix intégrés seulement
        intervalHours: 24       # intervalle minimal de mise à jour
      pricing:
        unknownModel: unpriced  # modèles sans prix affichés — ; les tokens restent comptés
        file: ''                # optionnel : JSON de prix local remplaçant les sources automatiques
        models: []              # optionnel : règles de prix en ligne (match + prix/paliers/multiplicateurs)
```

Les valeurs invalides reviennent à leurs valeurs par défaut avec un avertissement ; une configuration erronée ne bloque jamais le chargement.

## Utilisation

**Au quotidien, vous ne faites rien** — le plugin décide tout seul. Voici les seules actions manuelles qui valent la peine d'être connues.

### Vérifier l'état

- Le libellé affiche l'un de : Maintien, Inactif, Libération, Erreur, Inconnu.
- Cliquez dessus pour ouvrir le panneau de réglages avec les sources actives (sessions / maintenance / tâches de fond), la portée, le moteur, la durée de maintien, la raison de l'erreur et la version.

### Panneau de réglages

Un clic sur l'icône ou sur le libellé « Rester éveillé » ouvre un panneau **au-dessus de la barre d'état**, avec la même surface, le même rayon, la même ombre et la même typographie que les popovers fournis `activity` / `usage` :

| Contrôle | Effet |
|---|---|
| Activé | Le désactiver libère l'assertion immédiatement |
| Autoriser la veille de l'écran | Activé = bloquer uniquement la veille système ; désactivé = garder aussi l'écran allumé |
| Sons | Un signal quand une tâche se termine, échoue ou a besoin de votre réponse ; trois boutons les écoutent |
| Réessayer après reconnexion | Relance le tour échoué hors ligne dès que le réseau revient (activé par défaut) |
| Langue de l'interface | Suivre DSH ou fixer la langue propre au plugin (19 langues, nom natif plus l'actuelle) |
| Maintenir | 30 min / 2 h / 4 h / 8 h / Toujours / Annuler, pour des maintiens temporaires ou longs |
| Bloc d'état | Sources actives, portée, moteur, durée de maintien, raison de l'erreur |
| Pied de page | Où se trouvent les options avancées, Soutenir (cœur), lien source, version |
| Soutenir | Le cœur ouvre la vue des dons : onglets Alipay / WeChat Pay, images chargées à la demande, un clic sur un QR l'agrandit **dans l'application** (sans saut vers le navigateur), plus un lien explicite pour ouvrir l'original |

Les préférences **Activé** et **Autoriser la veille de l'écran** sont stockées dans `~/.dsh/plugin-data/dsh-stay-awake/state.json` et survivent à un redémarrage ; tout le reste reste dans `cordis.patch.yml` (la couche patch est la valeur par défaut, le panneau la surcharge). Appuyez sur `Esc` ou cliquez à l'extérieur pour fermer.

### Modifier la configuration

Modifiez le `cordis.patch.yml` du profil comme indiqué ci-dessus ; l'enregistrement recharge le plugin à chaud. Si cela ne prend pas effet, redémarrez DSH.

### Le désactiver temporairement

Mettez `enabled: false`, ou désactivez le plugin sur la page Plugins. Les deux libèrent l'assertion **immédiatement**, sans attendre l'anti-rebond de 30 secondes.

### Désinstaller

Retirez le bundle de la page Plugins ; l'assertion est libérée avec lui et aucun processus ne reste.

## Vérification

L'indicateur se trouve dans la barre d'état du composeur, après les entrées fournies `activity` et `usage`. Il indique l'un de : Maintien, Inactif, Libération, Erreur, Inconnu (hôte injoignable) ou Désactivé. **Cliquez dessus pour ouvrir le panneau de réglages.**

```bash
# macOS : exactement une assertion pendant le travail, aucune sortie au repos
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

## Limites

**Ce qu'aucun outil en espace utilisateur ne peut bloquer** : la veille à la fermeture du capot, la veille manuelle, la veille sur batterie critique et les politiques MDM. Sous macOS, un capot fermé ne continue de tourner qu'en mode clamshell (secteur plus écran externe). Dans WSL, le plugin ne peut inhiber que la distribution, pas l'hôte Windows.

**Périmètre de vérification** : macOS est la plateforme d'acceptation sur matériel réel de l'auteur ; le [registre de vérification](https://gitee.com/laravel-admin/dsh-stay-awake/blob/main/docs/VERIFICATION.md) (en chinois) contient les preuves cas par cas. Windows et Linux sont livrés avec implémentation et tests unitaires, mais leur effet sur l'alimentation doit être confirmé sur la machine correspondante. Une note de version ne présentera jamais « implémenté » comme « vérifié ».

**Compatibilité** : `package.json` déclare `engines.dsh: >=0.2.0`, que le marché de plugins utilise pour son badge de compatibilité ; les versions DSH plus anciennes sont refusées.

**Écritures locales et réseau** : exactement un fichier d'état, `~/.dsh/plugin-data/dsh-stay-awake/state.json` (les préférences du panneau). Il ne modifie pas les plans d'alimentation du système, ne demande aucun privilège, ne lit pas le contenu des sessions et n'utilise pas le réseau pour vérifier les mises à jour. La seule action sortante est la **sonde d'accessibilité TCP** (par défaut `api.deepseek.com:443`, poignée de main uniquement, aucune donnée) tant que « Réessayer après reconnexion » est activé ; couper cet interrupteur l'arrête.

## Langue de l'interface

Le panneau a un sélecteur **Langue de l'interface** comme dernière ligne de la section des interrupteurs :

- **Suivre DSH** est la valeur par défaut : le plugin suit les paramètres régionaux de DSH et l'option affiche celle en cours (`Suivre DSH · 日本語`).
- Choisir une langue **surcharge** les paramètres régionaux pour ce plugin uniquement — le reste de DSH garde ses propres paramètres régionaux. Le choix s'applique immédiatement et est stocké dans `~/.dsh/plugin-data/dsh-stay-awake/state.json`, il survit donc aux rafraîchissements et aux redémarrages.
- Choisir à nouveau « Suivre DSH » rétablit le comportement automatique.
- Chaque option s'affiche comme `nom natif（langue actuelle de l'interface）`, par ex. `English（英语）` dans une interface chinoise et `简体中文（Simplified Chinese）` dans une interface anglaise ; les noms se trouvent dans `i18n/language-names.json` (table complète 19×19, alignée sur les `common.locales` de hyperf-admin et complétée par le néerlandais, le polonais et le thaï).
- La liste provient de `i18n/<locale>.json` et compte **19 langues** : chinois simplifié et traditionnel, anglais, japonais, coréen, allemand, espagnol, français, italien, portugais, russe, néerlandais, polonais, turc, thaï, hindi, indonésien, vietnamien et arabe.
- `zh-CN / zh-Hans → simplifié`, `zh-TW / zh-HK → traditionnel`, les autres langues sont associées par préfixe de langue, les inconnues retombent sur l'anglais.
- Le sens du texte suit la langue **effective** : basculer en arabe fait passer le panneau en RTL alors que le reste de DSH reste en LTR.

## Internationalisation

- L'interface propose **19 langues** : chinois simplifié et traditionnel, anglais, japonais, coréen, allemand, espagnol, français, italien, portugais, russe, néerlandais, polonais, turc, thaï, hindi, indonésien, vietnamien et arabe.
- Le plugin gère sa propre langue (voir Langue de l'interface ci-dessus) : il suit par défaut les paramètres régionaux de DSH et le panneau peut fixer une langue propre. Il n'ajoute plus de langues au menu global de DSH ni n'enregistre de dictionnaires partagés, donc rien d'autre dans l'interface ne change.
- Les traductions se trouvent dans `i18n/<locale>.json` ; `npm run i18n` génère les dictionnaires intégrés, et les tests imposent un jeu de clés identique, aucune valeur vide, aucun reste CJK dans les langues à écriture latine et que le bundle généré corresponde aux sources.
- **L'arabe est de droite à gauche** (`dir="rtl"`, alignement logique, le panneau s'ouvre depuis le bord droit du déclencheur) ; les fragments latins comme `v0.6.1` conservent leur propre direction via `dir="auto"`.
- **Les traductions sont des premières ébauches générées par IA**, non relues par des locuteurs natifs ; les corrections via une PR sur le `i18n/<locale>.json` correspondant (puis `npm run i18n`) sont les bienvenues.

## Développement

```bash
node --test test/*.test.js              # 134 tests unitaires, de câblage et i18n ; aucun runtime DSH requis
node --test test/integration/*.test.js  # tests d'intégration macOS (vrai caffeinate + registre du noyau)
```

Structure :

```
index.js          entrée de l'hôte : câblage des événements, réconciliation, route, cycle de vie
client.js         moitié navigateur : indicateur, panneau et vue de soutien (19 dictionnaires intégrés à la compilation)
lib/config.js     validation et valeurs par défaut de la configuration
lib/activity.js   comptabilité d'activité (structure de données pure)
lib/controller.js machine à états de l'assertion (horloge et alimentation injectables)
lib/platform.js   génération de commandes par plateforme (fonctions pures)
lib/power.js      cycle de vie du processus d'assertion
lib/resume.js     éligibilité à la nouvelle tentative sur échec réseau (reflète conversationContinuation)
lib/probe.js      sonde d'accessibilité TCP
lib/auto-resume.js planificateur de nouvelles tentatives après le retour du réseau
lib/server.js     route de statut de même origine
i18n/             sources de traduction (un JSON par langue + une table de noms)
scripts/build-i18n.mjs  génère les dictionnaires intégrés et locale/<locale>.json
docs/DETAIL*.md   documents de la page de détail du plugin (indicator + panel + detail)
docs/images/detail.en.svg  aperçu de la page de détail du plugin
docs/REQUIREMENTS.md  exigences et critères d'acceptation
docs/VERIFICATION.md  registre de vérification sur machine réelle et lacunes connues
test/             tests unitaires et de câblage
test/integration/ tests d'intégration (macOS)
```

## Publication (mainteneurs)

```bash
npm login --registry https://registry.npmjs.org   # nécessite l'accès au scope @laraveladmin
npm publish                                        # package.json définit publishConfig: public + registre npmjs
```

`npm pack --dry-run` affiche le contenu du tarball (environ 20 fichiers, tests exclus).

## Rejoindre la discussion

Des questions, des retours ou simplement envie de discuter des plugins DSH ? Rejoignez le groupe QQ LaravelAdmin : **391528810**.

<img src="https://cdn.jsdelivr.net/gh/laraveladmin-cn/dsh-stay-awake@main/docs/images/qq-group.png" width="320" alt="QR code du groupe QQ LaravelAdmin">

## Soutenir le projet

Si « Rester éveillé » vous aide, vous pouvez offrir un café à l'auteur. Les dons sont entièrement volontaires et **ne changent jamais la licence, les fonctionnalités ou le rythme des mises à jour**, et ils ne débloquent rien.

<p align="center">
  <a href="https://www.laraveladmin.cn/dist/img/alipay.jpg"><img src="https://www.laraveladmin.cn/dist/img/alipay.jpg" width="200" alt="Code QR de don Alipay"></a>
  <a href="https://www.laraveladmin.cn/dist/img/wxpay-2026.jpg"><img src="https://www.laraveladmin.cn/dist/img/wxpay-2026.jpg" width="200" alt="Code QR de don WeChat Pay"></a>
</p>

> Le panneau possède la même entrée (icône cœur dans le pied de page → Soutenir) ; les images ne se chargent qu'à l'ouverture de cette vue. Ajouter un canal de paiement tient en une ligne sous `supportChannels` dans `cordis.patch.yml` (`id` / `image`, `label` et `url` facultatifs), le texte de l'onglet étant lu depuis `support.channel.<id>` avec repli sur `label` ou `id`.

## Licence

Publié sous la licence [MIT](https://gitee.com/laravel-admin/dsh-stay-awake/blob/main/LICENSE) : utilisez, modifiez, redistribuez et vendez librement, tant que l'avis de copyright et d'autorisation est conservé.
