# Manter acordado · 守夜

**Um plugin do DeepSeek Harness que mantém a máquina acordada apenas enquanto há trabalho sem supervisão em execução e libera a máquina automaticamente quando o trabalho termina.**

[简体中文](../README.md) · [繁體中文](zh-Hant.md) · [English](en.md) · [العربية](ar.md) · [Deutsch](de.md) · [Español](es.md) · [Français](fr.md) · [हिन्दी](hi.md) · [Bahasa Indonesia](id.md) · [Italiano](it.md) · [日本語](ja.md) · [한국어](ko.md) · [Nederlands](nl.md) · [Polski](pl.md) · **Português** · [Русский](ru.md) · [ไทย](th.md) · [Türkçe](tr.md) · [Tiếng Việt](vi.md)

*Tradução assistida por máquina; o README em chinês é a fonte autoritativa.*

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

## Por que isto existe

Tarefas longas do DSH morrem em silêncio quando a máquina entra em repouso por inatividade: os processos são suspensos, os streams caem, as requisições ao modelo expiram e as compilações em segundo plano param no meio. O sistema operacional não consegue saber que o trabalho continua vivo — o **Stay awake** consegue. Ele mantém a asserção de energia do sistema enquanto há trabalho e a libera quando não há, para que você nunca precise lembrar de ligá-lo ou desligá-lo.

## O que conta como trabalho

A maioria dos plugins existentes equipara "uma tarefa" a "uma sessão no estado running". O DSH tem pelo menos três estados em que **a sessão não está em execução, mas o trabalho continua**:

| Fonte | Sinal | Por que precisa de tratamento próprio |
|---|---|---|
| Turnos de agente em execução | `agent/status` + `ctx.agents.list()` | O caminho principal: saída em streaming e execução de ferramentas |
| Tarefas em segundo plano | `ctx.jobs` mais os eventos duráveis `job/registered` / `job/settled` | O `run_in_background` continua sendo executado após o agente ficar ocioso |
| Manutenção | eventos de sessão `compaction/start` → `compaction/end` | O `Agent.status` reporta ocioso durante um `/compact` manual |

A regra é uma função pura: `wanted = enabled && (agents + maintenance + jobs > 0)`. Exatamente uma asserção de energia do sistema é mantida em todo o processo.

## Sons

Três momentos recebem cada um a sua indicação sonora, reproduzida na máquina que executa o host do DSH — elas chegam até você mesmo com a janela minimizada.

- **Concluído**: um sinal por segmento de trabalho (do início do trabalho até a conclusão de tudo), incluindo tarefas em segundo plano e várias sessões. `Glass` por padrão.
- **Você pressionou parar**: silencioso. Você está no teclado, e um som de "concluído" seria uma mentira.
- **Metas / trabalho autônomo**: as conclusões de etapa permanecem silenciosas; a meta inteira toca uma vez quando é desarmada; uma pergunta ou aprovação no meio ainda toca.
- **Falha**: apenas quando o turno **realmente deu erro** (`error`). Um stop que você pressionou, uma aprovação rejeitada, um subagente encerrado pelo pai, `max-tokens` ou `forked` não contam; quando um segmento de trabalho contém vários turnos, o **último turno de sessão comum** decide, então um sucesso repetido não toca mais o sinal de falha.
- **Sua vez**: o agente fez uma pergunta (`ask_user_question`) ou uma chamada de ferramenta aguarda aprovação — toca imediatamente, `Ping` por padrão. Esta é a única indicação que pode disparar enquanto o turno ainda está aberto; sem ela, o agente esperaria por você em silêncio. Ela é detectada lendo o `sessionState.pendingInput` do host a cada 1,5 segundos (local, sem rede). Um sinal curto é fácil de perder, por isso ele **se repete a cada 20 segundos até você responder** (limitado a 10 minutos) e para no momento em que a pergunta é respondida.
- Segmentos com menos de 20 segundos permanecem silenciosos; rodadas autônomas de metas/agendadas permanecem silenciosas (perguntas e aprovações ainda tocam).
- O interruptor principal **Sons** do painel cobre os três; três pequenos botões (Concluído / Erro / Aviso) testam cada sinal.
- Os arquivos de som, o volume, a duração mínima e se as perguntas tocam ficam em `cordis.patch.yml`.

