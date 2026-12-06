# claude.ulanzi — plano

Plugin para monitorar e controlar o Claude Code pelo Ulanzi D200/D200H/D200X, **sem usar a API do Claude**. Tudo vem de hooks, statusline e arquivos locais.

Decisões do usuário: (1) o botão de status mostra a **sessão mais urgente**; (2) terminal = **Windows Terminal + WSL**; (3) **Aprovar/Negar** entra desde já.

## 1. Fontes de dados (verificadas no binário 2.1.337)

| Necessidade | Fonte | Detalhe |
|---|---|---|
| Precisa de ação | Hook `PermissionRequest`; `Notification` com `notification_type` = `permission_prompt` / `idle_prompt` / `elicitation_dialog` | Notificação serve para ocioso e perguntas; permissão tem hook próprio |
| Ciclo da sessão | `SessionStart`, `UserPromptSubmit`, `Stop`, `SessionEnd` | Define trabalhando / terminou / encerrada |
| Progresso fino | Statusline (dispara a cada atualização) e, opcional, `PreToolUse` para o nome da ferramenta | Evitar hook pesado em toda tool call |
| Limite 5h / 7d | Statusline: `rate_limits.five_hour` e `rate_limits.seven_day` com `used_percentage` e `resets_at` (epoch s) | Só para assinantes, e só após a primeira resposta da API |
| Contexto | Statusline: `context_window.used_percentage` | |
| Custo e modelo da sessão | Statusline: `cost`, `model` | |
| Uso do dia em tokens | Parse de `~/.claude/projects/**/*.jsonl` | Fallback e botão "Hoje" (estilo ccusage) |

### Achados do probe (fase 0, payloads reais da 2.1.337)

- **Identidade da sessão = `session_id`** (+ `cwd`/`workspace.project_dir` para o nome, `transcript_path`, `session_name` na statusline). **`WT_SESSION` não é confiável**: sessões abertas fora do Windows Terminal (ex.: `claude /resume` em outro shell) não o têm. Fica só como dado opcional para o botão de foco.
- `pid` do claude = subir a árvore a partir do `ppid` do hook (o hook roda no WSL; o plugin no Windows **não** consegue checar pid → o GC de sessões mortas é feito pela bridge a cada evento + TTL no plugin).
- **`AskUserQuestion` dispara `PermissionRequest`** → vira estado `question`, **nunca** aprovável pelo botão (allow pularia a pergunta).
- `PermissionRequest` **não traz `tool_use_id`**; chega junto do `PreToolUse` (+0,1 s). `Notification permission_prompt` só ~6 s depois. `PostToolUse` da mesma tool = pedido resolvido (inclusive pelo terminal).
- `Stop` no fim do turno; `Notification idle_prompt` ~60 s depois. `permission_mode` das sessões observadas era `auto` (poucos pedidos de permissão).
- Statusline confirmou: `rate_limits.five_hour/seven_day` (`used_percentage`, `resets_at`), `context_window.used_percentage` (janela 1.000.000), `cost.total_cost_usd`, `model`, `session_name`.
- **Pendente**: teste de bloqueio do `PermissionRequest` (hook segura o diálogo do terminal ou roda em paralelo?) — fase 3.

## 2. Arquitetura

```
 WSL (Claude Code)                          Windows (UlanziStudio)
 ┌──────────────┐  hooks / statusline       ┌──────────────────────────┐
 │ cu-hook.js   │──escreve JSON──┐          │ plugin/app.js (Node)     │
 │ cu-status.js │                ▼          │  watcher (fs.watch+poll) │
 └──────────────┘   %LOCALAPPDATA%\claude-ulanzi\   state.js (reducer) │
        ▲            ├ sessions/<id>.json   │  render → setBaseDataIcon│
        │            ├ usage.json           │  teclas → decisions/     │
        └──espera────┤ requests/<rid>.json  └──────────────────────────┘
                     └ decisions/<rid>.json
```

