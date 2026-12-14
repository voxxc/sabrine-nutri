# Inventário do CRM Solvenza — manual para a reescrita (CRM Sabrine Nutri)

> Levantado em **14/12/2026**, somente leitura, no servidor da Solvenza (`/opt/crm-app`, branch de produção
> `eject-lovable`, último commit `f75ca18`, 1.373 commits). Nenhum arquivo, banco ou container foi alterado.
> Nenhum valor de segredo foi lido — só nomes de variáveis. Nenhum dado de cliente foi copiado.
>
> Objetivo: servir de mapa para reescrever **do zero e limpo** um CRM para a Sabrine (terapia alimentar
> infantil): contatos/leads, kanban de negócios, tarefas, equipe, WhatsApp, Meta Ads/Lead Ads, Instagram,
> IA e reuniões. Não é para copiar o código — é para saber **o que existe, o que vale e onde estão as armadilhas**.

---

## 1. Visão geral da arquitetura

### 1.1 Stack e execução
- **Front + SSR:** TanStack Start + React 19 + TypeScript + Tailwind v4 + shadcn/ui. Rotas file-based em
  `src/routes/` (protegidas em `src/routes/_authenticated/`, 76 arquivos); telas em `src/pages/` (61 telas).
- O layout protegido (`src/routes/_authenticated/route.tsx`) roda com `ssr: false` e espera o cache do
  react-query restaurado do IndexedDB (`src/lib/query-persist.ts`) antes de montar → telas "nascem" com dados.
- **Backend:** Supabase **self-hosted** na VPS (Postgres + Auth + Storage + Realtime + Edge Functions),
  exposto em `https://crm.gruposolvenza.com.br/supabase` (nginx → kong). Runtime do SSR: PM2 (`crm-ssr`).
- Nasceu como projeto **Lovable** (schema-base do "FlowCRM"), foi "ejetado" para a VPS. Restos da Lovable
  continuam no código (ver §6).
- Deploy: `deploy/deploy-local.sh` (build no PC, envia, testa na porta 3099, troca/rollback);
  edge functions com `deploy/deploy-edge.sh <funcao>` (copia para `/opt/supabase-app/volumes/functions/`).

### 1.2 Autenticação
- Supabase Auth: e-mail+senha (`signInWithPassword`/`signUp`), **Google OAuth** (`signInWithOAuth`) e
  "esqueci a senha" (`resetPasswordForEmail`) — `src/pages/LoginPage.tsx`, `src/routes/login.tsx`,
  `src/routes/reset-password.tsx`. Contexto em `src/contexts/AuthContext.tsx` (inclui **"Entrar como"/impersonação**
  de admin: `src/components/layout/EntrarComoMenu.tsx`, `ImpersonationBar.tsx`).
- Trigger `handle_new_user` (em `auth.users`) cria `profiles`; quando o e-mail é confirmado
  (`handle_user_email_confirmed`) chama `link_user_to_org(user_id, email)`:
  1. se houver **convite** (`invitations`) pendente para o e-mail → entra na org do convite com o papel do convite;
  2. senão, se `is_allowed_org_email(email)` (hoje: domínio **`@gruposolvenza.com.br`** apenas — migration
     `20261101191000_allowed_org_email_sem_gmail_antigo.sql`) → entra na **primeira org** (`member`), ou cria a org
     "Minha Empresa" como `owner` se não houver nenhuma;
  3. senão fica **sem org** ("Aguardando liberação" na tela Equipe) até um admin liberar (`team-admin` › `grant`).
  Arquivos: `supabase/migrations/20260731173732_*.sql`, `20260808000000_selfhost_reconcile_functions.sql`.
- Para a Sabrine: trocar a regra de domínio por **convite explícito** (ou lista de e-mails) — o domínio fixo é
  amarrado à Solvenza.

### 1.3 Multi-org (`org_id`) e RLS
- Praticamente toda tabela tem `org_id` e RLS. Helpers SQL usados dentro das policies:
  `user_belongs_to_org(uid, org)`, `has_role(uid, org, role)`, `get_user_org_id(uid)` — **não revogar EXECUTE de
  `authenticated`** (já derrubou o sistema, ver `CONTEXTO-PROJETO.md` §6).
- Há helpers mais novos para multi-org real: `rls_minhas_orgs`, `rls_orgs_lista`, `rls_orgs_papel`,
  `org_lista_inclui` (listas de liberação por org em `organizations.settings`), `rls_minhas_instancias`,
  `can_access_conversation(_row)`, `conversa_de_sdr`, `conversa_do_comercial`, `usuario_comercial`,
  `contato_em_pipeline_liberada`, `activity_visivel`. Na prática a Solvenza opera com **uma org** e muitos
  recortes por papel/segmento/pipeline — boa parte da complexidade de RLS vem daí.
- `org_secrets` (key/value por org, sem acesso de usuários, só service_role) guarda chaves de IA, Resend,
  Google Ads etc. `meta_connection_secrets` guarda App Secret/token da Meta. Ambos write-only na UI.

### 1.4 Papéis
- Enum `app_role`: `owner` (rótulo "Dev"), `admin`, `member`, `sdr` ("Comercial SDR"), `closer`
  ("Comercial Closer"), `gestor_trafego`, `atendente` (`src/hooks/useRole.ts`). Papel **único** por usuário/org
  em `user_roles` (o `team-admin` substitui).
- O menu (`src/components/layout/AppSidebar.tsx`) muda por papel: "Geral" (admin), "Atendimento" (sdr/closer),
  "Gestor de Tráfego" (Meta Ads + conversas só leitura), "Admin" (Meta Ads, Google Ads, Configurações, Notas).
  Também há flags por usuário/hook: `useSomenteSofia`, `useCanaisPessoal`, `useCarga`, `podePlanejador`.

### 1.5 Server functions × Edge functions
- **Server functions** (`createServerFn`, arquivos `src/lib/*.functions.ts` + lógica em `*.server.ts`) rodam no
  worker SSR com o JWT do usuário (middleware `src/integrations/supabase/auth-middleware.ts`); para privilégio
  usam `client.server.ts` (service role). Variáveis do SSR: `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`,
  `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_PUBLIC_URL`, `GA4_PROPERTY_ID`, `GA4_SA_JSON`/`GA4_SA_CLIENT_EMAIL`/
  `GA4_SA_PRIVATE_KEY`; no browser `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`.
- **Regra herdada:** webhooks e qualquer coisa que precise de service role ou rode por cron = **Edge Function**
  (`supabase/functions/`, 27 funções). Crons ficam no crontab da VPS (`/opt/backups/*.sh`, chamam
  `http://localhost:8000/functions/v1/...` com Bearer service_role): meta-sync, meta-daily-reconcile,
  meta-aquecer, meta-cota, meta-midia, lead-alerts, pipeline-ai (15 s), scheduled-messages, planejador-lembretes,
  probono-notify, google-ads-sync, remux-recordings.
