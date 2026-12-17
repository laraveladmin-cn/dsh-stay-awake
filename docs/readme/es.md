# Mantener despierto · 守夜

**Un plugin de DeepSeek Harness que mantiene la máquina despierta solo mientras hay trabajo sin supervisión en curso y luego la libera automáticamente.**

[简体中文](../README.md) · [繁體中文](zh-Hant.md) · [English](en.md) · [العربية](ar.md) · [Deutsch](de.md) · **Español** · [Français](fr.md) · [हिन्दी](hi.md) · [Bahasa Indonesia](id.md) · [Italiano](it.md) · [日本語](ja.md) · [한국어](ko.md) · [Nederlands](nl.md) · [Polski](pl.md) · [Português](pt.md) · [Русский](ru.md) · [ไทย](th.md) · [Türkçe](tr.md) · [Tiếng Việt](vi.md)

*Traducción asistida por máquina; el README en chino es la versión autorizada.*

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

## Por qué existe

Las tareas largas de DSH mueren en silencio cuando la máquina entra en suspensión por inactividad: los procesos se suspenden, los flujos se cortan, las solicitudes al modelo expiran y las compilaciones en segundo plano se detienen a mitad de camino. El sistema operativo no puede saber que el trabajo sigue vivo — **Mantener despierto** sí. Mantiene la aserción de energía del sistema mientras hay trabajo y la suelta cuando no queda ninguno, para que nunca tengas que acordarte de activarla o desactivarla.

## Qué cuenta como trabajo

La mayoría de los plugins existentes equiparan «una tarea» con «una sesión en estado `running`». En DSH hay al menos tres estados en los que **la sesión no está en ejecución pero el trabajo continúa**:

| Origen | Señal | Por qué necesita un tratamiento propio |
|---|---|---|
| Turnos de agente en ejecución | `agent/status` + `ctx.agents.list()` | La vía principal: salida en streaming y ejecución de herramientas |
| Tareas en segundo plano | `ctx.jobs` más los eventos duraderos `job/registered` / `job/settled` | `run_in_background` sigue ejecutándose después de que el agente queda inactivo |
| Mantenimiento | Eventos de sesión `compaction/start` → `compaction/end` | `Agent.status` informa inactivo durante un `/compact` manual |

La regla es una función pura: `wanted = enabled && (agents + maintenance + jobs > 0)`. En todo el proceso se mantiene exactamente una aserción de energía del sistema.

## Sonidos

Tres momentos reciben una señal cada uno, reproducida en la máquina que ejecuta el host de DSH — te llegan incluso con la ventana minimizada.

- **Hecho**: un sonido por segmento de trabajo (desde que empieza el trabajo hasta que termina todo), incluidas las tareas en segundo plano y varias sesiones. `Glass` por defecto.
- **Pulsaste detener**: silencio. Estás frente al teclado y un sonido de «hecho» sería una mentira.
- **Objetivos / trabajo autónomo**: las finalizaciones de etapa no suenan; el objetivo completo suena una vez cuando termina; una pregunta o aprobación intermedia sí suena.
- **Fallido**: solo cuando el turno **realmente falló** (`error`). Una parada que pulsaste tú, una aprobación rechazada, un subagente terminado por su padre, `max-tokens` o `forked` no cuentan; cuando un segmento de trabajo contiene varios turnos, decide el **último turno de una sesión normal**, así que un reintento exitoso ya no reproduce el sonido de fallo.
- **Tu turno**: el agente hizo una pregunta (`ask_user_question`) o una llamada de herramienta espera aprobación — suena de inmediato, `Ping` por defecto. Es la única señal que puede sonar mientras el turno sigue abierto; sin ella, el agente te esperaría en silencio. Se detecta leyendo `sessionState.pendingInput` del host cada 1,5 segundos (local, sin red). Un solo sonido corto se pasa fácilmente por alto, así que **se repite cada 20 segundos hasta que respondas** (limitado a 10 minutos) y se detiene en el momento en que se responde la pregunta.
- Los segmentos de menos de 20 segundos no suenan; las rondas autónomas de objetivo o programadas no suenan (las preguntas y aprobaciones sí).
- El interruptor maestro **Sonidos** del panel cubre los tres casos; tres botones pequeños (Hecho / Error / Aviso) prueban cada sonido.
- Los archivos de sonido, el volumen, la duración mínima y si suenan las preguntas se configuran en `cordis.patch.yml`.