- **Canal por arquivo** (no WSL: `/mnt/c/Users/<u>/AppData/Local/claude-ulanzi/`). Não depende de rede/localhost do WSL. Escrita atômica (`tmp` + `rename`).
- **`cu-hook.js`** (um script, evento no argv/stdin): atualiza `sessions/<session_id>.json` com `{status, since, cwd, tool, pid, wt_session}`. Sempre sai rápido e **nunca falha o Claude** (try/catch → exit 0).
- **`cu-status.js`** (statusline): grava `usage.json` (+ campos da sessão), imprime uma linha curta no terminal e **encadeia** a statusline anterior do usuário, se existir.
- **`state.js`**: reducer puro `(sessões, usage, requests) → ViewModel`. Urgência: `permissão pendente > pergunta/ocioso (idle_prompt, elicitation) > trabalhando > concluído recente > ocioso > sem sessão`. Sessão morta: `SessionEnd`, pid inexistente ou mtime velho.
- **Plugin Node** (`app.js`): sem canvas, então render em JS puro (reaproveitar `battery/plugin` PNG e `gif.js`) ou SVG base64 (como FURIA). Um timer global para pulso.

## 3. Aprovar / Negar (bidirecional)

1. `PermissionRequest` → `cu-hook.js` grava `requests/<rid>.json` (`tool_name`, resumo do input, session) e **faz poll** em `decisions/<rid>.json`.
2. O plugin vê o request: o botão **Aprovar** acende (nome da tool + resumo) e **Negar** fica vermelho. O status da sessão vira "precisa de você" e pulsa.
3. Tecla → plugin grava `decisions/<rid>.json` (`allow` / `deny`).
4. O hook imprime `{"hookSpecificOutput":{"hookEventName":"PermissionRequest","decision":{"behavior":"allow"}}}` (ou `deny` com `message`) e sai.
5. **Falha segura**: timeout (≈ 60 s, configurável) ou plugin ausente → hook sai **sem decisão** e o diálogo normal do terminal segue valendo. Se você responder no terminal, o request é limpo (Stop/PostToolUse/timeout).

Cuidados de segurança:
- Allow vale **só para aquela chamada** (sem `updatedPermissions`, sem "sempre permitir").
- O botão mostra a tool e o comando/arquivo resumido; o texto completo fica no PI/log.
- Se houver vários pedidos simultâneos, o botão trata o mais antigo e exibe o contador.
- **A verificar no probe**: se o hook bloqueia o diálogo do terminal ou roda em paralelo. Isso muda o UX do timeout.

## 4. Ações (pacote de botões)

| Sufixo | O que mostra | Toque |
|---|---|---|
| `status` | Sessão mais urgente: cor + ícone + tempo no estado + nome do projeto; pulso quando precisa de você | Foco no terminal |
| `approve` / `deny` | Request pendente (tool + resumo) ou apagado | Decide |
| `usage5h` | % + barra + tempo até reset | Alterna % ↔ tempo |
| `usage7d` | % + barra + dia do reset | — |
| `context` | % da janela da sessão ativa; alerta perto do auto-compact | — |
| `today` | Tokens e US$ do dia (JSONL) | Alterna tokens ↔ custo |
| `sessions` | Nº de sessões abertas / quantas precisam de você | Cicla a sessão exibida (opcional) |
| `focus` | Traz o Windows Terminal para a frente | PowerShell `SetForegroundWindow` |

`focus`: Windows Terminal não expõe aba por sessão de forma confiável. Fase 4 = best effort (janela inteira). Guardar `WT_SESSION` no payload para tentar mais tarde.

PI global: limiares de cor, timeout do approve, pasta do canal, demo mode. Modo **demo/mock** sempre disponível (CLAUDE.md).

## 5. Estrutura

```
claude.ulanzi/
  com.ulanzi.claude.ulanziPlugin/      # manifest UUID com.ulanzi.ulanzistudio.claude
    manifest.json  plugin/{app.js,state.js,watcher.js,render/,usage.js}
    property-inspector/  libs/  plugin-common-node/  resources/
  bridge/            # roda no WSL: cu-hook.js, cu-status.js
  scripts/           # probe-hooks.js, setup-claude.js, selftest
  install-wsl.sh     # copia plugin + bridge, chama setup-claude.js
```

`setup-claude.js` faz **merge** em `~/.claude/settings.json` (backup `.bak` antes, idempotente, `--uninstall`). Só adiciona `hooks` e `statusLine`; não toca em `env`, `permissions` etc. Sessões já abertas precisam ser reiniciadas para pegar os hooks.

## 6. Fases

