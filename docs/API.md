# Contrato — Host v0.4.3-dev

O servidor local administra uma competição por sessão. Não implementa ainda o contrato remoto completo do Core. A API `/api/v1` usa JSON; todos os comandos do organizador exigem `Origin` exata e `X-ChessKing-CSRF` da configuração local. O painel escuta somente em `127.0.0.1`. A porta opcional LAN oferece leitura e operações autorizadas por árbitros, sem acesso remoto ao painel administrativo. Não há CORS.

| Método | Caminho (prefixo `/api/v1`) | Operação |
|---|---|---|
| GET | `/health` | Identidade e versões, sem dados do torneio |
| GET | `/config` | CSRF efêmero e endereços LAN (admin) |
| GET | `/sessions` | Listagem (admin) |
| POST | `/sessions` | Wrapper JSON de envio (até 32 MiB) |
| GET | `/sessions/:id` | Projeção, ocorrências individuais e 100 registros recentes (admin) |
| GET | `/sessions/:id/audit` | Histórico paginado (admin), filtros `action`, `q`, `before` opcionais |
| POST | `/sessions/:id/command` | `{revision,command}` |
| POST | `/sessions/:id/viewer` | `{revision,enabled}`; devolve chave, código e links/QR uma vez |
| POST | `/sessions/:id/close` | `{revision}`; fecha sessão e revoga todos os acessos |
| GET | `/sessions/:id/backup` | Backup JSON v10 da competição (admin, ativa ou encerrada) |
| GET | `/sessions/:id/standings` | Classificação CSV (admin) |
| GET | `/sessions/:id/rounds` | Todas as rodadas CSV (admin) |
| GET | `/sessions/:id/return` | JSON de retorno após fechamento |
| POST | `/sessions/:id/invite` | Admin: `{revision,firstTable,lastTable,permissions}`; null/null = todas as mesas. Retorna `token`, `code`, `codeExpires`, `expires` e `links` (endereço, URL e matriz QR binária para cada interface IPv4). |
| POST | `/sessions/:id/member` | Admin: `{revision,memberId,firstTable,lastTable,permissions}`; edita escopo e permissões sem trocar a credencial. |
| POST | `/sessions/:id/revoke` | Admin: `{revision,memberId}` |
| POST | `/join` | LAN: `{token,name}`; troca token longo ou código curto por credencial individual |
| GET | `/arbiter` | LAN: projeção das mesas autorizadas, classificação e `member.permissions`, Bearer individual |
| POST | `/arbiter/command` | LAN: `{revision,command}`; Bearer individual e Origin exata; comandos autorizados pela credencial |
| GET | `/view` | LAN: `Authorization: Bearer <chave ou credencial de leitura>`; projeção autorizada |
| POST | `/view/join` | LAN: `{code}`; retorna `{token,expires}` para leitura, sem nome |

Comandos iniciais: `generate`, `result` (`round`, `game`, `board` para equipes, `result`, `confirm`), `advance` (`round`, `game`, `advance`, `confirm`), `review` (`round`), `reopen` (`round`, `reason`). Índices `game` e `board` começam em zero; não são IDs estáveis para colaboração futura. Somente última rodada, sem exclusão de rodada/partida ou edição de participantes. O servidor valida o payload com o módulo de transferência e os motores da v3.1.1; a sessão tem revisão global e os comandos de partida podem usar `gameRevision`, conforme abaixo. Operações globais e clientes antigos continuam sujeitos à revisão global estrita; conflitos retornam HTTP 409. Não há fila ou reenvio automático de comandos. Importação do mesmo envio é idempotente, mas IDs idempotentes de operação serão acrescentados em etapa posterior. A v0.3.1 usa SSE autenticado para notificar alterações; a API de consulta continua autoritativa.

O retorno é gerado pelo `createReturn()` do Core, não é um backup comum e não é assinado. A chave de leitura tem 192 bits aleatórios e fica armazenada como SHA-256 no SQLite; não é logada. Transporte HTTP local não oferece criptografia. A administração local presume o computador sob controle do organizador e usa restrição de Host/Origin/CSRF para evitar requisições de outros sites. Este mecanismo não protege contra processos locais maliciosos nem substitui o futuro controle de acesso.

