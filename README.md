# Scriba

Lousa rápida para digitação instantânea. Funciona no navegador, instala como aplicativo no computador e continua funcionando **sem internet**. Tudo fica guardado no seu computador.

**Online:** https://magpe-stack.github.io/scriba · **Idiomas:** Português (Brasil) e English · [Changelog](CHANGELOG.md) · [Privacidade](PRIVACY.md)

## O que faz

- **Abre pronto para escrever.** Sem janelas iniciais.
- **Quadros ilimitados** (até 200), com nome, cor, fixação no topo, ordem por arrastar, tela dividida e lixeira de 30 dias.
- **Versões anteriores** de cada quadro (a cada poucos minutos e antes de ações como limpar).
- **Paleta de comandos** (`Ctrl+K`), busca em todos os quadros, localizar e substituir com expressão regular.
- **Texto:** transformações (maiúsculas, ordenar, remover repetidas, numerar…), listas de tarefas, snippets (`/data`, `/hora`…), colar como texto limpo.
- **Dados destacados no texto:** links, e-mails, CPF e CNPJ (validados), telefones, valores em R$ e datas. `Ctrl+clique` abre ações (ligar, WhatsApp, escrever e-mail, abrir link) e cada tipo pode virar uma lista no fim do quadro.
- **Privacidade:** senha por quadro (AES-256 no navegador), bloqueio automático por inatividade e limpeza automática depois de 1 hora, 24 horas ou 7 dias.
- **Backup:** o botão **Fazer backup** salva `Scriba_AAAA-MM-DD.json` na pasta que você escolher (Chrome e Edge). No mesmo dia o arquivo é substituído; no dia seguinte nasce um arquivo novo e os anteriores ficam guardados. O botão **Abrir backup** restaura a partir de um arquivo. Para trocar a pasta, use *Trocar a pasta do backup…* na paleta (`Ctrl+K`). Em navegadores sem acesso a pastas, o arquivo é baixado.
- **Arquivos de texto:** no menu do quadro, *Exportar como .txt* e *Abrir arquivo .txt…* (abre em um novo quadro). Também dá para arrastar arquivos de texto para dentro do app.
- **PWA:** instalável, atalhos do ícone, aviso de nova versão, abre arquivos de texto pelo sistema e barra de título integrada.
- **Várias janelas** sincronizadas entre si, sem perder edições.

## Atalhos

| Atalho | Ação |
| --- | --- |
| `Ctrl+K` | Paleta de comandos |
| `Alt+N` | Novo quadro |
| `Alt+1` … `Alt+9` | Ir para o quadro de mesmo número |
| `F2` | Renomear quadro |
| `Ctrl+B` | Mostrar ou ocultar a lista de quadros |
| `Ctrl+\` | Dividir a tela |
| `Ctrl+F` / `Ctrl+H` | Localizar / substituir |
| `Ctrl+Shift+C` | Copiar texto limpo |
| `Ctrl+Shift+V` | Colar como texto limpo |
| `Ctrl+Shift+Backspace` | Limpar o quadro (dá para desfazer) |
| `Ctrl+Enter` | Marcar ou desmarcar tarefa |
| `Ctrl+Clique` / `Alt+Enter` | Ações sobre o dado destacado |
| `Ctrl` `+` / `-` / `0` | Tamanho do texto |

No Mac, use `Cmd` no lugar de `Ctrl`.

## Rodar localmente

O Scriba usa módulos ES e Service Worker, então precisa de um servidor local (não abre direto do arquivo).

```bash
npm install
npm start        # http://localhost:8080
```

## Desenvolvimento

```bash
npm test             # Vitest (texto, extratores, estado, criptografia, idiomas)
npm run lint         # ESLint
npm run format       # Prettier
```

- Sem etapa de build: o que está na pasta é o que vai ao ar.
- `js/state.js` é o modelo de dados; `js/storage.js` cuida do IndexedDB; `js/privacy.js` e `js/crypto.js` cuidam das senhas.
- Mudou algum arquivo do app? Aumente `CACHE_NAME` em `sw.js` para os usuários receberem a atualização.
- **Idiomas:** os textos usam `tr('texto em português')`; as traduções ficam em `js/lang/en.js`. O teste de idiomas avisa se faltar alguma. Para adicionar outro idioma, crie um arquivo de tradução semelhante e inclua-o em `js/i18n.js`.

## Publicação e CI

- `.github/workflows/ci.yml`: lint, formatação, testes e Lighthouse.
- `.github/workflows/pages.yml`: publica no GitHub Pages a cada push em `main` (em *Settings → Pages*, escolha *GitHub Actions* como origem).

## English

Scriba is an offline-first, desktop-first scratchpad PWA: unlimited boards, command palette (`Ctrl+K`), find and replace with regex, highlighting of links, emails, CPF/CNPJ, phone numbers, amounts and dates, per-board encryption (AES-256, in the browser), automatic clearing, text-file export/open/drag-and-drop and one-click daily backups to a folder (`Scriba_YYYY-MM-DD.json`: overwritten within the same day, a new file the next day). Data never leaves your computer. The interface follows your browser language (Portuguese or English) and can be switched under *Appearance*.

## Licença

Veja [LICENSE](LICENSE).