- Server functions existentes (por arquivo):
  `meta.functions` (listMetaConnections, saveMetaConnection, testMetaConnection, deleteMetaConnection,
  getMetaAdInsights, getMetaOrganicInsights, listMetaLeads, listMetaLeadDetails, getMetaCreative,
  getCampaignCreative, listCampaignAds, createMetaConversation, listMetaTemplates, createMetaTemplate) ·
  `whatsapp.functions` (sendWhatsappMessage, getContactConversation, createEvolutionConversation) ·
  `transcription.functions` (transcribeChunk, summarizeTranscription, analyzeCoaching, analyzeReuniaoInicial) ·
  `ai-settings.functions` · `ai-usage.functions` (getApiBalances, getApiUsage) · `team.functions` ·
  `instagram-panel.functions` · `meta-ad-analise.functions` · `ga4.functions` · `city-intel.functions` ·
  `insight-clientes.functions` · `solvia.functions` / `sofia-ask.functions` / `sofia-daily.functions` ·
  `acordo-retornos.functions` · `casos-ia.functions` · `vouti-*.functions` / `vouti2fa.functions`.

### 1.6 IA
- O `CONTEXTO-PROJETO.md` ainda diz "IA via gateway Lovable (`ai.gateway.lovable.dev`, `LOVABLE_API_KEY`)",
  mas **o código atual chama os provedores direto**: Gemini (`generativelanguage.googleapis.com`), OpenAI,
  DeepSeek (`api.deepseek.com`, motor do atendimento automático e da IA da pipeline), Deepgram (STT,
  streaming com token temporário), ElevenLabs (só teste de chave). O gateway Lovable sobrou só como fallback
  comentado em `src/lib/transcription.server.ts` (~linha 318).
- Config por org em `ai_settings` (provedor/modelo de STT, insights, Sofia) + chaves em `org_secrets`, tela
  `/settings/ia`, edge `ai-settings`. Custos registrados em `ai_usage_log` (tela `/settings/api-usage`).
- Roteador de provedores: `src/lib/transcription.server.ts` (`transcribeWithProvider`, `analyzeWithProvider`,
  `testProviderKey`).

---

## 2. As 76 rotas (`src/routes/_authenticated/`)

Legenda da sugestão: **VEM** = núcleo da v1 · **DEPOIS** = módulo posterior · **NÃO** = não vem.
"Tabelas"/"Funções" foram extraídas do arquivo da rota + componentes importados até 2 níveis
(EF = edge function, SF = server function, RPC = função SQL).

### 2.1 Núcleo / layout

| Rota (arquivo) | O que faz | Tabelas | Funções | Sugestão |
|---|---|---|---|---|
| `route.tsx` (`/_authenticated`) | Layout protegido (AppLayout, sidebar, header, sino, chat da Sofia flutuante) | notifications, organizations, whatsapp_instances, whatsapp_instance_users, whatsapp_conversations/messages, planejador_lembretes, vouti_vinculos, acordo_agent_config | RPC acordo_can_manage, vouti_alternar_menu; SF askSofiaDaily, perguntarAcordo, registrarErroVouti | VEM (só layout + sino; sem Vouti/Acordo) |
| `dashboard.tsx` | Dashboard comercial: KPIs, funil Lead→Reunião→Negócio, origem dos leads, Meta/Google Ads, ranking de criativos (1.797 linhas num só arquivo) | contacts, deals, meetings, meta_leads, meta_campaigns, meta_daily_metrics, google_ads_*, site_leads, kanban_columns, pipelines, transcriptions, partners, referrers… | EF meta-ads; SF getMetaCreative, gerarAnaliseAnuncio, analyzeCoaching | VEM (reescrever enxuto: funil + origem + Meta) |
| `profile.tsx` | Perfil do usuário: nome, foto, tema/cores, preferências | profiles, storage `avatars` | — | VEM |
| `notas.tsx` | "Notas da versão" (changelog interno) | changelog_entries | — | NÃO (útil só como ideia) |
| `teste.tsx` | Laboratório do Live Coach (admin) | coaching_templates, test_conversations | SF analyzeCoaching | NÃO |

### 2.2 Contatos, kanban, negócios, tarefas

| Rota | O que faz | Tabelas | Funções | Sugestão |
|---|---|---|---|---|
| `contacts.tsx` (`/contacts`, menu "Pipelines") | **Kanban principal**: contatos por coluna (`kanban_columns.status`) e por pipeline/dono; abre o `ContactDrawer` (visão geral, formulário do Lead Ads, chat, atividades, negócios, notas, ligação) | contacts, kanban_columns, pipelines, pipeline_stages, contact_stage_events, contact_origin_events, meta_leads, site_leads, meetings, activities, whatsapp_*, partners, referrers, pipeline_ai_* | RPC ensure_contact_conversation(_on_instance), localizacao_por_contato, ligacoes_por_contato_usuario; EF pipeline-ai; SF getMetaCreative, abrirDocPat | VEM (é o coração; tirar PAT/casos) |
| `contacts-list.tsx` | Diretório/lista de contatos com busca e ficha | contacts, companies, deals, meta_leads, site_leads, meetings… | SF getMetaCreative, abrirDocPat | VEM |
| `companies.tsx` | Empresas (CRUD) — legado FlowCRM, fora do menu | companies, contacts, deals | — | NÃO (paciente infantil não tem "empresa") |
| `deals.tsx` | Negócios em kanban por `pipeline_stages` — legado FlowCRM, fora do menu (o kanban real é o de contatos) | deals, pipeline_stages, pipelines, contacts | — | VEM DEPOIS (decidir: 1 kanban só, ver §6) |
| `deals.$id.tsx` | Detalhe de um negócio | deals, activities, contacts | — | DEPOIS (junto com deals) |
| `activities.tsx` | Registro de atividades (ligação, e-mail, reunião, nota, tarefa) — fora do menu | activities | — | VEM (como "histórico" na ficha) |
| `tasks.tsx` | Tarefas (activities type=task) — legado, fora do menu | activities, contacts, deals | — | NÃO (substituída por tools/tarefas) |
| `tools.tsx` | Layout com abas Lembretes / Tarefas / Follow-ups | — | — | VEM |
| `tools.index.tsx` | Redireciona para `/tools/lembretes` | — | — | VEM |
| `tools.lembretes.tsx` | Lembretes pessoais (com recorrência) ligados a contato/conversa | reminders, contacts, whatsapp_* | RPC ensure_contact_conversation* | VEM |
| `tools.tarefas.tsx` | Tarefas da equipe (atribuir a alguém, prazo, notificação) | activities, notifications, user_roles | — | VEM |
| `tools.follow-ups.tsx` | Mensagens de WhatsApp agendadas por contato | scheduled_messages, whatsapp_* | RPC ensure_contact_conversation*; (cron send-scheduled-messages) | VEM |
| `reactivation.tsx` | Campanhas de reativação de inativos (cadastro) | reactivation_campaigns, contacts | — | DEPOIS (substituída na prática pela IA da pipeline) |
| `settings.kanban.tsx` | Editar colunas do kanban por pipeline (arrastar, cor, rótulo, "estágio de reunião") | kanban_columns | RPC save_pipeline_kanban_columns | VEM |

### 2.3 Conversas (WhatsApp Evolution, WhatsApp Meta, Instagram)

