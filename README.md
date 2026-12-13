# NeuroPaladar

Plataforma de terapia alimentar infantil da Nutri Sabrine Zambiazi (Cascavel/PR).
No ar em **https://neuropaladar.vouti.com.br**. Repositório: `voxxc/sabrine-nutri`.

Este repositório nasceu em 12/12/2026, separado do monorepo `vouti-front`, onde o NeuroPaladar
vivia em `src/neuropaladar/`. O código foi trazido sem mudança de comportamento e o visual foi
conferido elemento por elemento contra o site no ar. O passo a passo da separação está em
[docs/MIGRACAO.md](docs/MIGRACAO.md).

## Rodar no PC

```bash
cp .env.example .env      # preencher VITE_SUPABASE_URL e VITE_SUPABASE_PUBLISHABLE_KEY (chave anon, pública)
npm install
npm run dev               # http://localhost:8090
npm run typecheck
npm run build             # gera dist/
```

## Estrutura

```
src/
  App.tsx            rotas (/, /entrar, /convite/:token, /privacidade, /app/...)
  lib/supabase.ts    cliente do Supabase (sair = só nesta conexão)
  styles/            reset (preflight do Tailwind) + base herdada do Vouti
  terapia/           o app atual: família + nutricionista (prefixo de CSS np-)
supabase/
  migrations/        banco inteiro do NeuroPaladar, em ordem (tabelas np_*, RLS, bucket np-midia)
  functions/np-contas/  função de contas e convites (usa service_role do lado do servidor)
  esquema-producao-2026-12-12.sql   fotografia do banco em produção, só para conferência
scripts/
  exportar-dados-vps.sh   baixa os dados do NeuroPaladar do banco do Vouti (só leitura)
  importar-dados.sql      coloca esses dados num Supabase novo
  deploy.sh               build no PC + envio do dist/ para a VPS
docs/MIGRACAO.md     plano da separação (código, VPS, banco, domínio)
```

Os módulos que vêm aí (CRM, gestão para nutricionistas) entram como pastas irmãs de
`src/terapia/` (por exemplo `src/crm/` e `src/gestao/`), com rotas próprias no `App.tsx`.

## Regras da casa

- **Build sempre no PC, nunca na VPS.** A VPS só recebe o `dist/` pronto (`scripts/deploy.sh`).
- `.env`, chaves, dumps (`backups/`) e `node_modules` nunca vão para o Git.
- Fotos de crianças sem rosto (LGPD). Arte enviada pela cliente é usada como veio, sem recriar.
- Toda alteração termina com commit + push.

## Contas

O NeuroPaladar não tem cadastro aberto: as famílias entram por convite (`/convite/:token`), e a
nutricionista e o admin são criados pela função `np-contas`. Os papéis ficam em `np_perfis`
(`admin`, `profissional`, `familia`).
