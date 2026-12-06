# claude.ulanzi

Plugin do **Ulanzi Studio** (D200 / D200H / D200X) para monitorar e controlar o **Claude Code** pelos botões físicos, **sem usar a API do Claude**: tudo vem de hooks, da statusline e de arquivos locais.

Feito para **Windows Terminal + WSL** (o Claude Code roda no WSL; o Ulanzi Studio, no Windows).

## Botões

| Ação | O que faz |
|---|---|
| **Sessão** | Mostra a sessão do Claude Code mais urgente (mascote pixel art animado: trabalhando, esperando você, pronto…). Toque cicla: automático → sessão 1 → 2 → … |
| **Opção** | Coloque N botões: eles mostram, na ordem do deck, as opções do pedido pendente. Aprova/nega permissões (inclusive as sugestões do próprio Claude, como "SIM + pasta /tmp") e responde `AskUserQuestion`. |
| **Métrica** | Limite 5h, limite 7d, contexto ou custo da sessão (escolha no painel do botão). |
| **Focar terminal** | Traz o Windows Terminal para a frente e seleciona a aba da sessão atual. |

## Como funciona

```
Claude Code (WSL) ── hooks + statusline ──► bridge (Node, WSL) ──► arquivos em %LOCALAPPDATA%\claude-ulanzi
                                                                         ▲   │ decisions/
                                                      plugin (Node, Studio) ─┘   ▼
                                                                  botões do deck ──► hook devolve a decisão
```

- O hook `PermissionRequest` grava o pedido e **espera** (até 2 min) o toque; o diálogo do terminal continua valendo em paralelo.
- A statusline grava limites, contexto e custo. Se você já tem uma statusline, ela é preservada e encadeada.
- Uma varredura (30 s) lê `~/.claude/sessions` para achar sessões abertas antes da instalação e os títulos das abas.

## Requisitos

- Windows com Ulanzi Studio e WSL2; Claude Code no WSL; Node.js no WSL (para instalar e rodar a bridge).
- `wsl.exe` acessível pelo Studio (a varredura usa).

## Instalação

```bash
# no WSL, dentro da pasta do repositório
./install-wsl.sh
```

O script copia o plugin para `%APPDATA%\Ulanzi\UlanziDeck\Plugins`, instala a bridge em `~/.claude-ulanzi/bridge`, grava a configuração do canal e adiciona **hooks e statusline** em `~/.claude/settings.json` (faz backup em `settings.json.bak-claude-ulanzi`; remova com `node scripts/setup-claude.js --uninstall`).

Depois: **feche e abra o Ulanzi Studio**, arraste as ações para o deck e reinicie as sessões do Claude Code (para pegar os hooks).

> Instale, espere terminar e só então reinicie o Studio. Reinstalar com o Studio abrindo pode derrubar o plugin.

Variáveis do instalador: `CU_WAIT_MS` (janela de resposta dos botões, padrão 120000; `0` só monitora, sem interceptar permissões).

## Desenvolvimento

```bash
cd com.ulanzi.claude.ulanziPlugin && npm install && npm test
node dev/sheet-metric.mjs saida.png   # folhas de contato dos botões (sheet*.mjs)
```

O plugin grava um log em `%LOCALAPPDATA%\claude-ulanzi\plugin.log`. Armadilhas e decisões de projeto: [`docs/plano-e-armadilhas.md`](docs/plano-e-armadilhas.md).

## Licença

MIT (código deste repositório). O SDK em `plugin-common-node/` e `libs/` é da Ulanzi (Apache-2.0).
