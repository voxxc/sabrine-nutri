# CRM da Sabrine Nutri

Escrito do zero (14/12/2026), usando o CRM Solvenza só como manual ([INVENTARIO-CRM-SOLVENZA.md](INVENTARIO-CRM-SOLVENZA.md)).
Fica dentro do mesmo sistema do NeuroPaladar: mesmo login, mesmo banco, em `/app/crm`.

## Quem vê
- **Admin e nutricionistas** (`np_perfis.papel` admin/profissional): tudo do CRM.
- **Só admin:** configurações (funis, etapas, origens) e apagar contato de vez.
- **Família e equipe de conteúdo:** não veem nada do CRM (RLS com `crm_pode()`; conferido).

## O que já existe (núcleo)
| Tela | Rota | O que faz |
|---|---|---|
| Funil | `/app/crm` | Kanban por etapa; arrastar muda a etapa na hora; resumo (em andamento, novos 30 dias, fechados no mês, conversão); busca; "Meus" |
| Contatos | `/app/crm/contatos` | Lista com busca, filtro por etapa/origem, arquivados, exportar planilha (CSV com `;`, abre no Excel) |
| Ficha | `/app/crm/contatos/:id` | Dados do responsável e da criança, etapa, responsável, valores, histórico (nota/ligação/WhatsApp/e-mail/consulta), tarefas, botão WhatsApp/Ligar, **Virar paciente** (cria a criança no NeuroPaladar e liga os dois) |
| Tarefas | `/app/crm/tarefas` | Minhas/da equipe, abertas/concluídas, prazo editável, atrasadas em destaque (o botão do início mostra quantas) |
| Configurações | `/app/crm/config` | Funis (vários, um padrão), etapas (nome, cor, tipo andamento/fechou/não seguiu, ordem), origens |

## Banco (`supabase/migrations/20261214120000_crm_nucleo.sql`)
`crm_funis`, `crm_etapas`, `crm_origens`, `crm_contatos` (o card), `crm_eventos` (histórico), `crm_tarefas`.
- O histórico de criação, troca de etapa, troca de responsável e "virou paciente" é gravado por **trigger** (nenhuma tela esquece).
- Etapa do tipo "fechou" carimba `fechado_em`; voltar para "em andamento" limpa.
- `telefone_digitos` (coluna gerada) + `chaveTelefone()` (8 últimos dígitos): acha duplicado com/sem 9º dígito e DDI.
- Um card só por contato (sem tabela de "negócios" paralela, armadilha do CRM Solvenza).

## Aplicar migrations novas
No PC: mandar o repositório para a VPS e rodar
`ssh ... 'cd /root/sabrine-nutri && bash infra/supabase/aplicar-migracoes.sh'`
(aplica só as que faltam, cada uma numa transação, e recarrega o PostgREST).

## WhatsApp (pronto para configurar; nenhum número ligado ainda)
Dois jeitos, lado a lado, escolhidos em **CRM › Configurações › WhatsApp** (só admin):
- **QR code**: servidor Evolution PRÓPRIO da Sabrine (`/root/evolution-sabrine`, container `evolution-api-sabrine`,
  sem porta pública; banco `evolution` dentro do `supabase-db-sabrine`). Botão "Conectar por QR code" → ler no
  celular (Aparelhos conectados). Montagem: `infra/evolution/montar-evolution.sh`.
- **API oficial (Meta Cloud API)**: colar App ID, WABA ID, Phone Number ID, App Secret e token do usuário do
  sistema → "Salvar e conferir" (testa na Graph API e assina o app no WABA). A tela mostra a URL do webhook
  (`https://neuropaladar.vouti.com.br/functions/v1/wa-webhook-meta`) e o Verify Token para colar no app da Meta
  (campo `messages`). Segredos ficam em `wa_segredos` e nunca voltam ao navegador.

Tela **Conversas** (`/app/crm/conversas`): caixa única dos dois tipos, busca, não lidas, arquivar, mídia
(foto/áudio/vídeo/documento em bucket privado `wa-midia`), criar contato a partir da conversa, "Conversar" na ficha.
Número novo que escreve vira contato na 1ª etapa do funil padrão (origem WhatsApp; desligável por canal).
A 1ª mensagem do dia de cada lado entra no histórico do contato.

Funções (`supabase/functions/`): `wa-canais` (configurar), `wa-enviar` (texto), `wa-webhook-evolution`
(só aceita `?k=` secreto, chamada pela rede interna), `wa-webhook-meta` (confere `X-Hub-Signature-256` com o
App Secret). Publicar: `bash infra/supabase/publicar-funcoes.sh` na VPS.
Ainda não tem: modelos (templates) da Meta para escrever fora das 24 h, envio de mídia, follow-up agendado.
Atualização das telas por consulta a cada 4–8 s (o realtime do Supabase está desligado para economizar memória).

## Próximos módulos (ordem do inventário)
1. **WhatsApp — complementos**: modelos da Meta, envio de foto/áudio, follow-up agendado.
2. **Meta Lead Ads**: lead do anúncio cai sozinho no funil (webhook `leadgen` + sincronizar), aviso de lead novo.
3. **Consultas/agenda**: agendar a partir do card (move para "Consulta agendada"), lembrete, no-show.
4. **IA**: resumo da conversa / anamnese; depois atendimento automático.
5. Relatórios do Meta Ads, Instagram (depende de App Review), WhatsApp oficial (Cloud API).
