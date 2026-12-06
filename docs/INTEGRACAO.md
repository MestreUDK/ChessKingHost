# Avaliação de integração e segurança — Host 0.4.3-dev

## Estado atual

O Host continua independente do Core v3.1.1. A maturação desta fase inclui convites, permissões, Display, SSE, concorrência por partida, comprovantes idempotentes e fila local. A nova interface usa HTML/CSS/JavaScript sem frameworks externos e mantém os componentes de edição montados ao alternar abas. Isso prepara a reutilização futura, não constitui ainda uma distribuição unificada.

## Proteções e limites

- Administração apenas em 127.0.0.1, validação de Host e Origin, CSRF nas alterações; porta de rede separada e permissões verificadas no servidor. Outros processos locais ainda são considerados confiáveis.
- Credenciais aleatórias, expiração, revogação, hashes, limitação de tentativas; SSE sem credenciais na URL e sem conteúdo privado nos avisos.
- Limites de cabeçalhos, conexões HTTP e SSE, tamanho dos corpos e tempo de requisição. Não garantem resistência a uma rede hostil ou ataque de negação de serviço.
- SQLite com WAL, synchronous FULL e transações de resultado/revisão/auditoria/comprovante. Verificações no início recusam falhas de estrutura e vínculos; não substituem backups ou validação semântica dos campeonatos. Encerramento normal fecha os canais e o banco, com prazo para conexões remanescentes. Queda de energia, falha de disco e encerramento forçado ainda podem causar perda ou indisponibilidade; preserve backups com o processo desligado.
- Não é uma auditoria externa, teste de invasão ou garantia de ausência de vulnerabilidades. Não abra portas do roteador, não desative o firewall nem use rede pública. Atualize o runtime oficial e a distribuição regularmente.

## HTTPS local: decisão técnica

O Node pode servir HTTPS, mas um certificado autoassinado não será automaticamente confiável nos celulares. IPs privados dinâmicos complicam a identidade do servidor, a distribuição da autoridade de confiança e a validade dos certificados. Aceitar avisos de certificado ou desativar a validação não é uma solução segura. Uma janela própria também não protege, por si só, o tráfego LAN dos árbitros e espectadores. Avaliar TLS com uma autoridade local e processo explícito de confiança, ou uma estratégia de identidade e emparelhamento validada para Windows/Android; preservar compatibilidade com navegadores e QR. Nesta versão não há TLS nem configuração automática do firewall. Utilizar somente rede privada confiável.

## Critérios para iniciar a migração

1. Validar a interface v0.4.3 nos aparelhos reais: abas, fila, avisos, preservação de rascunhos, troca de sessão, exportações, revogação e recuperação.
2. Preservar snapshots dos dois repositórios e os backups de dados. Não arquivar o Host antes de verificar equivalência funcional e recuperação de campeonatos antigos.
3. Incorporar o servidor e os módulos compartilhados ao repositório principal, mantendo os endereços do GitHub Pages, a PWA independente e a separação entre armazenamento local e servidor autoritativo. Evitar chamadas HTTP de uma origem HTTPS; servir a interface completa pelo próprio Host quando em colaboração.
4. Criar/adaptar comandos autenticados para criação direta de torneios e cadastros, sem permitir sobrescrita integral e silenciosa dos dados do servidor. Preservar permissões, revisões, recibos e auditoria. Transferência JSON permanece como recuperação/migração opcional, não como fluxo obrigatório futuro.
5. Reutilizar a interface em janela própria no Windows e WebView no Android. Testar seleção nativa, arquivos, clipboard, rotação, armazenamento, rede e ciclo de vida. A compilação Windows continuará via GitHub Actions; Android dependerá de validar runtime/SQLite e serviço em primeiro plano. Árbitros e espectadores continuarão usando o navegador.
6. Após validação cruzada, consolidar a distribuição integrada e decidir sobre arquivamento do repositório auxiliar. Manter modo offline e nenhum custo recorrente obrigatório de hospedagem.