| Rota | O que faz | Tabelas | Funções | Sugestão |
|---|---|---|---|---|
| `whatsapp.tsx` | Layout (só `<Outlet/>`) de Conversas | — | — | VEM |
| `whatsapp.index.tsx` | Inbox geral (todas as instâncias), estilo WhatsApp Web | whatsapp_conversations, whatsapp_messages, whatsapp_instances, conversation_transfers, scheduled_messages, contacts… | EF whatsapp-send, evolution-manager; RPC assign_conversation, ids_comercial, find_contact_by_phone; SF createEvolutionConversation, createMetaConversation, listMetaTemplates | VEM |
| `whatsapp.$instanceId.tsx` | Inbox isolada por número (instância) | idem | idem | VEM |
| `whatsapp-meta.index.tsx` | Inbox do número oficial (Cloud API) — mesma inbox filtrada por provider=meta | whatsapp_* | EF evolution-manager; RPC assign_conversation | DEPOIS (v1 com Evolution; Cloud API depois) |
| `whatsapp-meta.config.tsx` | Lista/cria **modelos (templates)** do WABA | — | SF listMetaTemplates, createMetaTemplate | DEPOIS |
| `whatsapp-meta.broadcasts.tsx` | Placeholder "Campanhas/Disparos" (vazio) | — | — | DEPOIS |
| `instagram-chat.index.tsx` | DMs do Instagram (inbox reaproveitada, provider=instagram) | whatsapp_conversations/messages | EF evolution-manager | VEM DEPOIS (importante p/ nutri, mas depende de App Review) |
| `instagram-chat.notificacoes.tsx` | Menções em story, reações, compartilhamentos (is_notification) | whatsapp_messages | — | DEPOIS |
| `instagram-chat.painel.tsx` | Métricas da conta IG (alcance, seguidores, posts) + resumo por IA | instagram_ai_summaries | SF getInstagramPanel, gerarResumoInstagram | DEPOIS |
| `instagram-chat.config.tsx` | Checklist de conexão do IG (texto fixo com @agrolemeconsultoria) | whatsapp_conversations | — | DEPOIS (reescrever genérico) |
| `instagram-chat.info.tsx` | Página explicativa: janela de 24 h, Human Agent 7 dias, regras da API | — | — | DEPOIS (bom conteúdo de referência) |

### 2.4 Sofia (assistente IA em grupos/WhatsApp interno)

| Rota | O que faz | Tabelas | Funções | Sugestão |
|---|---|---|---|---|
| `solvia.index.tsx` | Inbox do número dedicado da "Sofia" (instância `sofia_<org>`, lê grupos) | whatsapp_* | EF evolution-manager | DEPOIS (só se quiser assistente interna) |
| `solvia.central.tsx` | Chat com a Sofia (perguntas sobre conversas/memória, RAG) | sofia_sessions, sofia_session_messages | SF askSolvia, searchSofia | DEPOIS |
| `solvia.config.tsx` | Conectar o número da Sofia, grupos, responsáveis, **Avisos de leads** por WhatsApp, confirmação pós-reunião | lead_alert_*, meeting_checks, whatsapp_group_config/managers, sofia_* | EF evolution-manager, lead-alerts, ai-settings | DEPOIS (o "aviso de lead novo por WhatsApp" é útil; o resto não) |

### 2.5 Reuniões e transcrição / Live Coach

| Rota | O que faz | Tabelas | Funções | Sugestão |
|---|---|---|---|---|
| `meetings.tsx` | Agenda de reuniões (agendar p/ closer, reagendar, no-show, documentos/pastas da reunião) | meetings, meeting_documents, meeting_doc_folders, meeting_deletions, contacts… | RPC reschedule_meeting; SF summarizeTranscription; (EF meeting-notify) | VEM (vira "consultas/sessões") |
| `reuniao.tsx` | Sala de vídeo (iframe "Solvenza Call") + Live Coach; visual por marca Agroleme/Solvenza | transcriptions, transcription_chunks, coaching_templates, insight_clientes, jurisprudencias | SF analyzeCoaching, getCityNews/Agro | DEPOIS (sem marca/agro/jurisprudência) |
| `reuniao-inicial.$id.tsx` | Relatório estruturado da reunião inicial (IA) com player | transcriptions, transcription_chunks | SF analyzeReuniaoInicial | DEPOIS (vira "anamnese" gerada por IA) |
| `transcribe.tsx` | Ligação/reunião com transcrição ao vivo + coaching | idem reuniao | SF analyzeCoaching, getCityNews | DEPOIS |
| `transcriptions.index.tsx` | Histórico de transcrições | transcriptions | SF summarizeTranscription | DEPOIS |
| `transcriptions.$id.tsx` | Detalhe (texto, resumo, coaching, gravação) | transcriptions, transcription_chunks | EF finalize-recording | DEPOIS |
| `coaching-templates.tsx` | Modelos de coaching (checklist + prompt) | coaching_templates | — | DEPOIS |
| `insights.tsx` | Base de "clientes de referência" por cidade + jurisprudências (prova social) | insight_clientes, jurisprudencias | SF importInsightClients | NÃO (agro/jurídico) |

### 2.6 Marketing (Meta Ads, Google Ads, GA4)

| Rota | O que faz | Tabelas | Funções | Sugestão |
|---|---|---|---|---|
| `meta-ads.tsx` | Layout + filtros (conta, período, campanha) do Meta Ads | organizations | EF meta-ads | DEPOIS |
| `meta-ads.index.tsx` | Visão geral: funil Atenção→Interesse→Ação→Negócio, custo por lead, resultado por campanha | organizations | EF meta-ads (overview, costPerLead, leadOutcomes) | DEPOIS (prioridade alta do módulo) |
| `meta-ads.campaigns.tsx` | Campanhas/anúncios, pausar/ativar, análise por IA | meta_ad_analyses | EF meta-ads (setCampaignStatus, analyzeCampaigns); SF listCampaignAds | DEPOIS |
| `meta-ads.creatives.tsx` | Ranking de criativos com mídia local + leads/reuniões gerados | meta_ad_analyses, meta_ad_creative_vision, meta_leads… | EF meta-ads (creativeRanking, adPreview); SF gerarAnaliseAnuncio | DEPOIS |
| `meta-ads.audiences.tsx` | Quebras por idade/gênero/região/horário | — | EF meta-ads (breakdowns, bestTimes) | DEPOIS |
| `meta-ads.analysis.tsx` | Análise profunda por IA (histórico) | meta_ad_analyses | EF meta-ads (deepAnalysis) | DEPOIS |
| `meta-ads.leads.tsx` | Leads do Lead Ads (respostas dos formulários) + botão Sincronizar | meta_leads, meta_campaigns | EF meta-leads-sync | **VEM** (Lead Ads é núcleo para captação) |
| `meta-ads.gtm.tsx` | Analytics do site via GA4 (service account) | — | SF getGa4Metrics | DEPOIS |
| `leads.tsx` | Redireciona para `/meta-ads/leads` | — | — | NÃO (redirect legado) |
| `settings.meta-ads.tsx` | KPIs de Ads (fase 2 antiga; superada por /meta-ads) | organizations | SF getMetaAdInsights | NÃO (duplicada) |
| `settings.meta-insights.tsx` | Insights orgânicos Página/Instagram | — | SF getMetaOrganicInsights | DEPOIS (ou fundir no painel IG) |
| `google-ads.tsx` | Google Ads (dados do sync, segmentos AGRO/EMP) | google_ads_campaigns, site_leads | EF google-ads-oauth | DEPOIS (opcional) |
| `gestor.tsx` | Redirect externo para `app.gruposolvenza.com.br/gestor` (Hub) | — | — | NÃO (Solvenza) |

### 2.7 Configurações / equipe

