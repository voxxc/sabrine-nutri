# CRM da Sabrine Nutri

Escrito do zero (14/12/2026), usando o CRM Solvenza só como manual ([INVENTARIO-CRM-SOLVENZA.md](INVENTARIO-CRM-SOLVENZA.md)).

**É um sistema separado do NeuroPaladar** (decisão do Daniel, 14/12): mora em **`https://neuropaladar.vouti.com.br/crm`**,
com casca e visual próprios no padrão do CRM Solvenza (fundo creme, tinta azul-marinho, destaque cobre, Inter;
menu lateral de vidro flutuante, barra de vidro no topo) — `src/crm/CrmShell.tsx` + `src/crm/crm-tema.css` (classes `cx-*`).
O NeuroPaladar (`/app`) fica só com a terapia (bibliotecas, vídeos, acompanhamento da família) e não mostra nada do CRM.
Os dois usam o mesmo login e o mesmo banco da Sabrine; entrada do CRM em `/crm/entrar`. Endereços antigos `/crm/...`
redirecionam para `/crm/...`.

## Quem vê
- **Admin e nutricionistas** (`np_perfis.papel` admin/profissional): tudo do CRM.
- **Só admin:** configurações (funis, etapas, origens) e apagar contato de vez.
- **Família e equipe de conteúdo:** não veem nada do CRM (RLS com `crm_pode()`; conferido).

## Menu (igual ao CRM Solvenza, mesmos ícones lucide 0.575)
- **Geral:** Dashboard (`/crm`), Pipelines (`/crm/pipelines`), Contatos, Conversas (WhatsApp: QR + oficial),
  WhatsApp Meta (Conversas · Campanhas/Disparos · Configurações com os modelos aprovados),
  Instagram Chat (Conversas · Notificações · Painel · Configurações · Info).
- **Admin:** Meta Ads (Visão geral das campanhas + Leads), Google Ads (aguarda conta), Configurações (abas sublinhadas:
  IA & Transcrição, Uso da API, Kanban, Integrações, Equipe, Resend / E-mail, Segurança).
- Fora (não se aplicam à Sabrine): Sofia, Reuniões, Tools, Vouti, Hub, Casos. Tarefas seguem acessíveis pelo Dashboard e pela ficha.
- Instagram: webhook `wa-webhook-instagram` (objeto Instagram, campo messages); responde até 24 h, depois até 7 dias com HUMAN_AGENT.
- Meta Ads: a conexão do Lead Ads ganhou a conta de anúncios (act_…); relatório por `meta-leads` › `ads_resumo`.

## O que já existe (núcleo)
| Tela | Rota | O que faz |
|---|---|---|
| Funil | `/crm` | Kanban por etapa; arrastar muda a etapa na hora; resumo (em andamento, novos 30 dias, fechados no mês, conversão); busca; "Meus" |
| Contatos | `/crm/contatos` | Lista com busca, filtro por etapa/origem, arquivados, exportar planilha (CSV com `;`, abre no Excel) |
| Ficha | `/crm/contatos/:id` | Dados do responsável e da criança, etapa, responsável, valores, histórico (nota/ligação/WhatsApp/e-mail/consulta), tarefas, botão WhatsApp/Ligar, **Virar paciente** (cria a criança no NeuroPaladar e liga os dois) |
| Tarefas | `/crm/tarefas` | Minhas/da equipe, abertas/concluídas, prazo editável, atrasadas em destaque (o botão do início mostra quantas) |
| Configurações | `/crm/config` | Funis (vários, um padrão), etapas (nome, cor, tipo andamento/fechou/não seguiu, ordem), origens |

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

Tela **Conversas** (`/crm/conversas`): caixa única dos dois tipos, busca, não lidas, arquivar, mídia
(foto/áudio/vídeo/documento em bucket privado `wa-midia`), criar contato a partir da conversa, "Conversar" na ficha.
Número novo que escreve vira contato na 1ª etapa do funil padrão (origem WhatsApp; desligável por canal).
A 1ª mensagem do dia de cada lado entra no histórico do contato.

Funções (`supabase/functions/`): `wa-canais` (configurar), `wa-enviar` (texto), `wa-webhook-evolution`
(só aceita `?k=` secreto, chamada pela rede interna), `wa-webhook-meta` (confere `X-Hub-Signature-256` com o
App Secret). Publicar: `bash infra/supabase/publicar-funcoes.sh` na VPS.
Ainda não tem: modelos (templates) da Meta para escrever fora das 24 h, envio de mídia, follow-up agendado.
Atualização das telas por consulta a cada 4–8 s (o realtime do Supabase está desligado para economizar memória).

## Lead Ads da Meta (pronto para configurar; nenhuma Página ligada ainda)
Em **CRM › Configurações › Anúncios da Meta** (admin): ID da Página, App ID, App Secret e token do usuário do
sistema (`leads_retrieval`, `pages_show_list`, `pages_read_engagement`, `pages_manage_metadata`, `pages_manage_ads`,
`ads_read`), mais funil/etapa/responsável de destino. "Salvar e conferir" pega o token da Página e assina o app no
campo `leadgen`. No app da Meta › Webhooks › objeto **Page** › campo **leadgen**: URL
`https://neuropaladar.vouti.com.br/functions/v1/meta-leads-webhook` + Verify token da conexão.
- Lead chega → `meta_leads` (uma vez só por leadgen_id) → contato novo no funil (origem "Anúncio (Meta)", respostas do
  formulário na queixa) ou, se o telefone/e-mail já existe, evento "Preencheu de novo" no contato → tarefa "Responder
  lead" com prazo de 1 h (desligável).
- Aviso que não deu para ler (token vencido etc.) fica guardado com o erro; "Sincronizar" lê de novo.
- **Sincronizar** busca os leads dos últimos 30 dias de todos os formulários da Página (garantia contra aviso perdido).
- **Gerar lead de teste** mostra o caminho inteiro sem anúncio de verdade (marcado como teste; apagar o contato depois).
- Tela **Leads** (`/crm/leads`): lista com respostas, campanha, se virou contato novo; resumo de 7 dias.
- Funções: `meta-leads` (configurar, sincronizar, teste) e `meta-leads-webhook` (confere `X-Hub-Signature-256`).
- Pedir à Meta o **Advanced Access** de `leads_retrieval`/`ads_read` cedo (app em modo de desenvolvimento só vê leads
  de quem tem papel no app).

## Próximos módulos (ordem do inventário)
1. **WhatsApp — complementos**: modelos da Meta, envio de foto/áudio, follow-up agendado.
2. **Aviso de lead novo por WhatsApp** para a equipe (quando houver número conectado).
3. **Consultas/agenda**: agendar a partir do card (move para "Consulta agendada"), lembrete, no-show.
4. **IA**: resumo da conversa / anamnese; depois atendimento automático.
5. Relatórios do Meta Ads e Instagram (depende de App Review).
