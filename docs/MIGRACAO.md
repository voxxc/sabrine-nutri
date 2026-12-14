# Separar o NeuroPaladar do Vouti

Situação em 12/12/2026 (antes da separação). O NeuroPaladar rodava **dentro do Vouti**, em 3 lugares:

| Parte | Onde está hoje | Para onde vai |
|---|---|---|
| Código | `vouti-front`, pasta `src/neuropaladar/` + bloco `isNeuroDomain` no `src/App.tsx` | este repositório |
| Site | nginx `neuropaladar.vouti.com.br` → `root /var/www/vouti` (o mesmo `dist/` do Vouti) | `/var/www/neuropaladar` |
| Banco, contas e arquivos | Supabase do Vouti (`/root/supabase`, API em law.vouti.com.br): 16 tabelas `np_*`, 17 funções, 41 policies, bucket `np-midia`, função `np-contas` | Supabase próprio (etapa 4) |

O que existe em produção nesta data: 3 contas (`contato@vouti.com.br` admin, `sabrine@vouti.com.br`
admin, `teste@neuropaladar.com.br` família), 1 criança (a "Criança Teste"), 73 conteúdos na
biblioteca e 71 arquivos (~10 MB) no bucket. Ainda não há dados de paciente real.

---

## Etapa 0: projeto independente (FEITA em 12/12)

- Código copiado de `vouti-front` (commit `3013af3d`) para `src/terapia/`, sem mudança de comportamento.
  O que o NeuroPaladar herdava do Vouti sem saber foi trazido junto, em `src/styles/`:
  - o reset do Tailwind;
  - o espaçamento entre letras do texto e dos títulos;
  - a cor de borda padrão;
  - a barra de rolagem fina.
- Visual conferido elemento por elemento contra o site no ar (`/`, `/entrar`, `/privacidade`): é igual.
  A única diferença é proposital: o Vouti forçava 12 px de canto em todos os campos de texto, e
  aqui vale o valor do próprio NeuroPaladar (14 px).
- O domínio deixou de estar escrito no código:
  - a tela de profissionais usa o endereço em que o site está aberto;
  - a função `np-contas` lê `NP_SITE_URL` e, sem ela, usa `https://neuropaladar.vouti.com.br`.
- O banco inteiro está em `supabase/migrations/`, que traz as 5 migrations do Vouti mais uma `_base`
  com a função `update_updated_at_column`, antes emprestada do Vouti. Conferido contra produção: toda
  tabela, coluna, índice, trigger e policy do banco no ar está nas migrations.
- `scripts/exportar-dados-vps.sh` foi testado: baixou 253 linhas, 3 contas e 71 arquivos, batendo com produção.
- O projeto não tem mais nada do Vouti: Lovable, PWA, "Ver como", aviso de versão nova e React Query
  ficaram de fora. O build leva ~2 s, contra ~1 min do monorepo.

## Etapa 1: repositório no GitHub

O repositório é **`voxxc/sabrine-nutri`** (criado pelo Daniel em 13/12), e o remote `origin` desta pasta já aponta para ele.

O push sai do PC com uma deploy key só deste repositório. O lado privado fica em
`C:\Users\danie\.ssh\sabrine_nutri_deploy` e nunca vai para o Git. Ela já está configurada em
`git config core.sshCommand`, então basta `git push`. A chave pública precisa estar em GitHub →
`voxxc/sabrine-nutri` → Settings → Deploy keys, com **Allow write access** marcado.

Em outro PC: copiar a chave para `~/.ssh/` e rodar:
`git config core.sshCommand "ssh -F /dev/null -i ~/.ssh/sabrine_nutri_deploy -o IdentitiesOnly=yes"`

## Etapas 2 e 4: site e banco próprios (FEITAS em 14/12, juntas)

Desde 14/12/2026 o NeuroPaladar **não conversa mais com o Vouti**:

