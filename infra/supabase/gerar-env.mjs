// Gera o .env da stack Supabase da Sabrine Nutri com segredos NOVOS.
// Usa o .env de outra stack (padrão: Val) só como MOLDE de nomes/valores não secretos.
// Uso (na VPS): node gerar-env.mjs /root/supabase-val/.env /root/supabase-sabrine/.env
// Não imprime segredos. Recusa sobrescrever um .env existente.
import fs from 'node:fs';
import { createHmac, randomBytes } from 'node:crypto';

const [molde, destino] = process.argv.slice(2);
if (!molde || !destino) { console.error('uso: node gerar-env.mjs <molde.env> <destino.env>'); process.exit(1); }
if (fs.existsSync(destino)) { console.error(`já existe: ${destino} (não sobrescrevo)`); process.exit(1); }

const SITE = 'https://neuropaladar.vouti.com.br';
const hex = (n) => randomBytes(Math.ceil(n / 2)).toString('hex').slice(0, n);
const b64u = (s) => Buffer.from(s).toString('base64url');
function jwt(role, secret) {
  const h = b64u(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const iat = Math.floor(Date.now() / 1000);
  const p = b64u(JSON.stringify({ role, iss: 'supabase', iat, exp: iat + 60 * 60 * 24 * 365 * 10 }));
  return `${h}.${p}.${createHmac('sha256', secret).update(`${h}.${p}`).digest('base64url')}`;
}

const JWT_SECRET = hex(64);
const novo = {
  COMPOSE_FILE: 'docker-compose.yml:docker-compose.limits.yml:docker-compose.sabrine.yml',
  COMPOSE_PROJECT_NAME: 'supabase-sabrine',
  POSTGRES_PASSWORD: hex(48),
  JWT_SECRET,
  ANON_KEY: jwt('anon', JWT_SECRET),
  SERVICE_ROLE_KEY: jwt('service_role', JWT_SECRET),
  SECRET_KEY_BASE: hex(64),
  REALTIME_DB_ENC_KEY: hex(16),
  VAULT_ENC_KEY: hex(32),
  PG_META_CRYPTO_KEY: hex(32),
  DASHBOARD_USERNAME: 'sabrine',
  DASHBOARD_PASSWORD: hex(24),
  LOGFLARE_PUBLIC_ACCESS_TOKEN: hex(32),
  LOGFLARE_PRIVATE_ACCESS_TOKEN: hex(32),
  S3_PROTOCOL_ACCESS_KEY_ID: hex(32),
  S3_PROTOCOL_ACCESS_KEY_SECRET: hex(48),
  MINIO_ROOT_PASSWORD: hex(32),
  API_GW_HTTP_PORT: '8003',
  KONG_HTTP_PORT: '8003',
  SUPABASE_PUBLIC_URL: SITE,
  API_EXTERNAL_URL: SITE,
  SITE_URL: SITE,
  ADDITIONAL_REDIRECT_URLS: `${SITE}/**`,
  STUDIO_DEFAULT_PROJECT: 'SabrineNutri',
  STUDIO_DEFAULT_ORGANIZATION: 'SabrineNutri',
  POOLER_TENANT_ID: 'sabrine',
  // contas são criadas pela profissional (função np-contas), sem cadastro público
  DISABLE_SIGNUP: 'true',
  ENABLE_EMAIL_SIGNUP: 'true',
  ENABLE_EMAIL_AUTOCONFIRM: 'true',
  ENABLE_ANONYMOUS_USERS: 'false',
  ENABLE_PHONE_SIGNUP: 'false',
  FUNCTIONS_VERIFY_JWT: 'false',
  NP_SITE_URL: SITE,
};

// nada de chave de integração de outra stack
const zerar = /^(ANON_KEY_ASYMMETRIC|SERVICE_ROLE_KEY_ASYMMETRIC|JWT_KEYS|JWT_JWKS|SUPABASE_PUBLISHABLE_KEY|SUPABASE_SECRET_KEY|OPENAI_API_KEY|DEEPSEEK_API_KEY|ESCAVADOR_.*|EVOLUTION_.*|GOOGLE_PROJECT_.*)$/;

const linhas = [];
const vistos = new Set();
for (const linha of fs.readFileSync(molde, 'utf8').split(/\r?\n/)) {
  const m = linha.match(/^([A-Z0-9_]+)=(.*)$/);
  if (!m) { linhas.push(linha); continue; }
  const k = m[1];
  vistos.add(k);
  if (k in novo) linhas.push(`${k}=${novo[k]}`);
  else if (zerar.test(k)) linhas.push(`${k}=`);
  else linhas.push(`${k}=${m[2]}`);
}
for (const [k, v] of Object.entries(novo)) if (!vistos.has(k)) linhas.push(`${k}=${v}`);

fs.writeFileSync(destino, linhas.join('\n') + '\n', { mode: 0o600 });
console.log(`.env gerado em ${destino} com segredos novos (nada impresso).`);