0. ✅ **Probe** (feito; ver achados): `probe-hooks.js` loga o payload real de cada hook e da statusline. Fixa os campos de verdade e responde se o `PermissionRequest` bloqueia o diálogo.
1. 🔨 **Bridge + status** (implementado: `bridge/cu-hook.js`, `plugin/{protocol,render,channel,app}.js`, 13 testes; falta instalar e validar no Studio): hooks, canal de arquivos, `state.js` com testes, botão `status` (SVG/PNG + pulso), demo.
2. **Usage**: statusline → `usage.json`; botões `usage5h`, `usage7d`, `context`, `today`; PI.
3. **Aprovar/Negar** completo com timeout e falha segura; teste de protocolo com diretório fake.
4. **Foco, sessões, polimento**: `focus`, `sessions`, GIF para pulso, limpeza de sessões mortas.

## 7. Testes

- `state.test.js` (reducer puro, tabela de prioridades), `render.test.js` (snapshots), `bridge.test.js` (hook com dir temporário, incluindo o timeout do approve), `selftest.js`.
- `dev/preview.html` ou script que gera PNGs de todos os estados.

## 8. Riscos / em aberto

- `rate_limits` só aparece para assinantes e depois da primeira resposta → botões mostram "—" antes disso.
- GIF vs PNG/SVG no Node: preferir GIF (decisão do usuário), mas depende de rasterizar sem canvas; validar na fase 1 com o `gif.js` do battery.
- Dimensões do botão grande continuam desconhecidas (as ações de uso devem funcionar no botão pequeno 196×196).
- Windows-native Claude Code (sem WSL) fica fora do escopo inicial.

## 9. Estado atual (implementado e confirmado no deck)

- **Botão `status`** (sessão): automático = mais urgente; toque cicla auto → 1ª → 2ª → … Seleção global por `session_id`. Mascote do Claude Code em pixel art (11×9 unidades ×3 px) animado por estado, GIF por estado (reenvia só quando o conteúdo visível muda). Alternativa no PI: `gifuri` ou `png` por quadro.
- **Botões `option`**: n botões "Opção" recebem as opções do pedido pendente **na ordem do deck** (linha, depois coluna; a chave é `coluna_linha`). Permissão: SIM + `permission_suggestions` do Claude + NAO (NAO sempre no último botão). Pergunta (`AskUserQuestion`): uma opção por botão, várias perguntas em etapas; resposta volta por `updatedInput.answers`. Escolha única mesmo em `multiSelect`.
- **Varredura**: `~/.claude/sessions/<pid>.json` (registro do próprio Claude: pid, sessionId, cwd, procStart, status `busy|idle|shell|waiting`). `procStart` = campo 22 de `/proc/<pid>/stat` (evita pid reaproveitado). O plugin dispara `wsl.exe -e node cu-scan.js` só se a distro já estiver ligada.
- **Janela de resposta**: 120 s (`CU_WAIT_MS`; `0` desliga e só monitora). O hook **roda em paralelo** ao diálogo do terminal (confirmado: dá para responder no terminal enquanto o hook espera) — por isso a janela pode ser longa. Latência medida: pedido → botão ≈ 134 ms; toque → Claude seguir ≈ 147 ms.

### Armadilhas encontradas

- **Porta do Studio muda a cada início** (`argv`: `127.0.0.1 <porta> pt-PT <versão>`). Para subir o plugin à mão, leia a porta da linha de comando de outro plugin (`Get-CimInstance Win32_Process`). Porta velha = `exit code=1` (ECONNREFUSED).
- O Studio não relança um plugin que morre; o log do Studio só diz `[finished] exitCode=…`. Por isso o plugin grava `AppData\Local\claude-ulanzi\plugin.log` (início, add/run, toques, `exit`, sinais).
- `writeDecision` precisa gravar o objeto da decisão **inteiro** (`{behavior, suggestion?, answers?}`); embrulhar em `{behavior: obj}` faz o hook ignorar e esperar até expirar (regressão coberta em `bridge/bridge.test.js`).
- Sessão em modo `auto` não gera `PermissionRequest` para comandos comuns; para testar aprovação, saia do auto.
- Teste que dispara `PermissionRequest` precisa de `CU_WAIT_MS` pequeno/0, senão espera a janela inteira.
- Fonte 3×5: o `N` precisa ser distinto do `D`; texto sem acento; caractere desconhecido vira espaço.
- Ícone de subpasta: `Icons/Others/claude-code.gif` (`dev/make-folder-icon.mjs`).