| Rota | O que faz | Tabelas | Funções | Sugestão |
|---|---|---|---|---|
| `settings.tsx` | Layout com abas (IA, Uso da API, Kanban, Integrações, Equipe, Resend, Segurança) | — | — | VEM |
| `settings.index.tsx` | Redirect para `/settings/ia` | — | — | VEM |
| `settings.ia.tsx` | Provedores/modelos de IA e STT, chaves (write-only, "Testar"), insights ao vivo | ai_settings, coaching_templates | EF ai-settings | VEM (simplificado: 1 provedor) |
| `settings.api-usage.tsx` | Gasto de IA por provedor/modelo + saldos | (ai_usage_log via SF) | SF getApiUsage, getApiBalances | DEPOIS |
| `settings.integrations.tsx` | **Conexões Meta** (multi-conta: App ID/Secret/token/IDs), URLs de webhook, Google Ads, API da Vouti | (meta_connections via SF) | SF save/test/list/deleteMetaConnection, listMetaLeads; SF getVoutiApi | VEM (sem Vouti) |
| `settings.team.tsx` | Equipe: usuários, papéis, convites, times, vincular números de WhatsApp, agente IA por número (2.951 linhas) | profiles, user_roles, invitations, teams, team_members, whatsapp_instance_users, ai_agent_instance, pipelines, kanban_columns | EF team-admin, evolution-manager | VEM (quebrar em telas menores) |
| `settings.resend.tsx` | Chave/remetente do Resend + e-mail de teste | (org_secrets) | EF resend-settings | DEPOIS |
| `settings.security.tsx` | Placeholder "Em breve" | — | — | NÃO |
| `team.tsx` | Redirect para `/settings/team` | — | — | NÃO (redirect legado) |

### 2.8 E-mail (legado FlowCRM)

| Rota | O que faz | Tabelas | Funções | Sugestão |
|---|---|---|---|---|
| `inbox.tsx` | "Caixa de entrada" de e-mails (sem integração real de envio/recebimento) | emails, email_templates, contacts, deals | EF **ai-email (não existe)** | NÃO (morta) |
| `email-templates.tsx` | Modelos de e-mail | email_templates | — | DEPOIS (se houver e-mail marketing) |
| `email-sequences.tsx` | Sequências de e-mail (cadência) — sem worker de envio | email_sequences, _steps, _enrollments | — | NÃO (não tem motor) |

### 2.9 Agenda / Planejador / Vouti

| Rota | O que faz | Tabelas | Funções | Sugestão |
|---|---|---|---|---|
| `agenda.tsx` | Calendário com prazos/tarefas da Vouti (vínculo) + tarefas do Planejador | planejador_tasks…, contacts | SF voutiMeuPlanejador, voutiSessao | NÃO (amarrado à Vouti; fazer agenda própria a partir de meetings+tarefas) |
| `planejador.tsx` | "Planejador 2" (kanban de tarefas estilo Trello com etapas, etiquetas, chat, arquivos) — **DESLIGADO desde 10/12/2026** (`docs/PLANEJADOR-2.md`) | planejador_* (13 tabelas), cases, acordo_fichas | RPC planejador_reordenar, planejador_buscar_digitos; SF vouti-planejador | NÃO (ideia reaproveitável para tarefas DEPOIS) |
| `vouti-config.tsx` | Vínculo do login CRM ↔ usuário da Vouti | vouti_vinculos | SF get/salvarVoutiVinculo | NÃO |

### 2.10 Jurídico / Solvenza-específico (tudo NÃO VEM)

| Rota | O que faz | Tabelas | Funções | Sugestão |
|---|---|---|---|---|
| `casos.tsx` | "P.A.T · Tribunais": quadro de processos capturados nos tribunais, leitura da petição por IA, envio ao pipeline | cases, case_documents, case_ingest_tokens, casos_aviso_*, casosext_* | EF lead-alerts; SF lerPeticaoInicial, enviarCasoParaPipeline | NÃO |
| `casos-banco.tsx` | Banco de casos (documentos, relatórios da extensão) | cases, case_documents, casosext_* | RPC casos_docs_contagem | NÃO |
| `casos-remoto.tsx` | Controle remoto da extensão CasosExt (Chrome no tribunal) | cases, casosext_cnpjs/comandos/sessoes | — | NÃO |
| `casos-remoto-config.tsx` | Regras da busca automática + 2FA da Vouti | casosext_regras | SF get/salvarVouti2fa | NÃO |
| `fila-consultor.tsx` | Fila de casos para o consultor | cases, case_documents | — | NÃO |
| `acordo-agentico.tsx` | Agente de acordos (setor de acordos de dívida): fichas, rascunhos, retornos | acordo_* | RPC acordo_can_manage; SF analisarRetornos | NÃO |
| `acordo-retornos.tsx` | Redirect para a aba do Acordo Agêntico | — | — | NÃO |

**Conferência:** 5 (núcleo) + 14 (contatos/tarefas) + 11 (conversas) + 3 (Sofia) + 8 (reuniões) + 13 (marketing)
+ 9 (config) + 3 (e-mail) + 3 (agenda/Vouti) + 7 (jurídico) = **76 arquivos**.

Rotas públicas fora de `_authenticated`: `index.tsx`, `login.tsx`, `login1.tsx` (variante antiga), `reset-password.tsx`,
`privacidade.tsx` (política de privacidade — **necessária para o App Review da Meta**), `sitemap[.]xml.ts`.

---

## 3. Tabelas do banco por módulo

**Fonte e confiabilidade.** `src/integrations/supabase/types.ts` está **desatualizado** (78 tabelas; o código usa
~150). O schema abaixo combina `types.ts` + leitura de todas as 213 migrations (as mais recentes prevalecem).
Atenção: várias tabelas usadas pelo código **não aparecem em nenhuma migration** (foram criadas direto no banco):
`acordo_fichas`, `acordo_ficha_links`, `acordo_agent_drafts`, `sofia_chunks`, `sofia_events`, `sofia_daily_logs`,
`sofia_message_analysis`, `sofia_message_processing`, `whatsapp_group_config`, `whatsapp_group_managers`,
`ibge_city_cache`; e `reminders`/`probono_submissions` só têm `ALTER` nas migrations. Ou seja, **as migrations não
reconstroem o banco** — para a Sabrine, escrever migrations novas do zero.
Tabelas como `deadlines`, `processos_oab`, `tenants`, `projects`, `publicacoes` aparecem no código mas pertencem ao
Supabase **da Vouti** (lidas via `vouti-*.functions`), não a este banco.

### 3.1 Núcleo (org, usuários, permissões)
| Tabela | Para que serve | Colunas principais |
|---|---|---|
| organizations | Org/tenant | id, name, slug, plan, settings (jsonb: listas de liberação, timezone, moeda) |
| profiles | Perfil do usuário (1:1 auth.users) | id, org_id, email, name, avatar_url, title, timezone, theme/ui_style/theme_*, ocultar_valores, whatsapp_phone (citada nas edges), onboarding_* |
| user_roles | Papel do usuário na org | user_id, org_id, role (app_role) |
| invitations | Convites/pré-aprovação por e-mail | org_id, email, role, invited_by, accepted_at |
| teams / team_members | Times (com hierarquia parent_id) | teams: name, parent_id · team_members: team_id, user_id |
| org_secrets | Segredos por org (service role) | org_id, key_name, key_value |
| notifications | Sino | org_id, user_id, type, title, body, contact_id, conversation_id, planejador_task_id, read_at |
| audit_logs | Auditoria | entity_type, entity_id, action, old_values, new_values, user_id |

