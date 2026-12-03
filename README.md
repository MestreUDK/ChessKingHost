# ♞ ChessKing Host

**v0.1.0-dev · Compatível com ChessKing Core v3.1.1 · Desenvolvido por Prof.º Vinícius de Moraes © 2026**

Servidor auxiliar opcional para o [ChessKing](https://mestreudk.github.io/ChessKing/). Nesta primeira versão de desenvolvimento, importa uma competição individual ou coletiva, guarda a sessão em SQLite e disponibiliza um painel de administração local. Não substitui o Core; não usa Discloud, Supabase nem serviços externos.

## Recursos disponíveis

- Importação de `ChessKingTransfer` v1 com validação SHA-256 do envio, usando exatamente os módulos do Core v3.1.1.
- Sessões persistentes, revisão por sessão, gravação transacional, rejeição de envios duplicados ativos, histórico das operações e recuperação após reinício.
- Painel do organizador: geração automática de rodadas, resultados da última rodada, decisões de avanço, conferência/reabertura individual e classificação resumida. Correções exigem confirmação; conferências existentes continuam protegidas.
- Encerramento e exportação do retorno JSON compatível com o Core. O retorno preserva a identidade original; o Core verifica o recibo e a revisão original. Não se altera o cadastro permanente.
- Teste de rede opcional: página de somente leitura com chave aleatória revogável, nomes dos competidores, resultados e classificação; consulta a cada 3 segundos. Não é o Display final, não usa WebSocket nem permite edição pelos árbitros.

## Executar no Windows

1. Instale [Node.js](https://nodejs.org/) 22.13+ (recomendado: versão LTS suportada). O Host utiliza `node:sqlite`; o Node 22 pode mostrar aviso experimental, que não impede a execução. Testado com Node 22.16.0.
2. Extraia todo o repositório para uma pasta local gravável. Abra `Iniciar-Host.bat` (somente neste computador) ou `Iniciar-Host-Rede.bat` (visualização de teste na rede privada).
3. Abra o endereço mostrado, normalmente `http://127.0.0.1:8080`. O painel de administração não escuta nas interfaces de rede.
4. Para parar, pressione Ctrl+C na janela do terminal. O banco fica em `data/chessking-host.db` e é recuperado no próximo início. Não envie `data/` ao GitHub.

Alternativa pelo terminal, na pasta do projeto:

```sh
node server.js
node server.js --lan
node server.js --lan --port 8080 --lan-port 8081 --data ./data
npm test
```

Não há dependências npm externas: não é necessário executar `npm install`. Em Linux/macOS, use os comandos no terminal. Não há executável autônomo nesta versão.

## Fluxo com o ChessKing Core

1. No Core v3.1.1, faça um backup completo e abra **Modo Avançado → Conectividade**. Selecione uma competição e use **Preparar envio**. Preserve o registro local de transferência no navegador original.
2. No Host, selecione o JSON de envio e clique em **Importar e iniciar sessão**. Um JSON de backup comum não é aceito.
3. Gere rodadas e registre resultados no Host. Não altere o torneio original no Core durante a sessão. Outros torneios do Core podem ser editados normalmente. O Host só edita a última rodada e não inclui todos os controles do Core.
4. Encerre a sessão, mesmo que o torneio ainda esteja em andamento, e baixe o retorno. A sessão encerrada permanece no banco, sem reabertura nesta versão. Se precisar continuar no Host, incorpore o retorno ao Core e prepare um novo envio.
5. No mesmo navegador em que preparou o envio, use **Importar retorno do Host**. Confira a prévia e confirme. O Core rejeita retorno incompatível ou alterações locais conflitantes. Não importe o payload interno do arquivo como backup completo.
6. Exporte um backup completo atualizado do Core. Preserve os arquivos de envio e retorno até conferir a incorporação.

## Teste opcional em outro dispositivo

Inicie com `--lan`, em uma rede privada confiável. No painel local, abra uma sessão e autorize a visualização. Copie a chave exibida uma vez; gerar outra revoga a anterior. No celular, abra um dos IPs mostrados (porta 8081), informe a chave e conecte. O painel atualiza a cada três segundos. O computador e o celular precisam estar na mesma rede, sem isolamento entre clientes. Se o Windows pedir permissão de firewall, permita apenas em redes privadas; não exponha portas ao roteador/internet. Se o endereço IP mudar, use o novo endereço mostrado no terminal.

A chave de leitura não é convite de árbitro e não dá acesso à administração. Ela permanece válida até ser revogada, substituída ou até a sessão ser encerrada, inclusive após reiniciar o Host. HTTP não é criptografado: terceiros na rede podem interceptar a chave e os dados; não utilize rede pública nem dados reais sensíveis neste protótipo. O administrador é o usuário do computador local, não há conta. Processos locais podem acessar o painel; mantenha o computador protegido. Nenhum dado de cadastro permanente, idade ou escola é enviado explicitamente à visualização; nomes e títulos podem conter informações pessoais. Não há serviço PWA no Host.

## Armazenamento

Cada sessão mantém o pedido original e a carga atualizada. O SQLite usa transações e WAL. A confirmação é enviada após a gravação. Não copie apenas o arquivo `.db` enquanto o Host estiver rodando: encerre antes de copiar a pasta `data/` inteira. O histórico no painel mostra até 100 operações recentes; o banco conserva as operações registradas. O histórico individual também é preservado no JSON de retorno; o histórico separado do Host não é exportado como parte do backup do Core. O banco não é criptografado em repouso. Não armazene credenciais no repositório. Não há exclusão automática ou limpeza de sessões nesta versão.

## Estrutura

- `server.js`, `server/`: inicialização, HTTP, validação e persistência.
- `frontend/`: painel local e visualização experimental.
- `vendor/chessking/`: módulos sem alterações, fixados na v3.1.1, com licença MIT original. Não são um segundo Core completo.
- `tests/`: regressão da integração; `docs/API.md`: contrato inicial; `docs/ROADMAP.md`: próximas etapas.

## Changelog e direção

| Versão Host | Situação | Objetivo |
|---|---|---|
| 0.1.0-dev | Implementada | Servidor, SQLite, transferência, painel local e visualização experimental. |
| 0.2.x-dev | Planejada | Sessões colaborativas, convites individuais, apelidos, escopos e permissões verificadas no servidor. |
| 0.3.x-dev | Planejada | Display em rede, atualização por eventos e rotação. |
| 0.4.x-dev | Planejada | Reconexão, idempotência, revisão por partida, fila de operações, auditoria e recuperação. |
| 1.0.0 | Planejada | Distribuição portátil para Windows e consolidação após testes reais. |

Não há integração Live/Supabase nesta etapa. A numeração independente do Host não altera a versão do Core. Não use esta versão experimental como única fonte de dados em campeonatos reais; mantenha backups. O motor não possui homologação FIDE.
