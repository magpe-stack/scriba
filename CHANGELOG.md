# Changelog

## 2.1.0

- Backup simplificado: dois botões, **Fazer backup** e **Abrir backup**. O arquivo se chama `Scriba_AAAA-MM-DD.json`, é substituído no mesmo dia e um novo é criado no dia seguinte. Removidos o backup automático por tempo e a janela de configuração.
- Menu do quadro: removido *Exportar como .md*; adicionado *Abrir arquivo .txt…*.

## 2.0.0

### Correções
- O Service Worker não instalava (listava um arquivo inexistente) e agora o app abre offline.
- Desfazer passou a ser por quadro; `Esc` não limpa mais o quadro (agora é `Ctrl+Shift+Backspace`).
- Backup importado é validado, confirmado e guarda uma cópia do estado anterior.

### Arquitetura
- Código em módulos ES; dados no IndexedDB com cópia de recuperação ao fechar a janela.
- Migração automática dos dados antigos do `localStorage`.
- Sincronização entre janelas pelo `BroadcastChannel`.

### Novidades
- Novo visual desktop: lista de quadros, barra de status, tema automático, claro e escuro.
- Quadros ilimitados, cores, fixar, arrastar, tela dividida, lixeira e versões anteriores.
- Paleta de comandos, busca global, localizar e substituir com regex, snippets, tarefas e transformações de texto.
- Extratores com destaque: links, e-mails, CPF/CNPJ, telefones, valores e datas, com ações e listas.
- Senha por quadro (AES-256), bloqueio por inatividade, limpeza automática, exportar `.txt`/`.md`, arrastar arquivos e backup automático em pasta.
- PWA completo: manifest com atalhos, ícone maskable, aviso de nova versão, selo offline, instalação e abertura de arquivos.
- Interface em português e inglês.
- Testes (Vitest), ESLint, Prettier, GitHub Actions e Lighthouse.