## 10. Fase 2 — botão `metric` (uso / contexto / custo)

- **Fonte**: statusline do Claude Code → `bridge/cu-status.js` grava `usage.json` (conta: `rate_limits.five_hour/seven_day` com `used_percentage` e `resets_at`) e `metrics/<session_id>.json` (`ctx`, `cost`, `model`). Só grava se mudou (ou a cada 30 s). Nunca falha o Claude.
- **Encadeamento**: o instalador guarda a statusline anterior do usuário em `~/.claude-ulanzi/bridge/prev-statusline.txt`; `cu-status.js` a executa (com o mesmo stdin) e mostra a saída dela. Sem anterior, imprime `Modelo · ctx N% · 5h N% · 7d N%`. `setup-claude.js --uninstall` restaura a original. A statusline do probe é substituída (e o probe sai com `setup-probe.js --remove`).
- **Ação `metric`** (um tipo de botão, métrica escolhida no PI `metric.html`): `five`, `seven` (conta), `context`, `cost` (sessão = a do botão de status: selecionada ou a mais urgente). Cores por limiar: azul <70 %, âmbar <90 %, vermelho ≥90 %; cinza sem dado; "DADO ANTIGO" se a statusline não atualiza há >15 min; "RENOVOU" quando `resets_at` já passou.
- `rate_limits` só existe para assinante e depois da 1ª resposta da API: antes disso o botão mostra `--`.
- GC: `scan.js` remove `metrics/` de sessão morta (>10 min sem atualizar).
- Armadilha: `mkdir -p` dentro de `/proc` pendura neste WSL (cuidado ao testar "diretório impossível": use um caminho dentro de um arquivo comum).
- Dev: `node dev/sheet-metric.mjs saida.png` gera a folha de contato dos botões.

## 11. Botão `focus`

- Toque → `plugin/focus.js` roda `powershell.exe` (no Windows, a partir do Node do plugin): acha o processo `WindowsTerminal` com janela, restaura se minimizada e usa `WScript.Shell.AppActivate` (fura o bloqueio de foco melhor que `SetForegroundWindow`). Exit 0 ok, 2 sem Windows Terminal aberto (botão mostra `SEM WT`), 3 recusado (`FALHOU`).
- **Aba**: o Windows Terminal titula cada aba com `<símbolo> <session_name>` e expõe as abas por UI Automation (`TabItem`, `SelectionItemPattern.Select()`). O botão pega a sessão atual (selecionada no botão de status, ou a mais urgente), procura uma aba cujo nome **contém** o `session_name` (a statusline grava em `metrics/<id>.json`, campo `name`) e, se não achar, o nome do projeto; sem match, só foca a janela (exit 5, log `ok (janela)`). Dicas vão para o PowerShell em `CU_TAB` separadas por `|`.
- Sessão sem nome (`/rename`) ou duas abas com o mesmo nome: pode focar a errada ou só a janela. Dentro de painéis divididos (split) a aba é focada, mas não o painel.
- Armadilha: `'\|'` dentro de template JS perde a barra; use `.Split('|')` no PowerShell.

### Armadilha: reinstalar com o Studio abrindo mata o plugin
O Studio inicia o plugin ao subir e **não o relança**. Se o instalador apaga/reescreve a pasta nesse momento, o processo morre sem log (o Studio só registra `exitCode=0`) e a ação nova (manifest lido durante a troca) nem é registrada: os botões ficam com ícone de relógio. `install-wsl.sh` agora só sobrescreve (sem `rm -rf`), mas ainda assim: **instale, espere terminar e só então reinicie o Studio**.
- **Título da aba**: o WT usa o título da sessão do Claude, que está no transcript (`aiTitle` automático ou `customTitle` do `/rename`), não o `session_name` da statusline (que só existe para quem a statusline já atualizou). A varredura (30 s, WSL) lê o final do transcript (`readTitle`, `transcriptPath` = `~/.claude/projects/<cwd não-alfanumérico→"-">/<id>.jsonl`) e grava `titles.json` no canal. Dicas do foco, em ordem: título → `session_name` → nome do projeto.