## Reintento tras reconectar

Cerrar la tapa corta la conexión con un turno en marcha: DSH reintenta `TRANSPORT` / `TIMEOUT` cinco veces con retroceso exponencial y luego se detiene y espera a que pulses Retry. Esta función **pulsa ese botón por ti en cuanto vuelve la red**.

- **Disparador**: un turno terminó con un fallo de red (por defecto `TRANSPORT` / `TIMEOUT`) después de que hubieras enviado entrada y de que se hubiera intentado realmente una petición al modelo. Las cancelaciones del usuario, las esperas de aprobación, los límites de tasa y los errores del servidor nunca lo disparan.
- **Cuándo se activa**: cada 15 segundos el plugin hace una **sonda de conexión TCP** a `api.deepseek.com:443` — solo handshake, sin datos de petición y sin leer contenido de la sesión. El reintento ocurre en la primera sonda correcta. Los temporizadores se suspenden durante la suspensión del host, así que tras un despertar simplemente sigue esperando hasta que el Wi-Fi esté realmente activo.
- **Cómo reintenta**: exactamente como el botón Retry — un **mensaje `retry` vacío** vuelve a ejecutar el paso fallido. No se inyecta texto en la conversación y las llamadas de herramienta ya completadas no se repiten.
- **Presupuesto**: como máximo **3** reintentos automáticos por fallo, válidos durante **60 minutos**. Un mensaje que envíes tú o un turno posterior correcto reinicia el presupuesto. Las sesiones de subagente no se tocan (su padre es responsable del fallo).
- **Apagado significa apagado**: desactivar el interruptor del panel vacía la cola de inmediato; un reinicio del host no conserva reintentos pendientes.
- **Dependencia**: necesita el servicio `sessionController` de DSH (presente en Desktop y Web). Sin él, la función se degrada en silencio — el mantenimiento de la máquina despierta y el sonido siguen funcionando.

## Estadísticas de costes

Muestra en la propia conversación cuánto costó cada petición al modelo. Se calcula localmente a partir de los eventos `usage` que el host ya emite: no lee prompts ni respuestas.

![Cost statistics schematic](../images/cost.en.svg)