## Repetir após reconectar

Fechar a tampa derruba a conexão no meio de um turno em execução: o DSH repete `TRANSPORT` / `TIMEOUT` cinco vezes com backoff, depois para e espera você pressionar Retry. Este recurso **pressiona esse botão por você quando a rede volta**.

- **Gatilho**: um turno terminou com uma falha de classe de rede (padrão `TRANSPORT` / `TIMEOUT`) depois de você ter enviado entrada e de uma requisição ao modelo ter sido realmente tentada. Abortos do usuário, esperas de aprovação, limites de taxa e erros do servidor nunca o disparam.
- **Quando dispara**: a cada 15 segundos o plugin faz uma **sondagem de conexão TCP** para `api.deepseek.com:443` — apenas o handshake, sem dados de requisição, sem ler conteúdo de sessão. A repetição acontece na primeira sondagem bem-sucedida. Os temporizadores ficam suspensos durante o repouso do host, então após acordar ele simplesmente continua esperando até o Wi-Fi estar realmente ativo.
- **Como repete**: exatamente como o botão Retry — uma **mensagem `retry` vazia** reexecuta a etapa que falhou. Nenhum texto é injetado na conversa e as chamadas de ferramenta concluídas não são reproduzidas.
- **Orçamento**: no máximo **3** repetições automáticas por falha, válidas por **60 minutos**. Uma mensagem que você mesmo envie, ou um turno posterior bem-sucedido, reinicia o orçamento. As sessões de subagente ficam intocadas (o pai é o dono da falha).
- **Desligado é desligado**: desativar o interruptor do painel limpa a fila imediatamente; reiniciar o host não mantém repetições pendentes.
- **Dependência**: precisa do serviço `sessionController` do DSH (presente no Desktop e na Web). Sem ele o recurso degrada silenciosamente — o bloqueio de repouso e o som continuam funcionando.

## Estatísticas de custo

Mostra na própria conversa quanto custou cada pedido ao modelo. O cálculo é local, a partir dos eventos `usage` que o host já emite: prompts e respostas não são lidos.

![Cost statistics schematic](../images/cost.en.svg)