### 3.2 CRM (contatos, kanban, negócios, tarefas)
| Tabela | Para que serve | Colunas principais |
|---|---|---|
| contacts | **Lead/contato e o card do kanban** | first_name, last_name, email, phone, city, status (= chave da coluna), pipeline_id, owner_id, board_position, segment, referrer_id, partner_id, deal_value, deal_note, closed_value, closed_at, proposal_at, meeting_stage, meeting_closer_ids, notes, opted_out_at, origem_manual/_alterada_*, (+ legado: company_id, lead_score, title, linkedin_url; jurídico: debt_value, pat_dados, ramos) |
| pipelines | Funis | name, owner_id, is_default, is_meetings, segment, sort_order, archived, sdr_shared, sdr_only_scheduled, viewer_ids, leitura_ids, entrada_privada, is_teste |
| kanban_columns | Colunas do kanban por pipeline | org_id, pipeline_id, status (chave), label, color, position, meeting_stage |
| contact_stage_events | Histórico de mudança de coluna | contact_id, column_key, column_label, event_date, created_by |
| contact_origin_events | Histórico de troca de origem | contact_id, de, para, referrer_id, partner_id, changed_by |
| contacts_owner_transfer_log | Troca de dono do card | contact_id, pipeline_id, from_owner, to_owner, motivo |
| referrers / partners | Indicadores e parceiros (origem) | name |
| deals / pipeline_stages | Negócios (modelo FlowCRM, pouco usado) | deals: title, value, stage_id, contact_id, owner_id, status (open/won/lost), close_date, loss_reason · pipeline_stages: pipeline_id, name, order, color, win_probability |
| activities | Atividades/tarefas | type (call/email/meeting/note/task), title, body, contact_id, deal_id, user_id, due_date, completed_at |
| reminders | Lembretes (com recorrência) | series_id, repeat_freq, repeat_interval, repeat_count (+ colunas criadas fora das migrations) |
| scheduled_messages | Follow-up agendado (WhatsApp) | conversation_id, contact_id, body, send_at, status, error, sent_at |
| reactivation_campaigns | Reativação de inativos | name, inactive_days, message, handoff_prompt, is_active |
| site_leads / webhook_lead_sources | Leads de landing pages externas + tokens de origem | site_leads: contact_id, source_id, pipeline_id, payload · sources: name, token, segment, default_campaign, lead_count |
| lead_campaign | Campanha/UTM de cada lead | contact_id, meta_lead_id, campaign_id, campaign_name, utm_* |
| Sem uso no código (legado FlowCRM) | — | tags, contact_tags, deal_tags, custom_field_definitions, segments, lead_scoring_rules, lead_score_history, loss_reasons, sales_goals, risk_rules, role_permissions, automations, automation_logs, webhooks, api_keys, onboarding_progress, notification_preferences, tracking_events, integration_configs |

### 3.3 Reuniões
| Tabela | Para que serve | Colunas principais |
|---|---|---|
| meetings | Reunião agendada | contact_id, scheduled_at, scheduled_by, closer_ids (closer_id legado), status, title, reason, message, rescheduled_from/_by, no_show_devolver, livre, held_with |
| meeting_documents / meeting_doc_folders | Arquivos da reunião (com pastas) | meeting_id, file_name, media_url, mime, folder_id |
| meeting_deletions | Log de reuniões apagadas | meeting_id, dados, deleted_by |
| meeting_checks | Confirmação pós-reunião por WhatsApp ("aconteceu? 1/2/3") | meeting_id, user_id, phone, status, answer, reminders, code |

### 3.4 WhatsApp / Instagram (canal unificado)
| Tabela | Para que serve | Colunas principais |
|---|---|---|
| whatsapp_instances | Números conectados (Evolution ou Meta) | instance_name, display_name, provider_type, server_url, status, phone_number, qrcode_base64, user_id (dono), is_default, meta_connection_id, meta_phone_number_id, nav_label, down_since, contatos_separados |
| whatsapp_instance_users | Usuários vinculados a um número compartilhado | instance_id, user_id, vinculado, assinatura, assinatura_ativa, nav_label |
| whatsapp_conversations | Conversa (WhatsApp Evolution, WhatsApp Meta e **Instagram** — campo `provider`) | phone_number, contact_id, deal_id, instance_id, meta_connection_id, wa_phone_number_id, assigned_to, mode (manual/ai), status, unread_count, last_message(_at), last_inbound_at, is_group, avatar_url, tags, fixada/arquivada/silenciada/favorita/bloqueada/apagada |
| whatsapp_messages | Mensagens | conversation_id, direction, type, content, caption, media_url, media_mime, media_text (transcrição), status, wa_message_id, evolution_id, quoted_msg_id, is_ai, is_notification, sender_name, sent_by, metadata, deleted_at |
| conversation_transfers | Transferência de conversa entre usuários/números | conversation_id, from_user_id, to_user_id, to_instance_id |
| ai_agent_instance | **Agente IA por número × público** (lead / fora do Meta) | instance_id, audience, enabled, persona, goal, handoff, offhours_message, always_on, hours_* |
| pipeline_ai_config / pipeline_ai_leads / pipeline_welcome_log | IA de prospecção/boas-vindas por pipeline | config (persona, metas, horários, limites, colunas de destino, agendamento), estado por lead, log de boas-vindas |
| Sem uso | — | whatsapp_ai_config, whatsapp_quick_actions, whatsapp_instance_secrets, ai_agent_user, ai_behavior, automation_agents |

### 3.5 Meta (Ads, Lead Ads, insights)
| Tabela | Para que serve | Colunas principais |
|---|---|---|
| meta_connections | Conta Meta conectada (várias por org) | label, app_id, business_id, ad_account_id, page_id, ig_user_id/instagram_user_id, waba_id, phone_number_id, scopes, status, last_checked_at, last_error, token_expires_at, **webhook_verify_token**, pipeline_id, segment |
| meta_connection_secrets | Segredos da conexão (service role) | connection_id, app_secret, access_token |
| meta_leads | Lead recebido do Lead Ads | connection_id, leadgen_id (único), form_id, ad_id, page_id, campaign_id, field_data (jsonb), contact_id, status, error, created_time |
| meta_campaigns | Cache de campanhas | connection_id, campaign_id, name, status, objective |
| meta_daily_metrics | Histórico diário por campanha | campaign_id, date, spend, impressions, clicks, reach, leads |
| campaign_metrics | Métricas por período (fase antiga) | spend, impressions, clicks, ctr, cpc, cpm, roas, leads, date_range |
| meta_ad_status / meta_ad_status_events | Quando cada anúncio ligou/desligou | ad_id, status, status_since, status_approx / from_status, to_status |
| meta_api_cache | Cache das leituras do Graph (cota baixa do app) | key, payload, fetched_at, refreshing_until |
| meta_ad_media / meta_ad_creative_vision / meta_ad_analyses | Mídia local dos criativos, descrição por IA, análises por IA | ad_id, img_path, video_path / description, model / analysis, kind, metrics, provider |
| instagram_ai_summaries | Resumos IA da conta IG | username, period_*, content, metrics |