Convites de árbitro têm 256 bits de entropia, validade de 2 h e uso único. Credenciais individuais têm 256 bits e validade de 24 h; somente hashes são armazenados. O servidor determina a sessão e as permissões pela credencial, valida a mesa física projetada (incluindo tabuleiros coletivos) e exige revisão compatível com a operação. Nome/apelido não autentica. Revogação e fechamento invalidam os tokens. Limites em memória por IP: 10 ingressos/min, 120 comandos/min, bloqueio após 20 falhas de autorização/min; reinício zera os contadores. A autoria é gravada no histórico Host e, para individuais, no histórico do Core. Não há presença online nem confirmação offline.


### Permissões (v0.2.1)

`permissions` é uma lista de valores distintos entre `result`, `correct`, `advance`, `review`, `reopen`, `generate`. Na criação, omitir a lista mantém `['result']`; `[]` concede consulta. Na edição, a lista e ambos os limites são obrigatórios. `review`, `reopen`, `generate` exigem `firstTable:null,lastTable:null`; `review`, `reopen`, `advance` só são aceitos para torneios individuais. As permissões são independentes: `correct` não autoriza lançamento inicial; `reopen` não autoriza correção. Correções exigem `confirm:true`; conferência protegida exige reabertura anterior com motivo. Decisão de avanço já registrada exige também `correct`. Todas as operações continuam limitadas à última rodada, com as verificações dos motores. O servidor nunca aceita permissões enviadas pelo árbitro para autorizar a própria operação.

A alteração de permissões incrementa a revisão e grava os valores anterior e novo no histórico. É exclusiva do organizador, para convites pendentes ou credenciais ainda válidas; não renova nem reativa acessos. A migração acrescenta a coluna `permissions` com valor padrão `['result']` aos registros anteriores. Tokens e prazos não são modificados. Operações delegadas são auditadas com ID e nome do árbitro; a conferência individual também preserva essa autoria no retorno ao Core.

Exportações não alteram o estado ou a revisão da sessão. CSV usa UTF-8 BOM, ponto e vírgula, decimal com vírgula e neutralização de fórmulas em campos textuais. O JSON contém a competição e cadastros vinculados, não tokens, histórico operacional completo do Host ou outras sessões. O retorno mantém o protocolo de transferência existente e exige sessão encerrada.

### Compartilhamento de convites (v0.2.3)

O código curto `CK-XXXX-XXXX` usa 8 caracteres aleatórios do alfabeto Crockford de 32 símbolos (40 bits); aceita letras minúsculas e a omissão do hífen entre os grupos, mantendo `CK-`. Expira após 15 minutos, sem reduzir a validade de 2 horas do token longo. O servidor armazena somente seu SHA-256 com separação de domínio e índice único; os convites antigos continuam funcionando com o token longo. O ingresso por qualquer formato consome os dois na mesma transação. Revogação e fechamento invalidam ambos. O código não é credencial de operação: a credencial individual de 256 bits continua obrigatória. Os limites são 10 ingressos/min por IP e 30 tentativas/min globais para códigos com prefixo `CK-` (incluindo tentativas bem-sucedidas); contadores em memória reiniciam com o servidor. Use rede privada confiável; o código curto é menos resistente a adivinhação e a extração do banco do que o token longo.

O QR Code contém a URL com token longo no fragmento (`/arbiter#...`), não o código curto. A matriz é calculada no servidor por biblioteca vendorizada, sem chamadas externas. O navegador desenha a matriz com margem de quatro módulos e permite baixar PNG. A API de listagem não expõe segredos nem QR; apenas a resposta administrativa de criação os fornece. O painel preserva essa resposta em memória da aba para convites pendentes, sem localStorage/sessionStorage. Ocultação é proteção visual, não criptografia. O endereço de ingresso não é secreto.


### Ocorrências e auditoria (v0.2.4)

Novos comandos `incident` (`category`: result, conduct, absence, pairing, appeal ou other; `round`: inteiro de rodada existente ou null para geral; `description`: texto de 1–1.000 caracteres) e `resolveIncident` (`id`, `reopen`: booleano, `resolution`: texto obrigatório de até 1.000 caracteres). Ambos exclusivos de torneios individuais. Não alteram partidas nem invalidam conferência válida. O servidor cria o identificador da ocorrência e utiliza o módulo de arbitragem fixado na v3.1.1; o retorno preserva as ocorrências. As permissões `incident` e `resolveIncident` exigem escopo todas as mesas, são independentes e permitem consulta das ocorrências; sem elas, o campo `incidents` não é enviado aos árbitros. Espectadores nunca recebem ocorrências nem auditoria. O administrador pode consultar ocorrências da sessão encerrada, mas não alterá-las.