- **Por turno**: el importe del turno (p. ej. `¥0.0123`) aparece en la barra de acciones bajo la respuesta, a la derecha del uso, no en una línea aparte. El coste de los subagentes se suma al turno que los creó y se divide en `principal / subagente / total` en el detalle.
- **Total de la sesión**: una píldora de coste junto a `activity` / `usage`, bajo el cuadro de entrada, muestra el total de la sesión (incluido el árbol de subagentes); su popover usa la misma superficie que los demás paneles.
- **El importe es la entrada**: al pasar el ratón 200 ms aparecen los subtotales (entrada fallo / acierto / escritura de caché / salida, pico / valle, peticiones); al hacer clic se abre el detalle por petición y las reglas de cálculo — modelo, hora, los cuatro grupos de tokens, precios unitarios, multiplicador e importe final. No hay ningún botón de «clic para expandir».
- **Reglas de facturación**: cada petición se calcula con la instantánea de precios y tipo de cambio del momento, así que los cambios de precio posteriores no reescriben el historial. Se admiten tramos, coste por petición, multiplicadores, CNY/USD y lectura/escritura de caché; internamente se acumula en enteros de 1e-6 CNY y se muestran 4 decimales (por debajo de `0.0001`, `<0.0001`). El pico/valle de DeepSeek sigue los **días laborables legales chinos (incluidos fines de semana compensatorios)**: pico 09:00–12:00 y 14:00–18:00 hora de Pekín, valle a mitad de precio; `workdayRule` permite `official` o `weekday`.
- **Precios / tipos de cambio / calendario actualizados solos**: cada día el plugin compone fuentes públicas — la página oficial de precios de DeepSeek (Markdown), el XML de tipos de referencia del BCE y los avisos de festivos de gov.cn. Si una fuente oficial no está disponible, recurre a fuentes comunitarias (LiteLLM, holiday-cn) e indica la fuente en el panel; ante fallos conserva la última caché válida y los datos integrados 2025–2027 son el último recurso, así que **nunca hay que mantener un JSON de precios a mano**. Los datos actualizados se guardan en `pricing-cache.json`, por lo que reiniciar funciona al instante.
- **Modelos de terceros**: las reglas casan con el provider/model de cada petición (`assistant/message.source`). Los modelos habituales llegan como list price desde la fuente comunitaria; los recargos de pasarela o precios privados se sobrescriben con `cost.pricing.models` / `cost.pricing.file`; cambiar de modelo a mitad de sesión mantiene los turnos antiguos con sus reglas.
- **Interruptor y moneda**: el panel de costes es solo lectura. Todas las preferencias —el interruptor «Estadísticas de costes», la moneda global (CNY / TWD / HKD / USD / EUR / GBP / JPY / KRW / INR / IDR / THB / VND / RUB / TRY / PLN / SAR / AED / BRL) y el criterio de subagentes— se editan en el panel de ajustes de Stay Awake y se guardan en `state.json`; desactivarlo oculta ambas interfaces y detiene las actualizaciones de precios. Con el interruptor principal apagado también se ocultan las estadísticas de costes (la preferencia se conserva).
- **Modelos sin precio**: los tokens se siguen contando y el importe muestra `—` con una indicación de configuración; nunca se sustituye en silencio por el precio de otro modelo.
- **Privacidad**: solo se leen nombres de modelo y consumo de tokens de los eventos del host; los prompts y las respuestas no se tocan y no se envía ningún dato de la conversación a terceros.

## Comportamiento

- **Antirrebote de liberación** (30 s): el final del último elemento de trabajo no libera de inmediato; un turno nuevo dentro de la ventana cancela la liberación.
- **Límite de retención** (8 h): la aserción se reconstruye en lugar de abandonarse, así que las tareas de todo un día no se ven afectadas.
- **Seguridad ante fallos**: la aserción está ligada al proceso host de DSH — `caffeinate -w <pid>` en macOS, EOF de stdin en Windows, un watchdog del host en Linux. Un fallo del host nunca puede dejar la máquina despierta para siempre.
- **Escalera de reintentos**: una salida inesperada de la aserción se reintenta con retroceso de 1 s → 60 s, nunca se rinde y escribe una entrada de registro una vez por ronda de fallo.
- **Reconciliación**: cada 60 segundos el registro en vivo corrige el estado, cubriendo eventos perdidos y recargas del plugin.

## Capturas de pantalla

