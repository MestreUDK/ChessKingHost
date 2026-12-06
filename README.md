# ♞ ChessKing Host

**v0.4.3-dev · Compatível com ChessKing Core v3.1.1 · Desenvolvido por Prof.º Vinícius de Moraes © 2026**

Servidor auxiliar opcional para o [ChessKing](https://mestreudk.github.io/ChessKing/). Nesta versão de desenvolvimento, importa uma competição individual ou coletiva, guarda a sessão em SQLite e disponibiliza um painel de administração local. Não substitui o Core; não usa Discloud, Supabase nem serviços externos.

## Recursos disponíveis

- Importação de `ChessKingTransfer` v1 com validação SHA-256 do envio, usando exatamente os módulos do Core v3.1.1.
- Sessões persistentes, revisão por sessão e por partida, gravação transacional, rejeição de envios duplicados ativos, histórico das operações e recuperação após reinício.
- Painel do organizador: geração automática de rodadas, resultados da última rodada, decisões de avanço, conferência/reabertura individual e classificação resumida. Correções exigem confirmação; conferências existentes continuam protegidas.
- Central de exportações sempre disponível: backup JSON do torneio, classificação CSV e resultados de todas as rodadas CSV, sem encerrar a sessão. O backup é uma cópia independente, não substitui automaticamente o torneio original nem contém o banco de sessões ou credenciais.
- Encerramento e exportação do retorno JSON compatível com o Core. O retorno preserva a identidade original; o Core verifica o recibo e a revisão original. Não se altera o cadastro permanente.
- Sessões colaborativas opcionais na LAN: convite individual de uso único (2 horas), nome/apelido, credencial revogável (24 horas) e todas as mesas ou intervalo. O padrão é lançar resultados pendentes; o organizador pode delegar correção, avanço, conferência, reabertura e geração de rodadas, além de editar permissões e mesas sem substituir a credencial.
- Atualização automática por SSE (eventos do servidor), com consulta de recuperação a cada 3 segundos quando desconectado e conferência a cada 30 segundos quando conectado. Classificação e mesas autorizadas no celular; visualização separada com QR Code, código compartilhado e Modo Telão. Sem fila de operações offline.

## Executar no Windows — pacote portátil (x64)

Baixe o artefato **ChessKing-Host-v0.4.3-dev-windows-x64** de uma execução bem-sucedida do workflow **Compilar Host para Windows**, na aba Actions do repositório. Extraia o ZIP inteiro em uma pasta gravável, fora de Program Files. Abra `ChessKing-Host.exe` e escolha 1 (somente neste computador) ou 2 (colaboração e visualização na rede privada). O painel abre no navegador padrão quando o servidor estiver pronto. Não é necessário instalar Node.js, Go ou SQLite, nem executar npm install. Mantenha a pasta `runtime/` e os demais arquivos junto ao executável; ele não é um binário isolado. Para fechar, pressione Ctrl+C na janela do Host. Se as portas padrão estiverem ocupadas, use no terminal `ChessKing-Host.exe --local --port=18080` ou `ChessKing-Host.exe --lan --port=18080 --lan-port=18081`.

O banco permanece em `data/chessking-host.db` dentro da pasta do aplicativo. Para atualizar, pare o Host e preserve a pasta `data/` inteira; faça uma cópia de segurança. Não envie dados ao GitHub. O pacote não é assinado digitalmente e pode provocar avisos do Windows; baixe apenas do repositório confiável. A distribuição portátil é experimental.

### Compilar pelo GitHub

O workflow roda em Windows x64 após um push a main/master ou manualmente em Actions → Compilar Host para Windows → Run workflow. Compila o lançador Go, inclui o Node 22 oficial e sua licença (verifica SHA-256), executa os testes com o runtime incluído e verifica a inicialização HTTP. Baixe o ZIP na seção Artifacts da execução. O pacote não é publicado automaticamente em Releases. Não precisa configurar secrets, Discloud ou GitHub Pages.

### Executar a partir do código-fonte (desenvolvimento)

Se desejar trabalhar localmente no código, use Node.js 22.13+; o SQLite é integrado. Os arquivos BAT antigos continuam disponíveis para esse caso. Em Linux/macOS, use o terminal:

```sh
node server.js
node server.js --lan
npm test
```

## Fluxo com o ChessKing Core

1. No Core v3.1.1, faça um backup completo e abra **Modo Avançado → Conectividade**. Selecione uma competição e use **Preparar envio**. Preserve o registro local de transferência no navegador original.
2. No Host, selecione o JSON de envio e clique em **Importar e iniciar sessão**. Um JSON de backup comum não é aceito.
3. Gere rodadas e registre resultados no Host. Não altere o torneio original no Core durante a sessão. Outros torneios do Core podem ser editados normalmente. O Host só edita a última rodada e não inclui todos os controles do Core.
4. Use a central de exportações no início do painel. Para retornar ao torneio original, encerre a sessão, mesmo que o torneio ainda esteja em andamento, e baixe o retorno. A sessão encerrada permanece no banco, sem reabertura nesta versão. Se precisar continuar no Host, incorpore o retorno ao Core e prepare um novo envio.
5. No mesmo navegador em que preparou o envio, use **Importar retorno do Host**. Confira a prévia e confirme. O Core rejeita retorno incompatível ou alterações locais conflitantes. Não importe o payload interno do arquivo como backup completo.
6. Exporte um backup completo atualizado do Core. Preserve os arquivos de envio e retorno até conferir a incorporação.

## Arbitragem em outro dispositivo

1. Inicie no modo 2 (`--lan`), em uma rede privada confiável, e importe um torneio fictício. Gere a rodada no painel local.
2. Em **Sessão colaborativa**, escolha **Criar convite — todas as mesas** ou **intervalo de mesas** e marque as permissões desejadas. O painel de compartilhamento oculta as credenciais por padrão. Use Mostrar, Copiar ou Exibir QR Code (gerado localmente; pode baixar PNG). Também é possível fornecer o endereço `http://IP-DO-HOST:8081/arbiter` e o código curto, por exemplo `CK-7K3M-9T2H`, válido por 15 minutos. Use o endereço correspondente à rede do árbitro. Não compartilhe publicamente.
3. No celular conectado à mesma rede, abra o link, informe seu nome/apelido e ingresse. O código curto pode ser digitado com letras minúsculas e sem o hífen entre os grupos. Link, QR Code e código curto representam o mesmo convite: o primeiro ingresso invalida todos os formatos. O link longo continua válido por duas horas se o código curto expirar. O nome não é a credencial; homônimos têm IDs diferentes.
4. Na lista de mesas autorizadas, escolha o resultado e pressione **Salvar**. Aguarde a confirmação do Host. O organizador recebe uma notificação logo após a gravação e consulta os dados atualizados; a seleção de uma mesa é preservada durante alterações de outras mesas. Se a própria partida ou a proteção da rodada mudar, um aviso solicita a revisão do resultado. Resultados de mesas diferentes podem ser gravados a partir da mesma revisão global.
5. O organizador pode editar as permissões e mesas de convites pendentes ou árbitros autorizados (sem novo ingresso), ou revogar o acesso. Os convites expiram em duas horas e as credenciais em 24 horas. Recarregar a mesma aba preserva a credencial quando o navegador permite sessionStorage; fechar a aba pode exigir novo convite. O status Autorizado não significa conexão online. Ao encerrar a sessão, todas as credenciais são revogadas.

A comunicação exige uma rede sem isolamento entre clientes. Se o Windows pedir permissão de firewall, permita somente redes privadas confiáveis; não exponha portas ao roteador/internet. Se o IP mudar, utilize o novo endereço; pode ser necessário novo convite. Se a conexão falhar, o resultado só é considerado salvo após confirmação/consulta ao servidor; não há envio em fila.

Para somente leitura, use **Autorizar visualização na rede**, conforme a seção ChessKing Display.

A chave de leitura não é convite de árbitro e não dá acesso à administração. Ela permanece válida até ser revogada, substituída ou até a sessão ser encerrada, inclusive após reiniciar o Host. HTTP não é criptografado: terceiros na rede podem interceptar a chave e os dados; não utilize rede pública nem dados reais sensíveis neste protótipo. O administrador é o usuário do computador local, não há conta. Processos locais podem acessar o painel; mantenha o computador protegido. Nenhum dado de cadastro permanente, idade ou escola é enviado explicitamente à visualização; nomes e títulos podem conter informações pessoais. Não há serviço PWA no Host.

### Permissões personalizadas (v0.2.1-dev)

| Permissão | Efeito |
|---|---|
| Lançar resultados pendentes | Preenche partidas sem resultado (padrão). |
| Corrigir resultados registrados | Altera partidas já preenchidas, com confirmação. Não concede lançamento de pendentes. |
| Decidir avanço | Permite decidir desempate de eliminatória individual; alterar decisão exige também correção. |
| Conferir rodada | Confere e protege a última rodada individual completa. |
| Reabrir conferência | Desprotege a última rodada individual conferida, com motivo obrigatório. Não concede correção por si só. |
| Gerar próxima rodada | Permite avançar quando os motores e regras de arbitragem autorizarem. |
| Registrar ocorrências | Registra ocorrência geral ou associada a uma rodada individual. |
| Resolver ou reabrir ocorrências | Encerra ou reabre ocorrência com decisão/motivo obrigatório. |

Conferir, reabrir e gerar exigem autorização para todas as mesas; conferir, reabrir e decidir avanço são exclusivos de competições individuais. Sem permissões, a credencial permite consulta das mesas atribuídas e classificação. As permissões não concedem gestão de convites, encerramento, exportação, edição de participantes ou acesso ao painel administrativo. Para corrigir uma rodada individual conferida, reabra-a primeiro e depois confirme a correção; confira novamente quando terminar. Não é possível reabrir uma rodada anterior à última, nem uma sessão encerrada. O organizador pode ajustar o escopo e as permissões no painel; mudanças são aplicadas no servidor imediatamente e aparecem no cliente na próxima atualização. Uma alteração que invalide a seleção (escopo, autorização, partida ou rodada) exige nova conferência antes de salvar.

## Ocorrências e auditoria (v0.2.4-dev)

- O organizador pode registrar ocorrências gerais ou de qualquer rodada individual, inclusive conferida. Categorias: resultado, conduta, ausência/W.O., emparceiramento, recurso e outra. Registro de ocorrência não altera pontuação nem destrava resultados.
- Árbitros com acesso a todas as mesas podem receber as permissões independentes de registro e resolução/reabertura. As duas permitem consultar os registros internos do torneio. Nenhuma delas é concedida automaticamente a convites anteriores. A resolução ou reabertura exige motivo; a ocorrência permanece no backup e retorno do Core, sem alteração de formato. Torneios por equipes não suportam ocorrências no modelo atual do Core.
- O histórico do Host registra autor, ID, revisão, horário e detalhes. A pesquisa paginada é exclusiva do organizador e inclui registros anteriores aos 100 recentes. O filtro de ação usa o identificador exato mostrado no painel; o campo de busca pesquisa responsável, ID, ação e detalhe. O histórico SQLite não é uma trilha inviolável nem é integralmente exportado para o Core. Espectadores e árbitros sem as novas permissões não recebem ocorrências.
- A interface web foi aproximada do ChessKing Core: identidade visual, temas claro/escuro locais e atalhos de navegação. O navegador continua sendo a interface nesta versão. Janela nativa/wrapper compartilhado será avaliado na etapa multiplataforma.


## ChessKing Display e espectadores (v0.3.0-dev)

1. Inicie o Host no modo 2 e selecione uma sessão ativa. Clique em **Autorizar visualização na rede**. O painel de compartilhamento apresenta link de acompanhamento, link direto do Modo Telão, QR Codes offline (com download PNG), chave de leitura e código curto `CK-V-XXXX-XXXX`. Credenciais ficam ocultas por padrão; use Mostrar ou Copiar. Escolha o endereço da rede utilizada pelos espectadores.
2. No outro aparelho, abra o link/QR ou visite `http://IP-DO-HOST:8081/` e informe o código de espectador. Não precisa de nome. O endereço `/display` abre o telão diretamente; ambas as páginas permitem alternar os modos. O link inclui a chave em fragmento, removido da barra após a abertura. O navegador guarda a credencial na sessão da aba quando possível.
3. O modo de acompanhamento mostra a última rodada e a classificação. O Modo Telão oferece fonte maior, tela cheia quando suportada, seleção de confrontos/classificação/alternância, intervalo de 5–60 segundos, paginação de 6–20 linhas, anterior/próxima e pausa. Ajuste as linhas à resolução do aparelho. Resultados são atualizados por eventos a partir da v0.3.1; a consulta periódica permanece como recuperação. Não transmite vídeo das partidas nem lances de xadrez.
4. O mesmo link ou código pode ser usado por várias pessoas. O código de 40 bits expira em duas horas, mas cada ingresso por código recebe uma credencial de leitura de 24 horas. Limite de 512 credenciais não expiradas por sessão; links diretos não consomem esse limite. A emissão por código é limitada a 20 tentativas/minuto por IP e 120/minuto globais. O link e a chave de leitura anteriores (32 caracteres) são aceitos até revogação, substituição ou encerramento. Os acessos de leitura não autorizam operações de árbitro, exportações ou auditoria.
5. **Compartilhar visualização** reabre o painel nesta mesma aba. Recarregar perde a cópia das chaves no painel, não os acessos já emitidos. **Gerar nova chave de visualização** substitui link e código e invalida todas as credenciais anteriores. **Revogar visualização** ou encerrar sessão também invalida todos os acessos. Para exibir a classificação final, mantenha a sessão ativa até concluir a apresentação; exportações convencionais estão disponíveis antes e depois do encerramento.

O SQLite preserva sessões e hashes após reinício; migração de esquema aditiva, compatível com a chave antiga. O Host deve estar ligado e acessível na mesma rede privada. HTTP sem criptografia: quem possuir/interceptar uma credencial de leitura pode ver os nomes e resultados. Não exponha a porta 8081 à internet. Não há contagem de espectadores online, histórico de rodadas no telão ou sincronização por eventos nesta entrega.

## Armazenamento

Cada sessão mantém o pedido original e a carga atualizada. O SQLite usa transações e WAL. A confirmação é enviada após a gravação. Não copie apenas o arquivo `.db` enquanto o Host estiver rodando: encerre antes de copiar a pasta `data/` inteira. O histórico no painel mostra até 100 operações recentes; use Pesquisar histórico para consultar todos os registros por páginas e filtrar por ação, nome, ID ou detalhe. O banco conserva as operações registradas. O histórico individual com o nome e identificador abreviado do árbitro também é preservado no JSON de retorno; o histórico separado do Host (incluindo autoria dos resultados coletivos) não é exportado como parte do backup do Core. O banco não é criptografado em repouso. A migração SQLite acrescenta tabelas/colunas sem excluir sessões. Convites e credenciais da v0.2.0 conservam apenas a permissão de lançamento de resultados pendentes. As chaves de convite, códigos curtos e acessos são armazenados como hashes; o painel só conserva as credenciais recém-criadas em memória da aba enquanto o convite está pendente. Recarregar/fechar a página perde essa cópia (revogue e crie outro convite se necessário). O código curto tem 40 bits aleatórios, menor entropia que o link completo; use apenas na rede privada, com validade de 15 minutos. Limites por IP e global para códigos curtos reduzem tentativas repetidas, mas não constituem proteção completa contra ataques na LAN. Não armazene credenciais no repositório. Não há exclusão automática ou limpeza de sessões nesta versão.

## Estrutura

- `server.js`, `server/`: inicialização, HTTP, validação e persistência.
- `frontend/`: painel local, interface do árbitro, espectadores e Modo Telão.
- `vendor/chessking/`: módulos sem alterações, fixados na v3.1.1, com licença MIT original. Não são um segundo Core completo.
- `tests/`: regressão da integração; `docs/API.md`: contrato inicial; `docs/ROADMAP.md`: próximas etapas.

## Changelog e direção

| Versão Host | Situação | Objetivo |
|---|---|---|
| 0.3.0-dev | Implementada | Display, compartilhamento de espectadores e rotação paginada. |
| 0.2.4-dev | Implementada | Ocorrências individuais, auditoria paginada e interface visual do Core. |
| 0.2.3-dev | Implementada | Convites ocultos, QR Code offline e código curto. |
| 0.2.2-dev | Implementada | Exportações independentes e retorno destacado. |
| 0.2.1-dev | Implementada | Permissões personalizadas, edição de escopo e correção/reabertura autorizadas. |
| 0.2.0-dev | Implementada | Convites individuais, edição remota de resultados pendentes, escopo de mesas, revogação e autoria. |
| 0.1.1-dev | Implementada no código | Lançador Windows portátil e compilação automatizada; validação Windows via CI. |
| 0.1.0-dev | Implementada | Servidor, SQLite, transferência, painel local, interface do árbitro, espectadores e Modo Telão. |
| 0.3.1-dev | Implementada | SSE autenticado, reconexão automática do canal e consulta de recuperação. |
| 0.4.0-dev | Implementada | Revisão por partida/tabuleiro, preservação dos seletores e conflitos reais. |
| 0.4.1-dev | Implementada | Identificadores de operações, comprovantes atômicos e reenvio sem duplicação. |
| 0.4.2-dev | Implementada | Fila local persistente, recuperação automática de resultados e conflitos explícitos. |
| 0.4.3-dev | Implementada | Navegação por abas, avisos não bloqueantes, fila por sessão, reforço de HTTP e integridade SQLite. |
| 0.5.0-dev | Planejada | Adaptação multiplataforma e avaliação de janela própria com interface web compartilhada. |
| 0.6.0-dev | Planejada | APK Android experimental, servidor local e SQLite. |
| 0.7.0-dev | Planejada | Integração e testes em Windows/Android. |
| 1.0.0 | Planejada | Consolidação após testes reais. |

O Host permanece separado enquanto amadurece; após a etapa 0.4.x, avaliar migração para o Core e interface única, preservando os marcos Desktop e Android. Não há integração Live/Supabase nesta etapa. A numeração independente do Host não altera a versão do Core. Não use esta versão experimental como única fonte de dados em campeonatos reais; mantenha backups. O motor não possui homologação FIDE.

## Sincronização por eventos (v0.3.1-dev)

O indicador de atualização informa se o canal SSE está ativo ou se a aplicação está usando consultas de recuperação. O canal avisa que houve mudança após o commit do SQLite; cada cliente consulta a projeção autorizada, sem tokens na URL. O telão preserva a página e a rotação ao atualizar a mesma rodada. A reconexão consulta a revisão mais recente. A partir da v0.4.1, operações sem confirmação podem ser reenviadas manualmente com o mesmo identificador. A partir da v0.4.0, seleções de outras mesas permanecem no lugar; a revisão por partida aceita operações independentes. A v0.4.2 acrescenta uma fila persistente de comandos; resultados são retomados automaticamente após uma leitura autenticada bem-sucedida. A comunicação continua HTTP na rede privada, sem portas adicionais.


## Integridade das edições (v0.4.0-dev)

- O seletor de resultado e seu botão são preservados para partidas inalteradas; a classificação e os outros confrontos continuam atualizando via SSE. O texto “Seleção ainda não salva” diferencia escolha local de resultado confirmado. A seleção fica apenas na página aberta: recarregar ou fechar pode perdê-la. Atualizar manualmente pede confirmação para descartar.
- O servidor mantém revisão independente por rodada/partida/tabuleiro, persistida no SQLite. Um resultado ou avanço em outra mesa não invalida a edição. Conferir, reabrir ou gerar rodada invalida versões anteriores; autorização, escopo e proteção continuam verificados no servidor. Alterações concorrentes na mesma partida exigem conferência e uma nova escolha. Não há sobrescrita automática.
- A migração do SQLite é automática e aditiva. Encerre o Host e copie toda a pasta `data/` como backup antes de atualizar; não volte a executar um servidor antigo sobre o banco atualizado. O Core 3.1.1 e os arquivos de transferência permanecem compatíveis. A v0.4.1 acrescentou IDs e reenvio manual; a v0.4.2 guarda as tentativas no navegador.

## Operações sem duplicação (v0.4.1-dev)

- Os comandos de competição do organizador e dos árbitros recebem IDs aleatórios de 128 bits. O SQLite registra o comprovante na mesma transação que altera a competição, suas revisões e o histórico. Um reenvio do mesmo ID, conteúdo e revisão, pelo mesmo ator na mesma sessão, recupera a confirmação e a projeção atual sem repetir a alteração, a auditoria ou o evento SSE. Não confundir com a revisão por partida.
- Se a resposta não chegar em até 12 segundos, houver erro de transporte ou resposta sem comprovante válido, aparece “Operação sem confirmação”. Use **Reenviar / confirmar operação** quando a rede voltar; o corpo original é preservado. Se preferir descartar a tentativa, confira primeiro os resultados/histórico: descartar no navegador não desfaz uma gravação no Host. A v0.4.1 conservava uma única tentativa em memória; a v0.4.2 substitui esse mecanismo pela fila descrita abaixo.
- Se o ID ainda não foi aplicado, o servidor valida novamente escopo, permissões, revisões e proteção da rodada. Se já foi aplicado, a confirmação não repete a operação e só é acessível com credenciais ainda válidas; a projeção respeita as permissões atuais. IDs com conteúdo divergente são recusados.
- Escopo: resultados, avanços, geração, conferência, reabertura e ocorrências. Convites, importação, revogação, encerramento de sessão e demais operações administrativas fora do endpoint de comandos não usam este mecanismo. A migração é aditiva; preserve uma cópia de `data/` com o servidor desligado. O HTTP continua sem criptografia; use rede privada.


## Fila persistente de operações (v0.4.2-dev)

- Ao clicar em Salvar, o comando, revisão original e identificador são guardados no localStorage **antes** da primeira requisição. A fila aceita até 100 tentativas por identidade; se não puder gravar, a aplicação não envia a nova operação. Seleções ainda não enviadas não são persistidas. A classificação usa somente dados confirmados pelo Host.
- É possível lançar outras partidas/tabuleiros independentes enquanto há tentativas pendentes. A mesma partida fica bloqueada até confirmação ou descarte. Comandos de rodada inteira e demais comandos de competição não são acumulados junto com outros pendentes; eles podem ser guardados, mas exigem reenvio manual. O organizador deve resolver sua fila antes de encerrar a sessão. O servidor não conhece filas ainda não recebidas de outros aparelhos: confirme com os árbitros antes do encerramento.
- Depois de uma consulta bem-sucedida ao Host, resultados pendentes são reenviados automaticamente com o corpo e ID originais. O botão Reenviar / confirmar permite recuperação manual. Uma resposta ambígua ou erro temporário mantém a tentativa, com intervalo mínimo de 15 segundos (60 em caso de limitação 429). Somente um comprovante válido remove automaticamente a tentativa. Conflitos ou rejeições definitivas ficam marcados para conferência; não há rebase automático, alteração de revisão ou sobrescrita. Após conferir o histórico, descarte a tentativa e selecione novamente se apropriado. Descartar não desfaz uma gravação.
- A fila fica no navegador/origem (mesmo IP e porta), separada por identidade do árbitro; no organizador, os comandos identificam também a sessão de destino. A fila não armazena token, CSRF ou chave de convite. A credencial continua no sessionStorage da aba. Recarregar a mesma aba quando o servidor está acessível recupera as tentativas enquanto a credencial permanece válida. Fechar a aba, mudar IP/porta, limpar dados do navegador ou perder/expirar a credencial pode impedir a recuperação automática; consulte o organizador e o histórico antes de um novo lançamento. A revogação não transfere tentativas à identidade seguinte. Em um navegador compartilhado, não trate o armazenamento local como criptografado.
- Uma página já aberta consegue guardar comandos durante uma interrupção. Não há instalação PWA offline no endereço HTTP do Host: não é garantido abrir/recarregar a página enquanto o servidor estiver inacessível. Não limpe dados do navegador enquanto houver tentativas. O backup da pasta `data/` não inclui a fila do navegador. Não houve mudança de esquema SQLite nesta versão; o protocolo de comandos e o Core 3.1.1 continuam compatíveis.

## Espaço de trabalho e segurança (v0.4.3-dev)

- Organizador: Sessões, Rodadas, Classificação, Exportações, Colaboração, Árbitros, Ocorrências, Histórico e Fila local. Árbitro: Acesso, Rodadas, Classificação, Ocorrências e Fila local. As abas mantêm os controles das partidas no DOM e não descartam seleções ao alternar. A barra de conexão, último contato, avisos dispensáveis e contador da fila acompanha a rolagem; no celular, deslize horizontalmente as abas. O botão Fila abre as tentativas sem apagar nenhuma.
- A fila não impede a navegação. Durante um envio, novas partidas independentes podem ser guardadas localmente. A mesma partida continua protegida até confirmação ou conferência; comandos que afetam toda a sessão/rodada podem exigir resolver a fila relacionada. Confirmações críticas, como encerrar sessão, corrigir resultado e descartar uma tentativa, permanecem. Os controles administrativos não relacionados à fila continuam disponíveis quando não há outro envio em andamento.
- Um aviso dispensado não descarta operações e não é sobrescrito a cada consulta bem-sucedida. O contador de pendências continua visível. Se houver conflito, confira os dados oficiais e a Fila local antes de criar uma nova tentativa.
- Na abertura do banco, o SQLite realiza `quick_check` e, após preparar o esquema, `foreign_key_check`; falhas interrompem a inicialização, sem recriar ou excluir o banco. Faça cópias da pasta `data/` com o servidor desligado; não utilize uma versão anterior sobre dados alterados por versões posteriores.
- HTTP: rejeição de cabeçalhos de segurança duplicados, alvos absolutos e credenciais fora do formato Bearer; validação do árbitro antes da leitura de comandos, limites de cabeçalhos e conexões e encerramento com prazo para conexões remanescentes. Erros internos do SQLite não expõem detalhes ao cliente. Não há novas portas nem mudanças no esquema de armazenamento.
- A interface web compartilhada é a base para uma futura janela desktop e WebView Android. O executável portátil ainda abre o navegador; não foi gerado APK. A segurança ainda pressupõe rede privada confiável e HTTP sem criptografia, sem publicação na internet. Veja [avaliação de integração e segurança](docs/INTEGRACAO.md).