`GET /sessions/:id/audit?action=arbiter-incident&q=Ana&before=123` é exclusivo da administração local. `before` é cursor inteiro positivo, exclusivo; omitir para a página mais recente. `action` é identificador exato, `q` busca por substring nos campos de autoria, ação e detalhe (SQLite lower, sem normalização completa de acentos). Resposta `{rows,nextBefore,actions}` com até 100 registros ordenados do mais recente, cursor nulo quando não há mais e ações disponíveis. A auditoria grava detalhes dos novos comandos de administrador e árbitro; registros antigos não são reescritos. Nenhum token é incluído deliberadamente; não coloque credenciais ou dados sensíveis na descrição de ocorrências.

## Display e credenciais compartilhadas (0.3.0-dev)

- `POST /sessions/:id/viewer` administrativo retorna `{token,code,codeExpires,generation,session,links}`. `links[]` contém `base`, `url` (`/#<token>`), `display` (`/display#<token>`), `matrix` e `displayMatrix` (matrizes QR de strings binárias). Ao desabilitar, credenciais e geração são nulas e links vazio. `viewerGeneration` é identificador não secreto para invalidar a cópia do painel; `viewerCodeExpires` é a validade do código. Não aparecem na projeção LAN.
- `POST /view/join`: origem HTTP igual ao Host, corpo JSON, código `CK-V-XXXX-XXXX` (alfabeto de 32 caracteres, caixa ignorada, hífen interno opcional). Código reutilizável por duas horas; cada ingresso emite token aleatório de 256 bits válido por 24h. Limites 20/min por IP, 120/min globais, 512 tokens não expirados por sessão. Credenciais persistidas somente como hashes. Rotas de árbitro não aceitam token de leitura.
- `GET /view`: aceita chave compartilhada legada de 32 caracteres ou token de leitura de 43 caracteres. Projeção da última rodada e classificação sem opções de avanço, registros internos, colaboradores ou cadastro. A revogação/rotação/encerramento remove os acessos derivados em transação. A sessão ativa continua sendo exigida.
- `GET /display` (LAN) entrega a interface de visualização com telão selecionado. Rotação e paginação locais. A v0.3.1 acrescenta notificações SSE e mantém consultas de recuperação.

## Eventos (v0.3.1-dev)

`GET /api/v1/events` mantém um fluxo `text/event-stream` na mesma porta HTTP. No administrador local, exige `X-ChessKing-CSRF` retornado por `/config`. Na LAN, exige `Authorization: Bearer <credencial>` e `X-ChessKing-Role: viewer` ou `arbiter`. Não aceita parâmetros de URL. As validações de Host e Origin existentes permanecem.

Eventos: `ready` (obter estado atual), `change` (alteração confirmada em transação), `ping` (a cada 15 s, revalida acesso), `revoked` (acesso inválido, expirado ou revogado; encerra fluxo). Todos têm `data: {}`. O administrador recebe avisos globais, demais clientes somente da sessão autorizada. Um ingresso de árbitro também emite aviso, mesmo sem incremento de revisão. Não há histórico de eventos, nem ID de replay; consultar estado ao reconectar. O SSE não altera o esquema do SQLite; a v0.4.0 acrescenta revisões de partidas.

O servidor limita 512 conexões por instância HTTP e 24 por IP; excedentes recebem 429 e usam consultas. Fluxos lentos são encerrados em caso de backpressure. O cliente usa fetch streaming para manter tokens nos cabeçalhos; reconecta com atraso progressivo de 2–30 s e watchdog de 40 s. Consulta de recuperação a cada 3 s sem SSE e conferência a cada 30 s com SSE. A API continua validando permissões e revisão em todas as operações. Não há fila offline ou reenvio automático de comandos.


## Concorrência por partida (v0.4.0-dev)

As projeções administrativas e de árbitros incluem `games[].gameRevision` (inteiro não negativo). Para `result` e `advance`, envie a revisão global observada em `revision` e a revisão da partida em `command.gameRevision`, juntamente com rodada, índice de partida e índice de tabuleiro quando coletivo. Exemplo: `{"revision":8,"command":{"type":"result","round":1,"game":4,"gameRevision":3,"result":"1-0","confirm":false}}`.

