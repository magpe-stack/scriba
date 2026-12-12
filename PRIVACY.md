# Privacidade

O Scriba não tem servidor, conta, anúncios nem rastreamento.

- **Onde ficam seus textos:** somente no navegador deste computador (IndexedDB, com uma cópia de recuperação no `localStorage`). Nada é enviado pela internet.
- **Internet:** o app só baixa seus próprios arquivos (HTML, CSS, JavaScript e ícones) para funcionar offline. Não usa fontes, scripts ou imagens de terceiros.
- **Senha por quadro:** o texto é cifrado no navegador com AES-GCM de 256 bits; a chave vem da senha por PBKDF2-SHA256 (250 mil iterações). A senha e a chave ficam só na memória e são esquecidas ao bloquear o quadro, após 10 minutos sem uso ou ao fechar a página. Quadros com senha vão cifrados para o disco, para os backups e para o backup automático. Não existe recuperação de senha.
- **Limites do bloqueio:** a senha protege o texto guardado, não o computador. Alguém com acesso ao seu navegador desbloqueado, ou um programa malicioso no computador, pode ver o que está aberto na tela. Os últimos 400 milissegundos digitados em um quadro com senha podem não ser gravados se a janela fechar de repente.
- **Limpeza automática:** apaga o texto do quadro depois do prazo escolhido, sem lixeira e sem versões anteriores.
- **Backups:** são arquivos `Scriba_AAAA-MM-DD.json` na pasta que você escolher (um por dia; os dias anteriores não são apagados). Quadros sem senha ficam legíveis nesses arquivos; guarde-os com cuidado.
- **Apagar tudo:** limpe os dados do site nas configurações do navegador.