| Parte | Onde está |
|---|---|
| Site | `/var/www/neuropaladar`, publicado do PC com `bash scripts/deploy.sh` |
| nginx | `/etc/nginx/sites-available/neuropaladar` = cópia de `infra/nginx/neuropaladar.conf` (site + proxy da API) |
| Banco, contas, arquivos, funções | Supabase próprio em `/root/supabase-sabrine`, gateway só em `127.0.0.1:8003`, API em `https://neuropaladar.vouti.com.br/{auth,rest,storage,functions}/v1` |

**Como a stack foi montada** (`infra/supabase/`):
- `montar-stack.sh` copia o `docker-compose.yml` oficial que já roda a stack da Val (mesmas imagens),
  troca o nome dos containers para `-sabrine`, gera `.env` com segredos novos (`gerar-env.mjs`) e sobe
  só `db auth rest storage imgproxy functions api-gw`, com tetos de memória (`docker-compose.limits.yml`).
  Realtime, Studio, meta e pooler ficam desligados. Usa ~370 MB.
- `migrar-dados.sh` aplica `supabase/migrations/` (controle em `public._migracoes_aplicadas`), exporta
  do Vouti (só leitura) as tabelas `np_*`, as 3 contas e o bucket `np-midia`, importa e compara as
  contagens. Cópia do exportado em `/root/sabrine-migracao/` (tem hash de senha; só root).
- **Para subir/reiniciar:** `cd /root/supabase-sabrine && docker compose up -d db auth rest storage imgproxy functions api-gw`
  (nunca `up -d` sem a lista: subiria realtime/studio/pooler à toa).
- Backup: entra no backup diário da VPS (`/usr/local/sbin/vouti-backup-diario`, dumps `sabrine*.dump`
  + `storage-sabrine-*.tgz` + config).

**Conferido na troca:** contagens iguais nos dois bancos (3 contas, 16 tabelas, 71 arquivos), mesmas
17 funções, 41 policies e 6 triggers; login, RLS (conta admin vê os 73 conteúdos e o paciente), URL
assinada de foto, função `np-contas` e CORS respondendo pelo domínio.

**Volta atrás:** o nginx antigo está em `/root/sabrine-migracao/nginx-neuropaladar.antes-*`. Copiar de
volta e `nginx -t && systemctl reload nginx` (o site volta a sair do Vouti, com o banco do Vouti, que
continua intacto). O que for gravado no banco novo depois da troca não volta junto.

**Efeitos para quem usa:**
- Todo mundo entra de novo uma vez (segredo dos logins é outro). As senhas são as mesmas.
- `contato@vouti.com.br` e `sabrine@vouti.com.br` viraram contas separadas das do Vouti: trocar a senha
  numa não troca na outra.
- E-mail do Auth ainda é falso (como na Val): "esqueci minha senha" não envia. Hoje o NeuroPaladar não
  usa esse fluxo (senhas são definidas pela profissional na função `np-contas`). Quando precisar: SMTP do
  Resend no `.env` da stack.

## Etapa 3: tirar o NeuroPaladar do `vouti-front`

Só depois de o sistema novo ficar uns dias no ar sem problema:
- apagar `src/neuropaladar/`;
- apagar o bloco `isNeuroDomain` e os imports `Np*` do `src/App.tsx`;
- apagar `supabase/functions/np-contas`.

As migrations `*_neuropaladar_*` continuam no `vouti-front`: elas já foram aplicadas no banco do Vouti
e fazem parte do histórico dele até a etapa 4 terminar.

Limpeza do banco do Vouti, **a partir de 14/01/2027** (30 dias de garantia):
- fazer um backup;
- apagar as tabelas e funções `np_*`, a função `np-contas` e o bucket `np-midia` do Supabase do Vouti;
- criar uma migration de limpeza no `vouti-front`.

## Etapa 5: domínio próprio (quando houver)

1. DNS do domínio novo apontando para a VPS.
2. Um bloco no nginx igual ao atual, com o `server_name` novo, e o certificado com certbot.
3. `NP_SITE_URL` da função `np-contas` com o domínio novo. Os links de convite passam a sair com ele.
4. No Auth do Supabase, adicionar o domínio novo em `SITE_URL` e nas URLs de redirecionamento.
5. Manter `neuropaladar.vouti.com.br` redirecionando (301) para o domínio novo, para não quebrar
   links de convite já enviados.