Se a revisão global avançou por outra operação, o comando ainda pode ser aceito se a partida e a proteção da rodada não mudaram. O servidor verifica sessão ativa, rodada atual, revisão de partida, permissões vigentes, escopo e confirmação de correção dentro da transação. Geração, conferência e reabertura invalidam todas as revisões anteriores da rodada. A alteração de uma partida invalida também decisões de avanço dessa mesma partida. O histórico usa a revisão global efetivamente gravada, nunca a revisão antiga enviada. Sem `gameRevision`, vale a regra estrita anterior. Operações de sessão/rodada inteira continuam exigindo revisão global exata.

O SQLite recebe `sessions.round_revision` e a tabela `game_revisions`; partidas legadas sem registro começam em zero. Revisões são metadados internos do Host, não são adicionadas ao backup/retorno do Core. Não executar uma versão antiga sobre banco migrado. Um 409 exige nova consulta e revisão humana; não há reenvio automático ou operação idempotente por ID nesta versão.

## Comprovantes de comandos (v0.4.1-dev)

Os endpoints `POST /api/v1/sessions/:id/command` e `POST /api/v1/arbiter/command` aceitam `operationId` (32 caracteres hexadecimais minúsculos, 128 bits aleatórios) no corpo, ao lado de `revision` e `command`. A ausência do ID mantém compatibilidade com clientes antigos, sem garantia de idempotência. Os clientes atuais sempre enviam o ID. Exemplo:

```json
{"revision":12,"command":{"type":"result","round":1,"game":4,"gameRevision":8,"result":"1-0","confirm":false},"operationId":"80b44debf3af49e59bf31498a9e140af"}
```

Resposta: a projeção habitual acrescida de `operation: {id, appliedRevision, replayed}`. `appliedRevision` é a revisão em que a operação foi efetivamente gravada; `revision` na raiz pode ser posterior. `replayed:true` confirma uma gravação anterior, não uma nova alteração. O comprovante não contém token nem cópia da operação: é armazenado seu hash SHA-256 sobre a revisão e comando em JSON com chaves ordenadas, mais a revisão efetiva. O escopo da chave é sessão + identidade do ator (Host ou ID de árbitro) + ID de operação.

Repetir um ID com conteúdo ou revisão diferente retorna 409. IDs inválidos retornam 400. A autenticação precede a consulta; uma credencial revogada/expirada não recupera o comprovante. Reenvios confirmados não produzem novo evento SSE, auditoria ou revisão. Uma transação recusada não grava comprovante. Operações inéditas passam pelas verificações normais de autorização e revisão. Os comprovantes permanecem no SQLite junto da sessão, inclusive após reinício. Não são incluídos nos arquivos de retorno ao Core.

O cliente deve reenviar exatamente o mesmo corpo após falhas de transporte, timeout ou resposta ambígua; não gerar outro ID para a mesma tentativa. Reenvio após conflito real exige nova revisão e decisão explícita do usuário. A v0.4.2 persiste cada tentativa no navegador antes do envio, mantendo exatamente o corpo original. Resultados são retomados após consulta autenticada; demais comandos exigem confirmação manual. Respostas definitivas de rejeição permanecem na fila para conferência, sem rebase automático. Nenhuma credencial é gravada na fila; a recuperação exige a mesma origem e identidade válida. Outros endpoints não implementam este contrato.

## Endurecimento HTTP e integridade (0.4.3-dev)

Contrato de comandos, comprovantes, SSE e formatos de transferência permanecem iguais. Cabeçalhos de segurança duplicados (`Host`, `Origin`, `Authorization`, `X-ChessKing-CSRF`, `X-ChessKing-Role`) e alvos de requisição absolutos ou iniciados por `//` são recusados. A API de rede exige `Authorization: Bearer <credencial>`; a autorização do árbitro é verificada antes da leitura de um comando e novamente antes de sua execução. Limite de cabeçalhos: 8 KiB; conexões HTTP: 768 por instância, além dos limites SSE existentes. Erros SQLite são retornados como 503 sem mensagem interna; a fila deve manter o corpo e o identificador originais. `Permissions-Policy` desabilita câmera, microfone, geolocalização e pagamentos; a leitura de QR ocorre externamente pelo celular.

O banco é verificado ao iniciar (`quick_check` e `foreign_key_check`). Não há migração de esquema nesta versão. A interface continua fazendo distinção entre resultados locais pendentes e resultados oficiais. HTTPS não foi habilitado e o painel administrativo permanece restrito ao loopback.