Los esquemas anteriores se generan por idioma. Una captura real del panel en funcionamiento está en el [README en chino](../README.md#效果预览), ya que la interfaz solo se capturó en chino.

## Interfaz

**Indicador en la barra de estado del compositor** (debajo del campo de entrada, después de las entradas incluidas `activity` y `usage`):

![Indicador de la barra de estado](../images/indicator.es.svg)

**Panel de ajustes** (haz clic en el indicador):

![Panel de ajustes](../images/panel.es.svg)

> Estos son **esquemas** dibujados a partir del diseño real; la paleta sigue el tema activo de DSH y los textos y controles coinciden con la implementación. Las capturas reales deben tomarse de una interfaz en funcionamiento y aún no se incluyen.
>
> La página del plugin en DSH muestra `docs/images/detail.en.svg` (una vista previa funcional sin texto; `meta.detail` apunta a `docs/DETAIL*.md`).

## Instalación

**Requisitos**: DSH 0.2.x (Desktop o `dsh web`). El plugin no tiene dependencias de terceros en tiempo de ejecución y no necesita una toolchain de Node.

Publicado en npm: [`@laraveladmin/dsh-stay-awake@0.16.0`](https://www.npmjs.com/package/@laraveladmin/dsh-stay-awake)

### Opción 1 — instalar desde npm (recomendado)

Ejecuta esto en una sesión de DSH:

```text
plugin_manager action: install_bundle target: @laraveladmin/dsh-stay-awake
```

Luego **recarga la página de la sesión** (`Cmd + R` en macOS, `Ctrl + R` en Windows); el indicador `☾ Mantener despierto · …` aparece en la barra de estado del compositor.

### Opción 2 — instalar desde Discover (índice autoalojado)

DSH no incluye ninguna fuente de índices. Añade el archivo de índice que publica este paquete de npm y el plugin aparecerá en **Discover**:

1. Abre **Plugins** → **Más** → **Plugins experimentales** y activa **Índices de plugins personalizados**.
2. Abre **Discover** → **Añadir fuente de índice** y pega:

   ```text
   https://raw.githubusercontent.com/laraveladmin-cn/dsh-stay-awake/main/market/index.json
   ```

3. Busca «Mantener despierto» o `dsh-stay-awake` e instala una versión.

> El índice es un documento de plugin-market en formato 1, se actualiza con cada versión y se valida con el validador propio de DSH.
> Alternativa: jsDelivr `https://cdn.jsdelivr.net/npm/@laraveladmin/dsh-stay-awake/market/index.json` (hay que purgar su caché antes de que exponga una versión nueva);
> o una URL de espejo fijada a la versión: `https://registry.npmmirror.com/@laraveladmin/dsh-stay-awake/0.16.0/files/market/index.json`

### Opción 3 — instalar desde la interfaz de DSH (directorio de código local)

Úsalo cuando quieras modificar el código o prefieras no usar npm:

1. Clona el repositorio:

   ```bash
   git clone https://gitee.com/laravel-admin/dsh-stay-awake.git
   ```

2. Abre DSH y ve a **Plugins**.
3. Elige **Añadir plugin** y selecciona el directorio clonado (el que contiene `package.json`).
4. Después de instalar, **recarga la página de la sesión** (`Cmd + R` en macOS, `Ctrl + R` en Windows).

### Opción 4 — pedirle al agente que lo instale

Envía esto al agente en DSH:

> Instala @laraveladmin/dsh-stay-awake en el perfil actual de DSH (o clona https://gitee.com/laravel-admin/dsh-stay-awake e instálalo).

### Comprobaciones tras la instalación

| Comprobación | Esperado |
|---|---|
| Barra de estado del compositor | Aparece el indicador «Mantener despierto» |
| Página de plugins | Una entrada «Mantener despierto» cuyo título y descripción siguen el idioma de la interfaz |
| Aserción de macOS | `pmset -g assertions \| grep caffeinate` muestra una entrada mientras una sesión está en ejecución |
| Liberación en reposo | Unos 30 segundos después de terminar la sesión, el mismo comando no imprime nada |

## Actualización

Cómo se actualiza el plugin depende de cómo se instaló:

| Instalado desde | Cómo actualizar |
|---|---|
| **npm / gestor de plugins** (recomendado) | Abre **Plugins**: la barra de herramientas informa de los plugins actualizables y la tarjeta muestra **Actualización disponible**. Confirma; `pluginManager.updateBundle` de DSH verifica que el destino exista, declare un bundle y acepte la versión de DSH en ejecución, y revierte si falla. Los perfiles sin HMR piden reiniciar |
| **Discover (fuente de índices)** | Cuando el índice lista una versión más nueva, la entrada muestra ambas; instalar la nueva versión la actualiza |
| **Una especificación Git** | Actualiza a un commit nuevo (DSH solo acepta destinos Git fijados a un commit completo) |
| **Un directorio local (`link:`)** | Sin versionado: `git pull`, el plugin se recarga en caliente; reinicia si te lo pide |

Conviene saber:

- **La configuración sobrevive**: una actualización solo reemplaza el paquete; la configuración de `cordis.patch.yml` y el archivo de estado del plugin (`~/.dsh/plugin-data/dsh-stay-awake/state.json`) se conservan.
- **Las actualizaciones se guardan como versión exacta**: DSH escribe la versión instalada exacta, así que no sigue `latest`; la siguiente versión requerirá otra actualización manual.
- **El plugin nunca comprueba actualizaciones por sí mismo** — a propósito, promete no acceder a la red. La detección de actualizaciones corresponde al gestor de plugins de DSH.
- Versión actual: el pie del panel muestra `vX.Y.Z`; `npm view @laraveladmin/dsh-stay-awake version` muestra la última publicada.

## Configuración

Sobrescribe la fila por id en el `cordis.patch.yml` del perfil:

```yaml
- id: stay-awake
  name: '@laraveladmin/dsh-stay-awake'
  config:
    enabled: true                # interruptor maestro
    scope: system                # system = permitir reposo de pantalla; display = mantener también la pantalla encendida
    releaseDelayMs: 30000        # antirrebote de liberación en ms, 0 = liberar de inmediato
    maxHoldHours: 8              # límite de retención en horas, 0 = sin límite
    includeBackgroundJobs: true  # contar tareas en segundo plano
    includeMaintenance: true     # contar el mantenimiento manual de /compact
    reconcileSeconds: 60         # intervalo de reconciliación, 0 = desactivado
    maxMaintenanceMinutes: 120   # duración máxima que puede permanecer abierto un tramo de mantenimiento
    caffeinatePath: /usr/bin/caffeinate   # solo macOS, sobrescritura avanzada
    sound: true                  # interruptor maestro de sonidos (interruptor del panel)
    soundOnError: true           # sonido distinto para fallos
    soundMinSeconds: 0          # silencio por debajo de esta duración, 0 = siempre
    soundOnlyUserTasks: true     # ignorar rondas autónomas
    soundOnQuestion: true        # sonar cuando espera una pregunta/aprobación (sin interruptor aparte)
    questionSound: ''            # archivo de sonido propio para «tu turno» (ruta absoluta)
    questionRepeatSeconds: 20    # repetir la señal mientras no se responda, 0 = una vez
    questionRepeatMaxMinutes: 10 # ventana máxima de repetición
    language: null               # sobrescritura del idioma de la interfaz, null = seguir DSH
    supportChannels:             # canales de donación para la vista Apoyar del panel
      - { id: alipay, image: https://www.laraveladmin.cn/dist/img/alipay.jpg }
      - { id: wechat, image: https://www.laraveladmin.cn/dist/img/wxpay-2026.jpg }
      # Cada canal admite un fallbackImages opcional: si la imagen principal falla, se prueban espejos en orden (se explica más abajo en el README)
    questionPollMs: 1500         # frecuencia con la que se comprueba la entrada humana pendiente
    soundVolume: 1               # 0-3, macOS/Linux
    successSound: ''             # archivo de finalización propio (ruta absoluta)
    errorSound: ''               # archivo de fallo propio
    autoResume: true             # reintentar al reconectar (interruptor del panel)
    autoResumeCodes: [TRANSPORT, TIMEOUT]   # códigos de fallo que lo disparan
    autoResumeProbeHost: api.deepseek.com   # destino de la sonda (TCP, sin enviar datos)
    autoResumeProbePort: 443
    autoResumeProbeIntervalMs: 15000        # intervalo de la sonda
    autoResumeWindowMinutes: 60             # cuánto tiempo sigue siendo reintentable un fallo
    autoResumeMaxAttempts: 3                # reintentos automáticos por fallo
    cost:                       # estadísticas de costes (interruptor/moneda del panel escriben state.json)
      enabled: true             # interruptor general; apagado oculta ambas UI y detiene la actualización de precios
      currency: CNY             # CNY / TWD / HKD / USD / EUR / GBP / JPY / KRW / INR / IDR / THB / VND / RUB / TRY / PLN / SAR / AED / BRL
      decimals: 4               # máximo de decimales
      timezone: Asia/Shanghai   # zona horaria para pico/valle y "hoy"
      workdayRule: legal        # legal = días laborables legales con fines de semana compensatorios; official = lun-vie menos festivos; weekday = solo fines de semana
      includeMaintenance: true  # contar el uso durante /compact
      subagents: aggregate      # aggregate = sumar al turno creador y separar; self-only = solo agente principal
      pricingUpdate:
        mode: auto              # auto = actualizar a diario; off = solo caché/precios integrados
        intervalHours: 24       # intervalo mínimo de actualización
      pricing:
        unknownModel: unpriced  # modelos sin precio muestran —; los tokens se siguen contando
        file: ''                # opcional: JSON de precios local que sobrescribe las fuentes automáticas
        models: []              # opcional: reglas de precio en línea (match + precios/tramos/multiplicadores)
```

Los valores no válidos vuelven a sus valores por defecto con un aviso; una configuración incorrecta nunca bloquea la carga.

## Uso

**En el día a día no haces nada** — el plugin decide por sí solo. Estas son las únicas acciones manuales que merece la pena conocer.

### Consultar el estado

- La etiqueta muestra uno de: Manteniendo, Sin mantener, Liberando, Error, Desconocido.
- Haz clic en ella para abrir el panel de ajustes con las fuentes activas (sesiones / mantenimiento / tareas en segundo plano), el alcance, el motor, el tiempo mantenido, el motivo del error y la versión.

### Panel de ajustes

Hacer clic en el icono o en la etiqueta «Mantener despierto» abre un panel **encima de la barra de estado**, con la misma superficie, radio, sombra y tipografía que los popovers incluidos `activity` / `usage`:

| Control | Efecto |
|---|---|
| Activado | Desactivarlo libera la aserción de inmediato |
| Permitir reposo de pantalla | Activado = solo bloquear la suspensión del sistema; desactivado = mantener también la pantalla encendida |
| Sonidos | Un sonido cuando una tarea termina, falla o necesita tu respuesta; tres botones prueban cada uno |
| Reintentar al reconectar | Reintenta el turno que falló sin conexión cuando vuelve la red (activado por defecto) |
| Idioma de la interfaz | Seguir DSH o fijar el idioma propio del plugin (19 idiomas, nombre nativo más el actual) |
| Mantener | 30 min / 2 h / 4 h / 8 h / Siempre / Cancelar, para mantenimientos temporales o prolongados |
| Bloque de estado | Fuentes activas, alcance, motor, tiempo mantenido, motivo del error |
| Pie de página | Dónde están las opciones avanzadas, Apoyar (corazón), enlace al código, versión |
| Apoyar | El corazón abre la vista de donaciones: pestañas Alipay / WeChat Pay, imágenes cargadas de forma diferida, clic en un QR para ampliarlo **en la app** (sin saltar al navegador), y un enlace explícito para abrir el original |

Las preferencias **Activado** y **Permitir reposo de pantalla** se guardan en `~/.dsh/plugin-data/dsh-stay-awake/state.json` y sobreviven a un reinicio; todo lo demás permanece en `cordis.patch.yml` (la capa patch es el valor por defecto y el panel la sobrescribe). Pulsa `Esc` o haz clic fuera para cerrar.

### Cambiar la configuración

Edita el `cordis.patch.yml` del perfil como se muestra arriba; guardar recarga el plugin en caliente. Si no surte efecto, reinicia DSH.

### Desactivarlo temporalmente

Pon `enabled: false` o desactiva el plugin en la página de plugins. Ambas cosas liberan la aserción **de inmediato**, sin esperar el antirrebote de 30 segundos.

### Desinstalar

Quita el bundle de la página de plugins; la aserción se libera con él y no queda ningún proceso.

## Verificación

El indicador está en la barra de estado del compositor, después de las entradas incluidas `activity` y `usage`. Informa de uno de: Manteniendo, Sin mantener, Liberando, Error, Desconocido (host inaccesible) o Apagado. **Haz clic en él para abrir el panel de ajustes.**

```bash
# macOS: exactamente una aserción mientras trabaja, ninguna salida en reposo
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

## Limitaciones

**Lo que ninguna herramienta en espacio de usuario puede bloquear**: la suspensión al cerrar la tapa, la suspensión manual, la suspensión por batería crítica y las políticas MDM. En macOS, con la tapa cerrada solo sigue funcionando mediante el modo clamshell (alimentación más una pantalla externa). Dentro de WSL el plugin solo puede inhibir la distribución, no el host de Windows.

**Alcance de la verificación**: macOS es la plataforma de aceptación en hardware real del autor; el [registro de verificación](https://gitee.com/laravel-admin/dsh-stay-awake/blob/main/docs/VERIFICATION.md) (en chino) contiene la evidencia caso por caso. Windows y Linux se distribuyen con implementación y pruebas unitarias, pero su efecto sobre la energía debe confirmarse en la máquina correspondiente. Una nota de versión nunca presentará «implementado» como «verificado».

**Compatibilidad**: `package.json` declara `engines.dsh: >=0.2.0`, que el mercado de plugins usa para su insignia de compatibilidad; las versiones anteriores de DSH se rechazan.

**Escrituras locales y red**: exactamente un archivo de estado, `~/.dsh/plugin-data/dsh-stay-awake/state.json` (las preferencias del panel). No modifica los planes de energía del sistema, no solicita privilegios, no lee el contenido de las sesiones ni usa la red para comprobar actualizaciones. La única acción saliente es la **sonda de alcanzabilidad TCP** (por defecto `api.deepseek.com:443`, solo handshake, sin datos) mientras «Reintentar al reconectar» está activado; desactivar ese interruptor la detiene.

## Idioma de la interfaz

El panel tiene un selector **Idioma de la interfaz** como última fila de la sección de interruptores:

- **Seguir DSH** es el valor por defecto: el plugin sigue la configuración regional de DSH y la opción muestra la actual (`Seguir DSH · 日本語`).
- Elegir un idioma **sobrescribe** la configuración solo para este plugin — el resto de DSH conserva su propia configuración regional. La elección se aplica de inmediato y se guarda en `~/.dsh/plugin-data/dsh-stay-awake/state.json`, así que sobrevive a recargas y reinicios.
- Elegir «Seguir DSH» de nuevo restaura el comportamiento automático.
- Cada opción se muestra como `nombre nativo（idioma actual de la interfaz）`, p. ej. `English（英语）` en una interfaz en chino y `简体中文（Simplified Chinese）` en una en inglés; los nombres están en `i18n/language-names.json` (tabla completa de 19×19, alineada con los `common.locales` de hyperf-admin y ampliada con neerlandés/polaco/tailandés).
- La lista proviene de `i18n/<locale>.json` e incluye **19 idiomas**: chino simplificado y tradicional, inglés, japonés, coreano, alemán, español, francés, italiano, portugués, ruso, neerlandés, polaco, turco, tailandés, hindi, indonesio, vietnamita y árabe.
- `zh-CN / zh-Hans → simplificado`, `zh-TW / zh-HK → tradicional`, el resto se empareja por prefijo de idioma y los desconocidos recurren al inglés.
- La dirección del texto sigue el idioma **efectivo**: cambiar a árabe pasa el panel a RTL aunque el resto de DSH siga en LTR.

## Internacionalización

- La interfaz incluye **19 idiomas**: chino simplificado y tradicional, inglés, japonés, coreano, alemán, español, francés, italiano, portugués, ruso, neerlandés, polaco, turco, tailandés, hindi, indonesio, vietnamita y árabe.
- El plugin gestiona su propio idioma (véase Idioma de la interfaz arriba): por defecto sigue la configuración regional de DSH y el panel puede fijar su propio idioma. Ya no añade idiomas al menú global de DSH ni registra diccionarios compartidos, así que nada más de la interfaz cambia.
- Las traducciones están en `i18n/<locale>.json`; `npm run i18n` genera los diccionarios incrustados y las pruebas exigen un conjunto de claves idéntico, sin valores vacíos, sin restos CJK en los idiomas de escritura latina y que el paquete generado coincida con las fuentes.
- **El árabe es de derecha a izquierda** (`dir="rtl"`, alineación lógica, el panel crece desde el borde derecho del disparador); los fragmentos latinos como `v0.6.1` conservan su propia dirección mediante `dir="auto"`.
- **Las traducciones son primeros borradores generados por IA**, no revisados por hablantes nativos; se agradecen correcciones mediante un PR al `i18n/<locale>.json` correspondiente (y después `npm run i18n`).

## Desarrollo

```bash
node --test test/*.test.js              # 134 pruebas unitarias, de cableado y de i18n; no se necesita runtime de DSH
node --test test/integration/*.test.js  # pruebas de integración de macOS (caffeinate real + registro del kernel)
```

Estructura:

```
index.js          entrada del host: cableado de eventos, reconciliación, ruta, ciclo de vida
client.js         mitad del navegador: indicador, panel y vista de apoyo (la compilación incrusta 19 diccionarios)
lib/config.js     validación y valores por defecto de la configuración
lib/activity.js   contabilidad de actividad (estructura de datos pura)
lib/controller.js máquina de estados de la aserción (reloj y energía inyectables)
lib/platform.js   generación de comandos por plataforma (funciones puras)
lib/power.js      ciclo de vida del proceso de aserción
lib/resume.js     elegibilidad de reintento por fallo de red (refleja conversationContinuation)
lib/probe.js      sonda de alcanzabilidad TCP
lib/auto-resume.js planificador de reintentos tras volver la red
lib/server.js     ruta de estado del mismo origen
i18n/             fuentes de traducción (un JSON por idioma + una tabla de nombres)
scripts/build-i18n.mjs  genera los diccionarios incrustados y locale/<locale>.json
docs/DETAIL*.md   documentos de la página de detalle del plugin (indicator + panel + detail)
docs/images/detail.en.svg  vista previa de la página de detalle del plugin
docs/REQUIREMENTS.md  requisitos y criterios de aceptación
docs/VERIFICATION.md  registro de verificación en máquina real y lagunas conocidas
test/             pruebas unitarias y de cableado
test/integration/ pruebas de integración (macOS)
```

## Publicación (mantenedores)

```bash
npm login --registry https://registry.npmjs.org   # requiere acceso al scope @laraveladmin
npm publish                                        # package.json define publishConfig: public + registro npmjs
```

`npm pack --dry-run` muestra el contenido del tarball (unos 20 archivos, pruebas excluidas).

## Únete a la conversación

¿Preguntas, comentarios o simplemente ganas de charlar sobre plugins de DSH? Únete al grupo QQ de LaravelAdmin: **391528810**.

<img src="https://cdn.jsdelivr.net/gh/laraveladmin-cn/dsh-stay-awake@main/docs/images/qq-group.png" width="320" alt="Código QR del grupo QQ de LaravelAdmin">

## Apoyar el proyecto

Si «Mantener despierto» te ayuda, puedes invitar al autor a un café. Las donaciones son totalmente voluntarias y **nunca cambian la licencia, las funciones ni el ritmo de actualización**, y no desbloquean nada.

<p align="center">
  <a href="https://www.laraveladmin.cn/dist/img/alipay.jpg"><img src="https://www.laraveladmin.cn/dist/img/alipay.jpg" width="200" alt="Código QR para donar por Alipay"></a>
  <a href="https://www.laraveladmin.cn/dist/img/wxpay-2026.jpg"><img src="https://www.laraveladmin.cn/dist/img/wxpay-2026.jpg" width="200" alt="Código QR para donar por WeChat Pay"></a>
</p>

> El panel tiene la misma entrada (icono de corazón en el pie → Apoyar); las imágenes solo se cargan al abrir esa vista. Añadir un canal de pago es una línea bajo `supportChannels` en `cordis.patch.yml` (`id` / `image`, `label` y `url` opcionales); el texto de la pestaña se lee de `support.channel.<id>` y recurre a `label` o `id`.

## Licencia

Publicado bajo la licencia [MIT](https://gitee.com/laravel-admin/dsh-stay-awake/blob/main/LICENSE): úsalo, modifícalo, redistribúyelo y véndelo libremente, siempre que se conserven el aviso de copyright y de permiso.
