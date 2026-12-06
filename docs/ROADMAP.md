# Roadmap do ChessKing Host

O Host tem versões próprias; o Core permanece na v3.1.1 nesta entrega. O Roadmap III do Core é mantido no repositório principal. A fase inicial corresponde à preparação do marco Core 3.2.0; não se declara esse marco publicado até integração e teste em aparelhos reais.

1. **0.1.0-dev** — servidor local, banco SQLite, transferência manual, painel local e leitura experimental. Sem arbitragem remota.
- **0.1.1-dev** — distribuição portátil antecipada: lançador Windows, runtime Node 22 incluído e workflow de build/testes.
2. **0.2.0-dev** — convites de edição de uso único, nome/apelido, credencial por colaborador, expiração, revogação e escopo de mesas. Lançamento remoto de resultados pendentes, consulta periódica e autoria.
- **0.2.1-dev** — permissões granulares, edição de escopo/credenciais existentes, correção e reabertura delegadas e autoria.
- **0.2.2-dev** — central de exportações, backup JSON e CSV, retorno destacado.
- **0.2.3-dev** — compartilhamento de convites: ocultação por padrão, revelação/cópia sob demanda, QR Code offline e código alfanumérico curto, de uso único e validade reduzida.
- **0.2.4-dev** — ocorrências e auditoria colaborativa (implementada): registros individuais compatíveis com Core, permissões específicas, consulta paginada e filtros do histórico; identidade visual e temas do Core no navegador.
3. **0.3.0-dev** — ChessKing Display (implementada): acompanhamento e telão em outro aparelho, rotação paginada, link direto, QR offline e código curto reutilizável CK-V, somente leitura, revogação, expiração e limites de tentativas; sem nome. Atualização periódica.
- **0.3.1-dev** — notificações por eventos (implementada): SSE autenticado, avisos pós-commit, reconexão e consulta de recuperação, atualização do Display sem reiniciar a rotação.
4. **0.4.0-dev** — revisões independentes por partida/tabuleiro, preservação dos controles de edição durante SSE, proteção de rodada e conflitos explícitos (implementada).
- **0.4.1-dev** — operações idempotentes, comprovantes atômicos no SQLite, reenvio manual de tentativa sem confirmação na aba aberta (implementada).
- **0.4.2-dev** — fila persistente, recuperação após desconexão e tratamento explícito de conflitos (implementada): comandos guardados antes do envio; retomada automática de resultados com ID original, rejeições retidas e recuperação manual de outros comandos.
- **0.4.3-dev** — consolidação de segurança e integridade (implementada): navegação por abas, barra persistente de avisos e fila, novos resultados independentes durante envio, validação de integridade SQLite e reforço HTTP. HTTPS local estudado, não implementado; requer estratégia de confiança de certificados e testes reais.
5. **0.5.0-dev** — abstrações de runtime, banco, rede e ciclo de vida para plataformas distintas; avaliar janela própria no Windows e WebView no Android com a mesma interface web, sem exigir instalação de clientes pelos árbitros/espectadores.
6. **0.6.0-dev** — APK Android experimental: servidor local, SQLite, interface do anfitrião, serviço em primeiro plano e compilação automatizada. Investigar compatibilidade do Node/SQLite no Android ou adaptador nativo; sem dependência obrigatória de Termux.
7. **0.7.0-dev** — testes cruzados Windows/Android, hotspot, rede sem internet, permissões, suspensão e recuperação.
8. **1.0.0** — testes reais Windows/Android, consolidação da distribuição portátil, segurança e documentação consolidada.

ChessKing Live será desenvolvido depois, no Core, com possível Supabase Free. Health check de disponibilidade via GitHub Actions é proposta futura, sem garantia de impedir a pausa. Meta: nenhuma RAM adicional na Discloud e nenhum custo recorrente obrigatório. Não publicar o Host diretamente na internet.

A edição Android será uma distribuição do mesmo Host, no mesmo repositório e com protocolo compartilhado, não um segundo Core. A comunicação por hotspot depende da política de rede do aparelho; funcionamento em segundo plano e compatibilidade do runtime exigem validação real. Nenhum APK nesta etapa.

## Integração posterior, após maturação do Host

Manter o repositório Host independente durante a maturação. Após a etapa 0.4.x, avaliar se a colaboração, Display, auditoria e recuperação estão suficientemente estáveis para migrar o motor do Host ao repositório principal; a decisão depende de testes reais e não exige que o Host esteja completamente finalizado. Os marcos seguintes (adaptação multiplataforma, Android e consolidação) permanecem previstos e podem continuar no repositório unificado se a migração já tiver ocorrido. Não arquivar o Host até validar a equivalência e a migração dos dados.

Preservar o Core estático no GitHub Pages (offline) e oferecer uma distribuição portátil que sirva a mesma interface localmente, com SQLite como fonte oficial no modo colaborativo. A interface deve criar e editar torneios diretamente no Host, via comandos autenticados; o modo local mantém o armazenamento existente. Não sincronizar automaticamente localStorage entre origens nem usar chamadas HTTP inseguras de uma página HTTPS. Importação e retorno manual permanecem para migração/recuperação. A união dos repositórios e a adaptação do provedor remoto requerem planejamento e testes; não fazem parte da v0.4.3-dev.

**Próximo marco:** avaliação da integração com o Core, após validação real da v0.4.3-dev. A etapa 0.5.x prepara o compartilhamento da interface e o ciclo de vida do servidor para Windows e Android, sem abandonar a PWA estática.
