# Separar o NeuroPaladar do Vouti

Situação em 12/12/2026. O NeuroPaladar ainda roda **dentro do Vouti**, em 3 lugares:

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

## Etapa 2: o site passa a sair deste repositório (VPS, baixo risco)

Só o front muda. O banco continua o mesmo, então ninguém perde login nem dado.

1. Na VPS: `mkdir -p /var/www/neuropaladar`.
2. No PC: `bash scripts/deploy.sh`, que faz o build aqui e manda o `dist/` para `/var/www/neuropaladar`.
3. Em `/etc/nginx/sites-available/neuropaladar`, trocar `root /var/www/vouti;` por
   `root /var/www/neuropaladar;`, depois rodar `nginx -t && systemctl reload nginx`.
4. Testar:
   - `/`, `/entrar` e `/privacidade`;
   - login da conta teste;
   - `/app/hoje` e `/app/plano`;
   - um registro com foto.

**Volta atrás:** devolver o `root` para `/var/www/vouti` e recarregar o nginx (1 linha).

## Etapa 3: tirar o NeuroPaladar do `vouti-front`

Só depois de a etapa 2 ficar uns dias no ar sem problema:
- apagar `src/neuropaladar/`;
- apagar o bloco `isNeuroDomain` e os imports `Np*` do `src/App.tsx`;
- apagar `supabase/functions/np-contas`.

As migrations `*_neuropaladar_*` continuam no `vouti-front`: elas já foram aplicadas no banco do Vouti
e fazem parte do histórico dele até a etapa 4 terminar.

## Etapa 4: banco próprio (decidir antes de começar)

**Recomendação:** não subir um 5º Supabase na VPS atual. Ela já está no limite de RAM, com 4 stacks e
usando swap. Enquanto não houver CRM nem gestão, o NeuroPaladar pode continuar no banco do Vouti, onde
já está isolado por RLS e pelo prefixo `np_`. Quando o CRM e a gestão de nutricionistas começarem, há
2 caminhos:
- **Supabase Cloud**, sem custo de RAM na VPS e com backup gerenciado;
- **uma VPS pequena só do NeuroPaladar**, com o Supabase self-hosted.

Passo a passo, qualquer que seja o destino:
1. Criar o Supabase novo e aplicar `supabase/migrations/` em ordem.
2. Publicar a função `np-contas`, com `NP_SITE_URL` configurada. `SUPABASE_URL` e
   `SUPABASE_SERVICE_ROLE_KEY` o Supabase já fornece.
3. Configurar o Auth:
   - `SITE_URL` e as URLs de redirecionamento com o domínio do NeuroPaladar;
   - o e-mail de "esqueci minha senha", via Resend, como no Vouti.
4. Congelar escrita no NeuroPaladar, ou fazer de madrugada. Depois rodar
   `bash scripts/exportar-dados-vps.sh` no PC.
5. Importar no banco novo com `scripts/importar-dados.sql`. As instruções estão no topo do arquivo.
   Depois extrair o `np-midia.tar.gz` no armazenamento de arquivos do Supabase novo.
6. Trocar o `.env` (URL e chave anon do banco novo), rodar `bash scripts/deploy.sh` e testar tudo da
   etapa 2.
7. Deixar as tabelas `np_*` no banco do Vouti por 30 dias, como garantia. Depois disso:
   - fazer um backup;
   - apagar as tabelas, as funções `np_*`, a função `np-contas` e o bucket `np-midia`;
   - criar uma migration de limpeza no `vouti-front`.

**Efeitos para quem usa:**
- Todo mundo precisa entrar de novo uma vez, porque o segredo dos logins é outro.
- As senhas continuam as mesmas, porque o hash é copiado.
- `contato@vouti.com.br` e `sabrine@vouti.com.br` também são contas do Vouti. A partir daí, a conta do
  NeuroPaladar e a do Vouti viram 2 contas separadas: trocar a senha numa não troca na outra.

## Etapa 5: domínio próprio (quando houver)

1. DNS do domínio novo apontando para a VPS.
2. Um bloco no nginx igual ao atual, com o `server_name` novo, e o certificado com certbot.
3. `NP_SITE_URL` da função `np-contas` com o domínio novo. Os links de convite passam a sair com ele.
4. No Auth do Supabase, adicionar o domínio novo em `SITE_URL` e nas URLs de redirecionamento.
5. Manter `neuropaladar.vouti.com.br` redirecionando (301) para o domínio novo, para não quebrar
   links de convite já enviados.