### 3.6 IA, transcrição, assistente
| Tabela | Para que serve | Colunas principais |
|---|---|---|
| ai_settings | Config de IA por org | stt_provider/model/language, insights_provider/model, realtime_insights, realtime_interval_sec, sofia_provider/model/instructions |
| ai_usage_log | Custo de IA | provider, kind, model, input_tokens, output_tokens, audio_seconds, cost_usd |
| transcriptions / transcription_chunks | Ligações/reuniões transcritas | title, contact_id, deal_id, status, duration_seconds, full_text, summary, coaching_result, audio_url, video_url, camera_url, recording_status / speaker, text, timestamp_ms |
| coaching_templates | Roteiros de coaching | name, checklist, prompt, context, highlight_groups |
| sofia_sessions / sofia_session_messages (+ sofia_* fora das migrations) | Chat com a assistente e sua memória | — |
| lead_alert_settings / _recipients / _people / _queue / _kick | Avisos de lead novo / reunião / no-show por WhatsApp | templates, destinatários, fila |
| objecoes | Objeções e argumentos por segmento (Live Coach) | segmento, objecao, argumentos, gatilhos |

### 3.7 Não vem (jurídico / Solvenza / outros)
`cases`, `case_documents`, `case_ingest_tokens`, `casos_aviso_*`, `casosext_*` (7), `mind7_amostras`, `acordo_*`,
`jurisprudencias`, `insight_clientes`, `ibge_municipios`, `activity_sectors`, `planejador_*` (13), `vouti_*` (3),
`site_notify_settings`/`probono_submissions` (site da Advocacia Leme), `google_ads_*` (11; opcional),
`gestor_*` (já dropadas), `changelog_entries`, `test_conversations`, `emails`/`email_*` (sem motor).

---

## 4. As 27 edge functions (`supabase/functions/`)

Todas usam `SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY` (omitidas abaixo). Autenticação: "JWT" = valida o usuário
com `getUser` (verify_jwt=false + auth manual por causa do CORS); "SR" = só aceita Bearer service_role (cron/interno).

| Função | O que faz | Env extra | Recebe webhook externo? | Sugestão |
|---|---|---|---|---|
| ai-autoreply | Motor do atendimento automático (DeepSeek): decide se responde por instância × público, horário, handoff; responde via Evolution | — (chave em org_secrets) | não (chamada pelo evolution-webhook) | DEPOIS |
| ai-settings | CRUD de ai_settings e chaves; testa chaves (Deepgram, Gemini, OpenAI, DeepSeek, ElevenLabs) | — | não (JWT) | VEM |
| casos-ingest | Recebe processos/PDFs da extensão do tribunal | SUPABASE_PUBLIC_URL | sim (extensão, `x-casos-token`) | NÃO |
| casos-peticao | Lê petição inicial com Gemini | — | não | NÃO |
| deepgram-token | Token temporário do Deepgram p/ streaming no browser | — | não (JWT) | DEPOIS |
| evolution-manager | Gerencia instâncias Evolution: criar/conectar (QR)/status/desconectar, vincular usuários, sincronizar grupos e fotos, bloquear contato, números Meta, instância da Sofia | EVOLUTION_API_URL, EVOLUTION_API_KEY, SUPABASE_PUBLIC_URL | não (JWT) | VEM |
| evolution-webhook | Recebe eventos da Evolution (MESSAGES_UPSERT/UPDATE/DELETE, SEND_MESSAGE, CHATS_UPDATE, CONNECTION_UPDATE, QRCODE_UPDATED), baixa mídia p/ Storage, dedupe do 9º dígito, dispara ai-autoreply, respostas de meeting_checks | SUPABASE_PUBLIC_URL | **sim** — `…/functions/v1/evolution-webhook?k=<HMAC>` | VEM |
| finalize-recording | Marca gravação para o worker do host montar (ffmpeg) | — | não | DEPOIS |
| followup-scan | Detecta "vácuo" de resposta em grupos e avisa responsáveis pela Sofia | — | não (SR, cron) | NÃO (grupos Solvenza) |
| google-ads-oauth | OAuth do Google Ads + sync de campanhas/métricas | CRM_PUBLIC_URL | sim (redirect OAuth do Google, GET ?code&state) | DEPOIS (opcional) |
| lead-alerts | Fila de avisos por WhatsApp: lead novo, reunião, no-show, confirmação pós-reunião, aviso de caso | CRM_PUBLIC_URL | não (SR cron + JWT) | DEPOIS (sem a parte de casos) |
| meeting-notify | Avisa closers/admins de reunião marcada: sino + WhatsApp + e-mail (Resend) | RESEND_API_KEY, RESEND_FROM | não (JWT) | VEM (simplificado) |
| meta-ad-status-sync | Carimba ativação/desativação de anúncios | — | não (SR cron/JWT) | DEPOIS |
| meta-ads | API agregadora do Meta Ads com cache: overview, custo por lead, ranking de criativos, breakdowns, melhores horários, análise IA, pausar campanha, salvar/testar conexão | SUPABASE_PUBLIC_URL, SUPABASE_ANON_KEY | não (JWT) | DEPOIS (reescrever menor) |
| meta-daily-sync | Histórico diário das campanhas (cron + backfill) | — | não | DEPOIS |
| meta-instagram-webhook | Recebe DMs do Instagram (formato `messaging`), baixa mídia, grava como provider=instagram | SUPABASE_PUBLIC_URL | **sim** — Meta (objeto Instagram, campo messages) | DEPOIS |
| meta-leads-sync | Puxa leads do Lead Ads pela API (dedupe por leadgen_id); botão "Sincronizar" + cron | — | não | VEM |
| meta-leads-webhook | Recebe `leadgen` em tempo real, busca o lead no Graph, cria contato no pool do segmento | — | **sim** — Meta (objeto Page, campo leadgen) | VEM |
| meta-whatsapp-webhook | Recebe mensagens/status da WhatsApp Cloud API, baixa mídia, dedupe 9º dígito | SUPABASE_PUBLIC_URL | **sim** — Meta (objeto WhatsApp Business Account, campo messages) | DEPOIS |
| pipeline-ai | IA de prospecção por pipeline (DeepSeek): disparo frio, follow-ups, qualifica/agenda, boas-vindas automáticas p/ lead de formulário | CRM_PUBLIC_URL | não (SR cron 15 s) | DEPOIS (a "boas-vindas ao lead do formulário" é muito útil) |
| probono-notify | Avisos de pedidos Pro Bono do site advocacialeme.com.br | — | não (SR) | NÃO |
| resend-settings | Config do Resend por org | — | não (JWT) | DEPOIS |
| send-scheduled-messages | Envia follow-ups agendados (Evolution/Meta/Instagram) | — | não (SR cron 1 min) | VEM |
| site-lead-webhook | Recebe leads de landing pages externas (token por fonte) | — | **sim** — `POST …/site-lead-webhook` com `x-webhook-token` | VEM (formulário do site da Sabrine) |
| team-admin | Usuários do Auth: listar, conceder/revogar, criar, editar, apagar | — | não (JWT, mutações só owner/admin) | VEM |
| transcribe | STT por blocos (Deepgram) com keywords do agro | — | não (JWT) | DEPOIS (trocar keywords) |
| whatsapp-send | Envio unificado roteando por provider (evolution/meta/instagram), assinatura "*Nome:*", apagar p/ todos (Evolution) | — | não (JWT) | VEM |

