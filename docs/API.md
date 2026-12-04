# Contrato inicial — Host v0.2.2-dev

O servidor local administra uma competição por sessão. Não implementa ainda o contrato remoto completo do Core. A API `/api/v1` usa JSON; todos os comandos do organizador exigem `Origin` exata e `X-ChessKing-CSRF` da configuração local. O painel escuta somente em `127.0.0.1`. A porta opcional LAN oferece leitura e operações autorizadas por árbitros, sem acesso remoto ao painel administrativo. Não há CORS.

| Método | Caminho (prefixo `/api/v1`) | Operação |
|---|---|---|
| GET | `/health` | Identidade e versões, sem dados do torneio |
| GET | `/config` | CSRF efêmero e endereços LAN (admin) |
| GET | `/sessions` | Listagem (admin) |
| POST | `/sessions` | Wrapper JSON de envio (até 32 MiB) |
| GET | `/sessions/:id` | Projeção e histórico (admin) |
| POST | `/sessions/:id/command` | `{revision,command}` |
| POST | `/sessions/:id/viewer` | `{revision,enabled}`; devolve chave em texto uma vez |
| POST | `/sessions/:id/close` | `{revision}`; fecha sessão e revoga todos os acessos |
| GET | `/sessions/:id/backup` | Backup JSON v10 da competição (admin, ativa ou encerrada) |
| GET | `/sessions/:id/standings` | Classificação CSV (admin) |
| GET | `/sessions/:id/rounds` | Todas as rodadas CSV (admin) |
| GET | `/sessions/:id/return` | JSON de retorno após fechamento |
| POST | `/sessions/:id/invite` | Admin: `{revision,firstTable,lastTable,permissions}`; null/null = todas as mesas. Retorna token de uso único. |
| POST | `/sessions/:id/member` | Admin: `{revision,memberId,firstTable,lastTable,permissions}`; edita escopo e permissões sem trocar a credencial. |
| POST | `/sessions/:id/revoke` | Admin: `{revision,memberId}` |
| POST | `/join` | LAN: `{token,name}`; troca convite por credencial individual |
| GET | `/arbiter` | LAN: projeção das mesas autorizadas, classificação e `member.permissions`, Bearer individual |
| POST | `/arbiter/command` | LAN: `{revision,command}`; Bearer individual e Origin exata; comandos autorizados pela credencial |
| GET | `/view` | LAN: `Authorization: Bearer <chave>`; projeção autorizada |

Comandos iniciais: `generate`, `result` (`round`, `game`, `board` para equipes, `result`, `confirm`), `advance` (`round`, `game`, `advance`, `confirm`), `review` (`round`), `reopen` (`round`, `reason`). Índices `game` e `board` começam em zero; não são IDs estáveis para colaboração futura. Somente última rodada, sem exclusão de rodada/partida ou edição de participantes. O servidor valida o payload com o módulo de transferência e os motores da v3.1.1; a sessão tem revisão global, não por partida. Uma revisão divergente retorna HTTP 409; não há fila ou reenvio automático de comandos. Importação do mesmo envio é idempotente, mas a futura API colaborativa exigirá IDs de operação e revisões de partida. A consulta a cada 3 segundos atualiza o painel e os clientes; não há WebSocket/SSE nesta etapa.

O retorno é gerado pelo `createReturn()` do Core, não é um backup comum e não é assinado. A chave de leitura tem 192 bits aleatórios e fica armazenada como SHA-256 no SQLite; não é logada. Transporte HTTP local não oferece criptografia. A administração local presume o computador sob controle do organizador e usa restrição de Host/Origin/CSRF para evitar requisições de outros sites. Este mecanismo não protege contra processos locais maliciosos nem substitui o futuro controle de acesso.

Convites de árbitro têm 256 bits de entropia, validade de 2 h e uso único. Credenciais individuais têm 256 bits e validade de 24 h; somente hashes são armazenados. O servidor determina a sessão e as permissões pela credencial, valida a mesa física projetada (incluindo tabuleiros coletivos) e exige revisão atual. Nome/apelido não autentica. Revogação e fechamento invalidam os tokens. Limites em memória por IP: 10 ingressos/min, 120 comandos/min, bloqueio após 20 falhas de autorização/min; reinício zera os contadores. A autoria é gravada no histórico Host e, para individuais, no histórico do Core. Não há presença online nem confirmação offline.


### Permissões (v0.2.1)

`permissions` é uma lista de valores distintos entre `result`, `correct`, `advance`, `review`, `reopen`, `generate`. Na criação, omitir a lista mantém `['result']`; `[]` concede consulta. Na edição, a lista e ambos os limites são obrigatórios. `review`, `reopen`, `generate` exigem `firstTable:null,lastTable:null`; `review`, `reopen`, `advance` só são aceitos para torneios individuais. As permissões são independentes: `correct` não autoriza lançamento inicial; `reopen` não autoriza correção. Correções exigem `confirm:true`; conferência protegida exige reabertura anterior com motivo. Decisão de avanço já registrada exige também `correct`. Todas as operações continuam limitadas à última rodada, com as verificações dos motores. O servidor nunca aceita permissões enviadas pelo árbitro para autorizar a própria operação.

A alteração de permissões incrementa a revisão e grava os valores anterior e novo no histórico. É exclusiva do organizador, para convites pendentes ou credenciais ainda válidas; não renova nem reativa acessos. A migração acrescenta a coluna `permissions` com valor padrão `['result']` aos registros anteriores. Tokens e prazos não são modificados. Operações delegadas são auditadas com ID e nome do árbitro; a conferência individual também preserva essa autoria no retorno ao Core.

Exportações não alteram o estado ou a revisão da sessão. CSV usa UTF-8 BOM, ponto e vírgula, decimal com vírgula e neutralização de fórmulas em campos textuais. O JSON contém a competição e cadastros vinculados, não tokens, histórico operacional completo do Host ou outras sessões. O retorno mantém o protocolo de transferência existente e exige sessão encerrada.