- **Por turno**: o valor do turno (ex. `¥0.0123`) aparece na barra de ações abaixo da resposta, à direita do uso, não numa linha separada. O custo dos subagentes é somado ao turno que os criou e dividido em `principal / subagente / total`.
- **Total da sessão**: uma pílula de custo ao lado de `activity` / `usage`, abaixo da caixa de entrada, mostra o total da sessão (incluindo a árvore de subagentes); o popover usa a mesma superfície dos demais painéis.
- **O valor é a entrada**: passar o rato 200 ms mostra os subtotais (entrada não atendida / atendida / escrita de cache / saída, pico / vale, pedidos); clicar abre o detalhe por pedido e as regras de cálculo — modelo, hora, os quatro grupos de tokens, preços unitários, multiplicador e valor final. Não há botão "clique para expandir".
- **Regras de cobrança**: cada pedido é calculado com o snapshot de preços e câmbio do momento, pelo que alterações posteriores não reescrevem o histórico. Suporta escalões, custo por pedido, multiplicadores, CNY/USD e leitura/escrita de cache; internamente acumula em inteiros de 1e-6 CNY e mostra 4 casas decimais (abaixo de `0.0001` aparece `<0.0001`). O pico/vale da DeepSeek segue os **dias úteis legais chineses (incluindo fins de semana de compensação)**: pico 09:00–12:00 e 14:00–18:00 hora de Pequim, vale a metade do preço; `workdayRule` permite `official` ou `weekday`.
- **Preços / câmbio / calendário atualizados automaticamente**: todos os dias o plugin reúne fontes públicas — a página oficial de preços da DeepSeek (Markdown), o XML das taxas de referência do BCE e os avisos de feriados do gov.cn. Se uma fonte oficial não estiver disponível, recorre a fontes comunitárias (LiteLLM, holiday-cn) e indica a origem no painel; em caso de falha mantém a última cache válida e os dados integrados 2025–2027 são o último recurso, por isso **nunca há um JSON de preços para manter à mão**. Os dados atualizados ficam em `pricing-cache.json`, pelo que reiniciar funciona de imediato.
- **Modelos de terceiros**: as regras correspondem ao provider/model de cada pedido (`assistant/message.source`). Modelos comuns vêm como list price das fontes comunitárias; acréscimos de gateway ou preços privados substituem-se com `cost.pricing.models` / `cost.pricing.file`; mudar de modelo a meio da sessão mantém os turnos antigos com as regras da altura.
- **Interruptor e moeda**: o painel de custos é apenas leitura. Todas as preferências — interruptor «Estatísticas de custo», moeda global (CNY / TWD / HKD / USD / EUR / GBP / JPY / KRW / INR / IDR / THB / VND / RUB / TRY / PLN / SAR / AED / BRL) e critério de subagentes — são editadas no painel das definições do Stay Awake e guardadas em `state.json`; desativar esconde as duas interfaces e para as atualizações de preços. Com o interruptor principal desligado, as estatísticas de custo também são ocultadas (a preferência é mantida).
- **Modelos sem preço**: os tokens continuam a ser contados e o valor mostra `—` com uma indicação de configuração; nunca se substitui silenciosamente pelo preço de outro modelo.
- **Privacidade**: só são lidos nomes de modelo e consumo de tokens dos eventos do host; prompts e respostas nunca são tocados e nenhum dado da conversa é enviado a terceiros.

## Comportamento

- **Debounce de liberação** (30 s): o fim do último item de trabalho não libera imediatamente; um novo turno dentro da janela cancela a liberação.
- **Limite de retenção** (8 h): a asserção é reconstruída em vez de abandonada, então tarefas que duram o dia inteiro não são afetadas.
- **Segurança contra falhas**: a asserção está vinculada ao processo host do DSH — `caffeinate -w <pid>` no macOS, EOF do stdin no Windows, um watchdog do host no Linux. Uma falha do host nunca pode manter a máquina acordada para sempre.
- **Escada de repetição**: uma saída inesperada da asserção é repetida com backoff de 1 s → 60 s, nunca desiste e registra no log uma vez por rodada de falha.
- **Reconciliação**: a cada 60 segundos o registro ativo corrige o estado, cobrindo eventos perdidos e recarregamentos do plugin.

## Capturas de tela