Edge citada no front mas **inexistente**: `ai-email` (chamada por `src/pages/Inbox.tsx`).

---

## 5. Configuração da Meta e do WhatsApp (passo a passo)

### 5.1 Modelo de conexão Meta (como o CRM Solvenza faz)
- **Não usa "Login com Facebook"/OAuth.** O admin cola manualmente os dados de um **Usuário do Sistema** do
  Business Manager em `/settings/integrations` (`src/pages/Integrations.tsx`), com várias conexões por org
  (ex.: uma por marca). Campos: Rótulo, **App ID**, **App Secret**, **Access Token** (token do usuário do sistema),
  Conta de anúncios (`act_…`), Business ID, Page ID, IG User ID, WABA ID, Phone Number ID. A conexão pode ser
  amarrada a um `pipeline_id`/`segment` (para onde vão os leads).
- "Salvar e validar" → server fn `saveMetaConnection`/`testMetaConnection` → `verifyConnection` em
  `src/lib/meta.server.ts`: chama `/debug_token` (Graph v21.0, autenticado com app token `app_id|app_secret`) e
  guarda `scopes`, `token_expires_at`, `status`, `last_error`. Para tokens de **login do Instagram** (IG-login) o
  debug_token falha e ele confere em `graph.instagram.com/v21.0/me`.
- Segredos vão para `meta_connection_secrets` (nunca voltam para o browser; campo vazio = mantém o atual).
- Cada conexão ganha um `webhook_verify_token` próprio, exibido na tela com botão de copiar, junto das URLs.

### 5.2 Passo a passo do usuário (do `CONTEXTO-PROJETO.md` §5 + telas)
1. developers.facebook.com → criar App (tipo Empresa) no portfólio do cliente; adicionar produtos
   **Marketing API**, **Webhooks**, **WhatsApp**, **Instagram** (Messenger/IG Messaging).
2. Business Settings → **Usuários do sistema** → criar (admin) → **Atribuir ativos** com controle total:
   o app, Páginas, conta do Instagram, contas de anúncio, conta do WhatsApp.
3. Gerar token do usuário do sistema (sem expiração) com as permissões:
   `ads_read`, `leads_retrieval`, `business_management`, `pages_show_list`, `pages_read_engagement`,
   `pages_manage_metadata`, `read_insights`, `whatsapp_business_management`, `whatsapp_business_messaging`,
   `instagram_basic`, `instagram_manage_insights`, e para DMs `instagram_manage_messages`
   (a tela `/meta-ads/campaigns` pausa/ativa campanhas → na prática também exige `ads_management`).
4. Colar App ID + App Secret + token + IDs em `/settings/integrations` → **Salvar e validar** (mostra os escopos).
5. No app da Meta → Webhooks, cadastrar (Callback URL + Verify Token = o `webhook_verify_token` da conexão):
   - **Página**, campo `leadgen` → `https://<SUPABASE_PUBLIC_URL>/functions/v1/meta-leads-webhook`
     (e assinar a Página no app: `POST /{page_id}/subscribed_apps?subscribed_fields=leadgen` — exige `pages_manage_metadata`);
   - **WhatsApp Business Account**, campo `messages` → `…/functions/v1/meta-whatsapp-webhook`;
   - **Instagram**, campo `messages` → `…/functions/v1/meta-instagram-webhook`.
   Na Solvenza: `https://crm.gruposolvenza.com.br/supabase/functions/v1/...`.
6. Para Instagram receber DM de qualquer pessoa: conta IG **Profissional** ligada à Página, acesso "Mensagens"
   liberado ao app, **App Review** de `instagram_manage_messages` (+ "Human Agent" para responder até 7 dias).
   Sem App Review só funciona com contas ligadas ao app (modo desenvolvedor). Regras resumidas em
   `src/pages/InstagramInfo.tsx` (janela de 24 h, o que abre a janela, Human Agent).
7. O app em **development_access** tem cota baixa de Marketing API — a Solvenza precisou de cache
   (`meta_api_cache`), vigia de cota (`deploy/cron/meta-cota.sh`) e aquecimento (`meta-aquecer.sh`).
   Para a Sabrine: pedir **Advanced Access** de `ads_read` cedo.

### 5.3 Segurança dos webhooks Meta
- GET de verificação: compara `hub.verify_token` com `meta_connections.webhook_verify_token` e devolve `hub.challenge`.
- POST: valida `X-Hub-Signature-256` = `sha256=HMAC(app_secret, corpo)` usando o App Secret da conexão.
  Mesmo esquema nas três funções.

### 5.4 Lead Ads → contato
- `meta-leads-webhook`: recebe `leadgen_id` + `page_id` → acha a conexão pela `page_id` → deriva **Page Access
  Token** do token do sistema → `GET /{leadgen_id}` → normaliza `field_data` (nome completo, e-mail, telefone;
  nomes pt-BR) → dedupe por e-mail/telefone dentro do segmento → cria contato no **pool** (status `entrada`, sem
  pipeline e sem dono) → grava `meta_leads`. Triggers SQL enfileiram aviso de lead (`lead_alert_enqueue_contact`)
  e boas-vindas (`pipeline_welcome_enqueue`).
- `meta-leads-sync` faz o mesmo puxando pela API (recuperação; corte de 180 dias / último lead − 2 dias), via botão
  em `/meta-ads/leads` ou cron.
- Mapeamento de respostas do formulário para exibição: `src/lib/meta-lead-mapper.ts`.

### 5.5 WhatsApp Cloud API (número oficial)
- Conexão Meta com `waba_id` + `phone_number_id`; o número vira uma linha em `whatsapp_instances`
  (`provider_type` meta, `meta_connection_id`) — ação `setMetaNumber`/`listMetaNumbers` do `evolution-manager`.
- Entrada: `meta-whatsapp-webhook` (mensagens + status sent→delivered→read, erro gravado em `metadata.erro`).
- Saída: `whatsapp-send` (texto livre só dentro de 24 h da última mensagem do cliente; fora disso, **template**).
  Templates: `/whatsapp-meta/config` lista/cria via `listMetaTemplates`/`createMetaTemplate`
  (`/{waba_id}/message_templates`). Disparo em massa: só placeholder. Há um PDF de apoio no repo:
  `Guia-Categorias-Templates-WhatsApp-Meta.pdf`.

### 5.6 WhatsApp via Evolution API (não oficial, QR code)
- Servidor Evolution v2 próprio (env da edge: `EVOLUTION_API_URL`, padrão `http://evolution-api:8080`;
  `EVOLUTION_API_KEY`). A chave nunca vai ao browser.
- Fluxo do usuário: **Configurações › Equipe** (admin) → escolhe o usuário → "Conectar WhatsApp" →
  `evolution-manager` `createInstance` (`POST /instance/create`, `integration: WHATSAPP-BAILEYS`, `qrcode: true`,
  `groupsIgnore: true`) → `connect` (`GET /instance/connect/{nome}`) devolve o QR em base64, salvo em
  `whatsapp_instances.qrcode_base64` → usuário lê no celular → `status` (`/instance/connectionState`) vira `open`.
  Modelo "1 número por usuário" (+ números adicionais e números compartilhados via `whatsapp_instance_users`).