Os esquemas acima são gerados por idioma. Uma captura real do painel em execução está no [README chinês](../README.md#效果预览), já que a interface só foi capturada em chinês.


## Interface

**Indicador na barra de status do compositor** (abaixo da entrada, depois das entradas `activity` e `usage` incluídas):

![Indicador da barra de status](../images/indicator.pt.svg)

**Painel de configurações** (clique no indicador):

![Painel de configurações](../images/panel.pt.svg)

> Estes são **esquemas** desenhados a partir do layout real; a paleta segue o tema ativo do DSH e os textos e controles correspondem à implementação. Capturas reais precisam ser feitas a partir de uma interface em execução e ainda não estão incluídas.
>
> A página de plugin do DSH mostra `docs/images/detail.en.svg` (uma prévia de recursos sem texto; `meta.detail` aponta para `docs/DETAIL*.md`).

## Instalação

**Requisitos**: DSH 0.2.x (Desktop ou `dsh web`). O plugin não tem dependências de runtime de terceiros e não precisa de toolchain Node.

Publicado no npm: [`@laraveladmin/dsh-stay-awake@0.16.0`](https://www.npmjs.com/package/@laraveladmin/dsh-stay-awake)

### Opção 1 — instalar pelo npm (recomendado)

Execute isto numa sessão do DSH:

```text
plugin_manager action: install_bundle target: @laraveladmin/dsh-stay-awake
```

Depois **recarregue a página da sessão** (`Cmd + R` no macOS, `Ctrl + R` no Windows); o indicador `☾ Manter acordado · …` aparece na barra de status do compositor.

### Opção 2 — instalar pelo Discover (índice auto-hospedado)

O DSH não inclui nenhuma fonte de índice. Adicione o arquivo de índice publicado por este pacote npm e o plugin aparece no **Discover**:

1. Abra **Plugins** → **Mais** → **Plugins experimentais** e ative **Índices de plugins personalizados**.
2. Abra **Discover** → **Adicionar fonte de índice** e cole:

   ```text
   https://raw.githubusercontent.com/laraveladmin-cn/dsh-stay-awake/main/market/index.json
   ```

3. Pesquise por "Stay awake" ou `dsh-stay-awake` e instale uma versão.

> O índice é um documento de formato 1 do mercado de plugins, atualizado a cada lançamento e validado com o validador oficial do DSH.
> Alternativa: jsDelivr `https://cdn.jsdelivr.net/npm/@laraveladmin/dsh-stay-awake/market/index.json` (seu cache precisa ser limpo antes de ele expor um novo lançamento);
> ou uma URL de espelho com versão fixada: `https://registry.npmmirror.com/@laraveladmin/dsh-stay-awake/0.16.0/files/market/index.json`

### Opção 3 — instalar pela interface do DSH (diretório de código local)

Use isto quando quiser modificar o código ou preferir não usar o npm:

1. Clone o repositório:

   ```bash
   git clone https://gitee.com/laravel-admin/dsh-stay-awake.git
   ```

2. Abra o DSH e vá para **Plugins**.
3. Escolha **Adicionar plugin** e selecione o diretório clonado (o que contém o `package.json`).
4. Após a instalação, **recarregue a página da sessão** (`Cmd + R` no macOS, `Ctrl + R` no Windows).

### Opção 4 — pedir ao agente para instalar

Envie isto ao agente no DSH:

> Instale @laraveladmin/dsh-stay-awake no perfil DSH atual (ou clone https://gitee.com/laravel-admin/dsh-stay-awake e instale).

### Verificações pós-instalação

| Verificação | Esperado |
|---|---|
| Barra de status do compositor | O indicador "Stay awake" aparece |
| Página de plugins | Uma linha "Stay awake" cujo título e descrição seguem o idioma da interface |
| Asserção no macOS | `pmset -g assertions \| grep caffeinate` mostra uma entrada enquanto uma sessão está em execução |
| Liberação em ociosidade | Cerca de 30 segundos após o fim da sessão, o mesmo comando não imprime nada |

## Atualização

Como o plugin se atualiza depende de como foi instalado:

| Instalado de | Como atualizar |
|---|---|
| **npm / gerenciador de plugins** (recomendado) | Abra **Plugins**: a barra de ferramentas informa os plugins atualizáveis e o cartão mostra **Atualização disponível**. Confirme; o `pluginManager.updateBundle` do DSH verifica se o destino existe, declara um bundle e aceita a versão do DSH em execução, e reverte em caso de falha. Perfis sem HMR pedem uma reinicialização |
| **Discover (fonte de índice)** | Assim que o índice lista uma versão mais nova, a entrada mostra ambas; instalar a nova versão atualiza |
| **Uma especificação Git** | Atualize para um novo commit (o DSH só aceita destinos Git fixados num commit completo) |
| **Um diretório local (`link:`)** | Sem versionamento: `git pull`, o plugin recarrega a quente; reinicie se for solicitado |

Vale saber:

- **As configurações sobrevivem**: uma atualização apenas substitui o pacote; a configuração `cordis.patch.yml` e o arquivo de estado do plugin (`~/.dsh/plugin-data/dsh-stay-awake/state.json`) são mantidos.
- **As atualizações são gravadas como uma versão exata**: o DSH grava a versão exata instalada, então não segue `latest`; o próximo lançamento exige outra atualização manual.
- **O plugin nunca verifica atualizações sozinho** — deliberado, ele não promete acesso à rede. A detecção de atualizações pertence ao gerenciador de plugins do DSH.
- Versão atual: o rodapé do popover mostra `vX.Y.Z`; `npm view @laraveladmin/dsh-stay-awake version` mostra a última publicada.

## Configuração

Substitua a linha por id no `cordis.patch.yml` do perfil:

```yaml
- id: stay-awake
  name: '@laraveladmin/dsh-stay-awake'
  config:
    enabled: true                # interruptor principal
    scope: system                # system = permitir repouso da tela; display = manter também a tela ligada
    releaseDelayMs: 30000        # debounce de liberação em ms, 0 = liberar imediatamente
    maxHoldHours: 8              # limite de retenção em horas, 0 = sem limite
    includeBackgroundJobs: true  # contar tarefas em segundo plano
    includeMaintenance: true     # contar manutenção /compact manual
    reconcileSeconds: 60         # intervalo de reconciliação, 0 = desativado
    maxMaintenanceMinutes: 120   # duração máxima de um intervalo de manutenção aberto
    caffeinatePath: /usr/bin/caffeinate   # apenas macOS, substituição avançada
    sound: true                  # interruptor principal dos sons (alternador do painel)
    soundOnError: true           # som diferente para falhas
    soundMinSeconds: 0          # silêncio abaixo desta duração, 0 = sempre
    soundOnlyUserTasks: true     # ignorar rodadas autônomas
    soundOnQuestion: true        # tocar quando uma pergunta/aprovação espera (sem alternador separado)
    questionSound: ''            # arquivo de som personalizado de "sua vez" (caminho absoluto)
    questionRepeatSeconds: 20    # repetir o sinal enquanto sem resposta, 0 = uma vez
    questionRepeatMaxMinutes: 10 # janela máxima de repetição
    language: null               # substituição do idioma da interface, null = seguir o DSH
    supportChannels:             # canais de doação para a vista Apoiar do painel
      - { id: alipay, image: https://www.laraveladmin.cn/dist/img/alipay.jpg }
      - { id: wechat, image: https://www.laraveladmin.cn/dist/img/wxpay-2026.jpg }
      # cada canal aceita fallbackImages: espelhos tentados em ordem se a imagem principal falhar (explicado abaixo no README)
    questionPollMs: 1500         # frequência de verificação de entrada humana pendente
    soundVolume: 1               # 0-3, macOS/Linux
    successSound: ''             # arquivo de conclusão personalizado (caminho absoluto)
    errorSound: ''               # arquivo de falha personalizado
    autoResume: true             # repetir após reconectar (alternador do painel)
    autoResumeCodes: [TRANSPORT, TIMEOUT]   # códigos de falha que o disparam
    autoResumeProbeHost: api.deepseek.com   # alvo da sonda (TCP, sem envio de dados)
    autoResumeProbePort: 443
    autoResumeProbeIntervalMs: 15000        # intervalo da sonda
    autoResumeWindowMinutes: 60             # por quanto tempo uma falha continua repetível
    autoResumeMaxAttempts: 3                # repetições automáticas por falha
    cost:                       # estatísticas de custo (interruptor/moeda do painel escrevem state.json)
      enabled: true             # interruptor geral; desligado esconde as duas UI e para as atualizações de preços
      currency: CNY             # CNY / TWD / HKD / USD / EUR / GBP / JPY / KRW / INR / IDR / THB / VND / RUB / TRY / PLN / SAR / AED / BRL
      decimals: 4               # máximo de casas decimais
      timezone: Asia/Shanghai   # fuso para pico/vale e "hoje"
      workdayRule: legal        # legal = dias úteis legais com fins de semana de compensação; official = seg-sex menos feriados; weekday = só fins de semana
      includeMaintenance: true  # contar o uso durante /compact
      subagents: aggregate      # aggregate = somar ao turno criador e dividir; self-only = só agente principal
      pricingUpdate:
        mode: auto              # auto = atualizar diariamente; off = só cache/preços integrados
        intervalHours: 24       # intervalo mínimo de atualização
      pricing:
        unknownModel: unpriced  # modelos sem preço mostram —; os tokens continuam a contar
        file: ''                # opcional: JSON de preços local que substitui as fontes automáticas
        models: []              # opcional: regras de preço inline (match + preços/escalões/multiplicadores)
```

Valores inválidos voltam aos padrões com um aviso; uma configuração ruim nunca bloqueia o carregamento.

## Uso

**No dia a dia você não faz nada** — o plugin decide sozinho. Estas são as únicas ações manuais que vale a pena conhecer.

### Verificar o estado

- O rótulo mostra um de: Mantendo, Sem manter, Liberando, Erro, Desconhecido.
- Clique nele para abrir o painel de configurações, que mostra Fontes ativas (Sessões / Manutenção / Tarefas em segundo plano), Escopo, Mecanismo, Mantido há, Motivo e a versão.

### Painel de configurações

Clicar no ícone ou no rótulo "Stay awake" abre um painel **acima da barra de status**, usando a mesma superfície, raio, sombra e tipografia dos popovers `activity` / `usage` incluídos:

| Controle | Efeito |
|---|---|
| Ativado | Desativá-lo libera a asserção imediatamente |
| Permitir repouso da tela | Ligado = bloquear apenas o repouso do sistema; desligado = manter também a tela ligada |
| Sons | Um sinal quando uma tarefa termina, falha ou precisa da sua resposta; três botões testam cada um |
| Repetir após reconectar | Repete o turno que falhou offline quando a rede volta (ligado por padrão) |
| Idioma da interface | Seguir o DSH ou fixar o idioma próprio do plugin (19 idiomas, nome nativo mais o atual) |
| Manter por | 30 min / 2 h / 4 h / 8 h / Sempre / Cancelar, para retenções temporárias ou longas |
| Bloco de estado | Fontes ativas, Escopo, Mecanismo, Mantido há, Motivo |
| Rodapé | Opções avançadas em cordis.patch.yml, Apoiar (coração), Abrir o repositório do código, Ver esta versão no npm, versão |
| Apoiar | O coração abre a vista de doações: abas Alipay / WeChat Pay, imagens carregadas sob demanda, clique num QR para ampliá-lo **no aplicativo** (sem salto para o navegador), além de um link explícito "Abrir original" |

As preferências **Ativado** e **Permitir repouso da tela** são gravadas em `~/.dsh/plugin-data/dsh-stay-awake/state.json` e sobrevivem a uma reinicialização; todo o resto fica em `cordis.patch.yml` (a camada de patch é o padrão, o painel substitui). Pressione `Esc` ou clique fora para fechar.

### Alterar a configuração

Edite o `cordis.patch.yml` do perfil como mostrado acima; salvar recarrega o plugin a quente. Se não surtir efeito, reinicie o DSH.

### Desativar temporariamente

Defina `enabled: false`, ou desative o plugin na página de Plugins. Ambos liberam a asserção **imediatamente**, sem esperar o debounce de 30 segundos.

### Desinstalação

Remova o bundle da página de Plugins; a asserção é liberada junto e nenhum processo fica para trás.

## Verificação

O indicador fica na barra de status do compositor, depois das entradas `activity` e `usage` incluídas. Ele reporta um de: Mantendo, Sem manter, Liberando, Erro, Desconhecido (host inacessível) ou Desligado. **Clique nele para abrir o painel de configurações.**

```bash
# macOS: exatamente uma asserção enquanto trabalha, nenhuma saída quando ocioso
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

## Limitações

**O que nenhuma ferramenta em espaço de usuário consegue bloquear**: repouso ao fechar a tampa, repouso manual, repouso por bateria crítica e políticas MDM. No macOS, uma tampa fechada só continua rodando via modo clamshell (energia mais uma tela externa). Dentro do WSL o plugin só consegue inibir a distribuição, não o host Windows.

**Escopo da verificação**: o macOS é a plataforma de aceitação em hardware real do autor; veja o [registro de verificação](https://gitee.com/laravel-admin/dsh-stay-awake/blob/main/docs/VERIFICATION.md) (em chinês) para evidências por caso. Windows e Linux vêm com implementações e testes unitários, mas o efeito de energia deles precisa ser confirmado na máquina correspondente. Uma nota de lançamento nunca apresentará "implementado" como "verificado".

**Compatibilidade**: o `package.json` declara `engines.dsh: >=0.2.0`, que o mercado de plugins usa para o seu selo de compatibilidade; versões mais antigas do DSH são recusadas.

**Gravações locais e rede**: exatamente um arquivo de estado, `~/.dsh/plugin-data/dsh-stay-awake/state.json` (as preferências do painel). Ele não modifica planos de energia do sistema, não solicita privilégios, não lê conteúdo de sessão nem usa a rede para verificação de atualizações. A única ação de saída é a **sonda de alcance TCP** (padrão `api.deepseek.com:443`, apenas handshake, sem dados) enquanto "Repetir após reconectar" estiver ativado; desativar esse alternador a interrompe.

## Idioma da interface

O painel tem um seletor **Idioma da interface** como sua última linha da seção de interruptores:

- **Seguir o DSH** é o padrão: o plugin segue o locale do DSH e a opção mostra o atual (`Seguir o DSH · 日本語`).
- Escolher um idioma **substitui** o idioma apenas para este plugin — o resto do DSH mantém o seu próprio locale. A escolha se aplica imediatamente e é gravada em `~/.dsh/plugin-data/dsh-stay-awake/state.json`, então sobrevive a atualizações e reinicializações.
- Escolher "Seguir o DSH" novamente restaura o comportamento automático.
- Cada opção mostra `nativo（idioma atual da interface）`, por exemplo `English（英语）` numa interface em chinês e `简体中文（Simplified Chinese）` numa em inglês; os nomes ficam em `i18n/language-names.json` (tabela completa de 19×19, alinhada com `common.locales` do hyperf-admin e estendida com neerlandês, polonês e tailandês).
- A lista vem de `i18n/<locale>.json` e inclui **19 idiomas**: chinês simplificado e tradicional, inglês, japonês, coreano, alemão, espanhol, francês, italiano, português, russo, neerlandês, polonês, turco, tailandês, hindi, indonésio, vietnamita e árabe.
- `zh-CN / zh-Hans → Simplified`, `zh-TW / zh-HK → Traditional`, outros locales correspondem pelo prefixo de idioma, e os desconhecidos voltam ao inglês.
- A direção do texto segue o idioma **efetivo**: substituir para árabe vira o painel para RTL mesmo que o resto do DSH permaneça LTR.

## Internacionalização

- A interface inclui **19 idiomas**: chinês simplificado e tradicional, inglês, japonês, coreano, alemão, espanhol, francês, italiano, português, russo, neerlandês, polonês, turco, tailandês, hindi, indonésio, vietnamita e árabe.
- O plugin é dono do seu idioma (veja Idioma da interface acima): segue o locale do DSH por padrão e o painel pode fixar uma substituição. Ele não adiciona mais idiomas ao menu global do DSH nem registra dicionários compartilhados, então nada mais na interface muda.
- As traduções ficam em `i18n/<locale>.json`; `npm run i18n` gera os dicionários embutidos, e os testes exigem um conjunto de chaves idêntico, nenhum valor vazio, nenhum resíduo de CJK nos locales de escrita latina e que o bundle gerado corresponda às fontes.
- **O árabe é da direita para a esquerda** (`dir="rtl"`, alinhamento lógico, o painel cresce a partir da borda direita do gatilho); fragmentos latinos como `v0.6.1` mantêm a própria direção via `dir="auto"`.
- **As traduções são primeiros rascunhos produzidos por IA**, não revisados por falantes nativos; correções via PR no `i18n/<locale>.json` correspondente (e depois `npm run i18n`) são bem-vindas.

## Desenvolvimento

```bash
node --test test/*.test.js              # 134 testes de unidade, de ligação e de i18n; não precisa de runtime DSH
node --test test/integration/*.test.js  # testes de integração macOS (caffeinate real + registro do kernel)
```

Estrutura:

```
index.js          entrada do host: ligação de eventos, reconciliação, rota, ciclo de vida
client.js         metade do navegador: indicador, painel e vista de apoio (19 dicionários embutidos na build)
lib/config.js     validação e padrões de configuração
lib/activity.js   contabilidade de atividade (estrutura de dados pura)
lib/controller.js máquina de estados de asserção (relógio e energia injetáveis)
lib/platform.js   geração de comandos por plataforma (funções puras)
lib/power.js      ciclo de vida do processo de asserção
lib/resume.js     elegibilidade de repetição por falha de rede (espelha conversationContinuation)
lib/probe.js      sonda de alcance TCP
lib/auto-resume.js agendador de repetição após o retorno da rede
lib/server.js     rota de status na mesma origem
i18n/             fontes de tradução (um JSON por locale + uma tabela de nomes)
scripts/build-i18n.mjs  gera os dicionários embutidos e locale/<locale>.json
docs/DETAIL*.md   documentos da página de detalhe do plugin (indicator + panel + detail)
docs/images/detail.en.svg  prévia da página de detalhe do plugin
docs/REQUIREMENTS.md  requisitos e critérios de aceitação
docs/VERIFICATION.md  registro de verificação em máquina real e lacunas conhecidas
test/             testes de unidade e de ligação
test/integration/ testes de integração (macOS)
```

## Publicação (mantenedores)

```bash
npm login --registry https://registry.npmjs.org   # exige acesso ao escopo @laraveladmin
npm publish                                        # o package.json define publishConfig: public + registro npmjs
```

`npm pack --dry-run` mostra o conteúdo do tarball (cerca de 20 arquivos, testes excluídos).

## Participe da discussão

Dúvidas, sugestões ou apenas vontade de conversar sobre plugins DSH? Entre no grupo QQ LaravelAdmin: **391528810**.

<img src="https://cdn.jsdelivr.net/gh/laraveladmin-cn/dsh-stay-awake@main/docs/images/qq-group.png" width="320" alt="QR code do grupo QQ LaravelAdmin">

## Apoie o projeto

Se o Stay awake ajuda você, pode pagar um café ao autor. As doações são totalmente voluntárias e **nunca mudam a licença, os recursos ou a cadência de atualizações**, e não desbloqueiam nada.

<p align="center">
  <a href="https://www.laraveladmin.cn/dist/img/alipay.jpg"><img src="https://www.laraveladmin.cn/dist/img/alipay.jpg" width="200" alt="Código QR de doação via Alipay"></a>
  <a href="https://www.laraveladmin.cn/dist/img/wxpay-2026.jpg"><img src="https://www.laraveladmin.cn/dist/img/wxpay-2026.jpg" width="200" alt="Código QR de doação via WeChat Pay"></a>
</p>

> O painel tem a mesma entrada (ícone de coração no rodapé → Apoiar; a vista se chama "Apoiar o Stay awake"); as imagens só carregam quando essa vista é aberta. Adicionar um canal de pagamento é uma linha em `supportChannels` no `cordis.patch.yml` (`id` / `image`, com `label` e `url` opcionais), com o texto da aba lido de `support.channel.<id>` e caindo para `label` ou `id`.

## Licença

Distribuído sob a licença [MIT](https://gitee.com/laravel-admin/dsh-stay-awake/blob/main/LICENSE): use, modifique, redistribua e venda livremente, desde que o aviso de copyright e permissão seja mantido.