- Webhook configurado automaticamente: `POST /webhook/set/{nome}` com
  `url = <SUPABASE_PUBLIC_URL>/functions/v1/evolution-webhook?k=<HMAC-SHA256(service_role, "evolution-webhook")>`
  e eventos `MESSAGES_UPSERT, MESSAGES_UPDATE, MESSAGES_DELETE, SEND_MESSAGE, CHATS_UPDATE, CONNECTION_UPDATE,
  QRCODE_UPDATED`. O `?k=` impede injeção de mensagens falsas.
- Armadilha conhecida: instância nova sem webhook = conversas não chegam (conferir `/webhook/find/{nome}`).

### 5.7 Outras integrações configuráveis
- **Google Ads** (`google-ads-oauth`): admin cola Client ID/Secret do OAuth + ID da conta → "Conectar" → redirect
  para a própria edge (`CRM_PUBLIC_URL` precisa bater com o redirect cadastrado) → refresh token em `org_secrets`.
- **GA4**: service account nas env do SSR (`GA4_*`).
- **Resend**: chave/remetente em `org_secrets` via `/settings/resend`.
- **Landing pages**: criar fonte em `webhook_lead_sources` (token) e apontar o formulário para `site-lead-webhook`.

---

## 6. Ordem sugerida de reescrita e armadilhas

### 6.1 Ordem por módulos
1. **Fundação:** projeto novo, migrations limpas, auth (e-mail+senha e Google), org + papéis enxutos
   (`owner`, `admin`, `atendente`/`sdr`, `nutri`/`closer`), convites, RLS por `org_id` com 3 helpers, `org_secrets`.
2. **Contatos + kanban:** uma entidade "contato/lead" com pipeline + colunas configuráveis (modelo
   `contacts` + `kanban_columns`), ficha (drawer) com histórico de etapas/origem, campos do público infantil
   (nome do responsável, nome/idade da criança, queixa alimentar). Decidir já se "negócio" é uma coluna do card
   (como a Solvenza faz na prática: `deal_value`, `closed_value`) ou tabela `deals` separada — **não manter as duas**.
3. **Tarefas, lembretes e follow-ups** (tools) + sino de notificações.
4. **WhatsApp Evolution:** instâncias por usuário, webhook, inbox, envio, mídia, follow-up agendado.
5. **Meta Lead Ads:** conexão (tela de integrações), webhook leadgen + sync, lead caindo no kanban, aviso de lead
   novo por WhatsApp, boas-vindas automáticas.
6. **Reuniões/consultas:** agenda, aviso ao profissional, confirmação, no-show.
7. **IA:** config de provedor + 1 caso de uso de valor (resumo da conversa / anamnese da consulta / resposta
   sugerida). Depois atendimento automático por número (ai-autoreply) e IA da pipeline.
8. **Meta Ads (relatórios)**, **Instagram DM** (depende de App Review) e **WhatsApp Cloud API** (templates).
9. Transcrição ao vivo/Live Coach, Google Ads, GA4, e-mail — se fizer sentido.

### 6.2 Armadilhas encontradas
- **Schema não reproduzível:** `types.ts` desatualizado (78 de ~150 tabelas; `AcordoAgentico.tsx` admite "tabelas não
  estão nos tipos gerados") e ~13 tabelas criadas fora das migrations. Gerar tipos sempre do banco novo.
- **Código morto/duplicado:**
  - Arquivos `.bak`: `src/pages/Casos.tsx.bak-20261122`, `CasosBanco.tsx.bak-20261122`,
    `FilaConsultor.tsx.bak-20261122`, `src/components/crm/SofiaLiveFeed.tsx.bak`, `SofiaAsk.tsx.bak`,
    `SofiaQuickChat.tsx.bak`, 4 em `extensions/casosext/`, 3 em `supabase/functions/` (casos-*, evolution-webhook).
  - ~25 tabelas do FlowCRM sem uso (ver §3.2/§3.4) e telas legadas fora do menu: `/deals`, `/companies`,
    `/activities`, `/tasks`, `/inbox` (chama edge inexistente `ai-email`), `/email-sequences` (sem worker),
    `/settings/meta-ads` (duplica `/meta-ads`), `/settings/security` (placeholder), `/whatsapp-meta/broadcasts`
    (placeholder), `login1.tsx`.
  - Sidebar: `generalItems` declarado e não usado; `analyticsItems` aponta para rotas que não existem
    (`/sales-goals`, `/lead-scoring`, `/reports`, `/automations`).
  - Redirects legados: `/leads`, `/team`, `/acordo-retornos`, `/gestor` (externo).
  - "Planejador 2" inteiro desligado (13 tabelas + `/planejador`).
- **Telas gigantes:** `Team.tsx` (2.951 linhas), `Casos.tsx` (1.880), `dashboard.tsx` (1.797, lógica na rota),
  `WhatsAppInbox.tsx` (1.585), `Contacts.tsx` (1.285). Quebrar por componente.
- **Uma tabela para três canais:** `whatsapp_conversations`/`whatsapp_messages` guardam também Instagram
  (`provider`). Funciona, mas na reescrita nomear `conversations`/`messages` com `channel`.
- **Amarrado à marca Solvenza/Agroleme:** `is_allowed_org_email` (`@gruposolvenza.com.br`); URLs fixas
  `crm.gruposolvenza.com.br` (casos-ingest, lead-alerts, google-ads-oauth, pipeline-ai), `app.gruposolvenza.com.br`
  (Hub, gestor), `law.vouti.com.br` (sidebar "Vouti", api-externa, totp); textos "Conta Solvenza / Conta Agroleme",
  "@agrolemeconsultoria" (`InstagramChatConfig.tsx`); `marcas-reuniao.ts` (Agroleme/Solvenza); keywords de
  endividamento rural no `transcribe`; segmentos fixos **AGRO/EMP**; UUIDs de pipeline/instância **hardcoded** no
  `AppSidebar.tsx` (menu "Prospecção Base"); `ORG=` fixo em `deploy/cron/meta-aquecer.sh`; chave de cache
  `solvenza:role:` no localStorage; nome "Sofia"/"Solvia" nas rotas (`/solvia`).
- **Lovable:** restos em `src/integrations/supabase/client*.ts`, `auth-middleware.ts`, `src/routes/__root.tsx`,
  `src/lib/lovable-error-reporting.ts`, telas de IA/Uso da API; `CONTEXTO-PROJETO.md` está defasado (fala de
  gateway Lovable e de "Edge Functions não ficam no repo", ambos não valem mais).
- **Regras de negócio escondidas em triggers SQL** (pool de entrada, mover card para "Agendada" ao criar reunião,
  devolver ao SDR no no-show, live coach marcar reunião realizada, enfileirar avisos). Na reescrita, documentar cada
  trigger ou trazer a regra para o código.
- **Cota da Meta:** app em development_access → cache obrigatório para telas de Ads. Planejar Advanced Access.
- **Telefone BR:** tratar o 9º dígito (canonizar DDD+8) e o prefixo 55 desde o primeiro dia — a Solvenza duplicou
  conversas por isso (`evolution-webhook`, `meta-whatsapp-webhook`, `whatsapp-send`).
- **Crons fora do repo:** os scripts reais estão em `/opt/backups/*.sh` da VPS (só 4 versionados em `deploy/cron/`).
  Na reescrita, versionar todos os agendamentos (pg_cron ou arquivo no repo).
