// CRM · Meta Ads › Criativos: ranking dos anúncios (nota 0–100 relativa à conta, veredito, cansaço,
// retenção do vídeo), prévia oficial da Meta e o que os leads de cada anúncio viraram no funil do CRM.
import { useCallback, useMemo, useState } from 'react';
import { LinkFicha, useAbrirFicha } from './fichaLink';
import { useLocation } from 'react-router-dom';
import { JanelaLarga, LeadsFunil, TrocaVisao, type ColunaLeads, type VisaoLeads } from './CrmLeadsFunil';
import { CalendarCheck, Image as ImagemIco, Loader2, Play, RefreshCw, Users2 } from 'lucide-react';
import { CorEtapa, CrmJanela } from './CrmUi';
import { telefoneBonito } from './crmClient';
import { brl, Carregando, Erro, int, pct, useFiltros, useMeta, useSemConta } from './CrmMetaAds';

type Anuncio = {
  ad_id: string; nome: string | null; status: string; campanha_id: string | null; imagem: string | null; miniatura: string | null;
  reach: number; impressions: number; clicks: number; ctr: number; frequency: number; spend: number; leads: number; cpl: number | null;
  cansaco: 'alto' | 'medio' | 'baixo'; nota: number; veredito: string; pendente?: boolean;
  video: { plays: number; thruplay: number; tempo_medio: number; gancho: number; retencao_fim: number; curva: { rot: string; pct: number }[] } | null;
};
type Etapa = { id: string; nome: string; cor: string | null; posicao: number };
type Resposta = { anuncios: Anuncio[]; crm: Record<string, { leads: number; consultas: number; etapas: Record<string, number> }>; etapas: Etapa[] };
type LeadAnuncio = { id: string; contato_id: string | null; nome: string; crianca: string | null; cidade: string | null; telefone: string | null; respostas: { campo: string; valor: string }[]; etapa: string; etapa_cor: string | null; consulta: boolean; em: string };

const ORDENS = [
  { id: 'nota', rot: 'Melhor nota' }, { id: 'leads', rot: 'Mais leads' }, { id: 'cpl', rot: 'Menor CPL' },
  { id: 'ctr', rot: 'Maior CTR' }, { id: 'spend', rot: 'Maior gasto' }, { id: 'consultas', rot: 'Mais consultas' },
] as const;
const VEREDITO: Record<string, [string, string]> = {
  escalar: ['Escalar', 'boa'], manter: ['Manter', 'info'], ajustar: ['Ajustar', 'atencao'], renovar: ['Renovar', 'atencao'], aguardando: ['Sem veiculação ainda', 'info'],
};
const DICA_VEREDITO: Record<string, string> = {
  escalar: 'Nota alta: vale colocar mais verba.', manter: 'Resultado na média da conta.', ajustar: 'CTR ou custo por lead piores que a média: troque texto, imagem ou público.',
  renovar: 'Frequência alta: o público já viu demais. Troque o criativo.', aguardando: 'No ar, mas ainda sem impressões no período.',
};

const Previa = ({ ad, aoFechar }: { ad: Anuncio; aoFechar: () => void }) => {
  const { conexao } = useFiltros();
  const p = useMeta<{ src: string | null; nota?: string }>('previa', { conexao_id: conexao, ad_id: ad.ad_id });
  return (
    <CrmJanela titulo={ad.nome ?? 'Anúncio'} aoFechar={aoFechar} classe="ma-janela-previa">
      {p.carregando ? <Carregando texto="Abrindo a prévia da Meta…" /> : p.dado?.src ? (
        <iframe className="ma-previa" src={p.dado.src} title={`Prévia do anúncio ${ad.nome ?? ''}`} sandbox="allow-scripts allow-same-origin allow-popups" />
      ) : (
        <div className="ma-pilha">
          {ad.imagem && <img className="ma-previa-img" src={ad.imagem} alt="" />}
          <p className="ma-sub">{p.dado?.nota ?? p.erro ?? 'A Meta não liberou a prévia deste anúncio.'}</p>
        </div>
      )}
    </CrmJanela>
  );
};

const LeadsDoAnuncio = ({ ad, etapas, aoFechar }: { ad: Anuncio; etapas: Etapa[]; aoFechar: () => void }) => {
  const { params } = useFiltros();
  const l = useMeta<{ leads: LeadAnuncio[] }>('leads_anuncio', params ? { ...params, ad_id: ad.ad_id } : null);
  const [aberto, setAberto] = useState<string | null>(null);
  const [visao, setVisao] = useState<VisaoLeads>('funil');
  const abrir = useAbrirFicha();
  const ficha = new URLSearchParams(useLocation().search).get('ficha');
  const colunas = useMemo(() => {
    const m = new Map<string, ColunaLeads>();
    (l.dado?.leads ?? []).forEach((x) => {
      if (!m.has(x.etapa)) m.set(x.etapa, { id: x.etapa, nome: x.etapa, cor: x.etapa_cor, ordem: etapas.find((e) => e.nome === x.etapa)?.posicao ?? 999, itens: [] });
      m.get(x.etapa)!.itens.push({ key: x.id, contatoId: x.contato_id, nome: x.nome, data: x.em, extra: x.consulta ? <em> · consulta</em> : null, linha: x.crianca ?? undefined });
    });
    return [...m.values()].sort((a, b) => a.ordem - b.ordem);
  }, [l.dado, etapas]);
  const titulo = `Leads de "${ad.nome ?? 'anúncio'}"`;
  return (
    <JanelaLarga titulo={titulo} larga={visao === 'funil' && colunas.length > 2} aoFechar={aoFechar}
      cabecalho={<><h2>{titulo}<span>{l.dado?.leads.length ?? ''}</span></h2><TrocaVisao valor={visao} onChange={setVisao} /></>}>
      {l.carregando ? <Carregando texto="Carregando os leads…" /> : l.erro && !l.dado ? <Erro texto={l.erro} /> : !(l.dado?.leads.length) ? (
        <p className="ma-sem">Nenhum lead deste anúncio entrou no CRM no período.</p>
      ) : visao === 'funil' ? <LeadsFunil colunas={colunas} onAbrir={abrir} selecionado={ficha} /> : (
        <ul className="ma-leads lj-lista">
          {l.dado.leads.map((x) => (
            <li key={x.id}>
              <button type="button" className="ma-lead" aria-expanded={aberto === x.id} onClick={() => setAberto(aberto === x.id ? null : x.id)}>
                <span><b>{x.nome}</b>{x.crianca ? <small> · {x.crianca}</small> : null}<small> · {new Date(x.em).toLocaleDateString('pt-BR')}</small></span>
                <span className="ma-lead-fase">{x.etapa_cor && <CorEtapa cor={x.etapa_cor} />}{x.etapa}{x.consulta && <span className="cx-tag boa">Consulta</span>}</span>
              </button>
              {aberto === x.id && (
                <div className="ma-lead-det">
                  {x.telefone && <p>Telefone: {telefoneBonito(x.telefone)}</p>}
                  {x.cidade && <p>Cidade: {x.cidade}</p>}
                  {x.respostas.map((r, i) => <p key={i}><span className="ma-sutil">{r.campo}:</span> {r.valor}</p>)}
                  {x.contato_id && <LinkFicha className="cx-btn" id={x.contato_id}>Abrir ficha</LinkFicha>}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </JanelaLarga>
  );
};

const Cartao = ({ ad, crm, etapas, aoVer, aoLeads }: { ad: Anuncio; crm?: Resposta['crm'][string]; etapas: Etapa[]; aoVer: () => void; aoLeads: () => void }) => {
  const [rot, tom] = VEREDITO[ad.veredito] ?? [ad.veredito, 'info'];
  const [erroImg, setErroImg] = useState(false);
  const img = ad.miniatura ?? ad.imagem;
  const total = crm ? Object.values(crm.etapas).reduce((s, v) => s + v, 0) : 0;
  return (
    <article className="cx-card ma-criativo">
      <button type="button" className="ma-cri-midia" onClick={aoVer} aria-label={`Ver prévia de ${ad.nome ?? 'anúncio'}`}>
        {img && !erroImg ? <img src={img} alt="" loading="lazy" onError={() => setErroImg(true)} /> : <span className="ma-cri-sem">{ad.video ? null : <ImagemIco />}</span>}
        {ad.video && <span className="ma-cri-play"><Play aria-hidden="true" /></span>}
        {!ad.pendente && <span className={`ma-nota ${ad.nota >= 70 ? 'alta' : ad.nota >= 45 ? 'media' : 'baixa'}`} title="Nota 0 a 100, comparada aos outros anúncios da conta">{ad.nota}</span>}
      </button>
      <div className="ma-cri-corpo">
        <div className="ma-cri-tit">
          <b title={ad.nome ?? ''}>{ad.nome ?? 'Sem nome'}</b>
          <span className={`cx-tag ${tom}`} title={DICA_VEREDITO[ad.veredito]}>{rot}</span>
        </div>
        <div className="ma-cri-num">
          <div><span>Leads</span><b>{int(ad.leads)}</b></div>
          <div><span>CPL</span><b>{brl(ad.cpl)}</b></div>
          <div><span>CTR</span><b>{pct(ad.ctr)}</b></div>
          <div><span>Gasto</span><b>{brl(ad.spend)}</b></div>
          <div><span>Alcance</span><b>{int(ad.reach)}</b></div>
          <div title="Quantas vezes, em média, cada pessoa viu"><span>Frequência</span><b className={ad.cansaco === 'alto' ? 'ruim' : ad.cansaco === 'medio' ? 'atencao' : ''}>{ad.frequency.toFixed(1).replace('.', ',')}</b></div>
        </div>
        {ad.video && (
          <div className="ma-cri-video">
            <div className="ma-cri-video-num">
              <span title="Plays de 3 segundos ÷ impressões">Gancho <b>{ad.video.gancho.toFixed(1).replace('.', ',')}%</b></span>
              <span title="Quem viu até o fim ÷ plays">Até o fim <b>{ad.video.retencao_fim.toFixed(1).replace('.', ',')}%</b></span>
              <span>Tempo médio <b>{Math.round(ad.video.tempo_medio)}s</b></span>
            </div>
            <div className="ma-curva" aria-label="Retenção do vídeo">
              {ad.video.curva.map((c) => <div key={c.rot} title={`${c.rot}: ${c.pct}%`}><i style={{ height: `${Math.max(3, c.pct)}%` }} /><small>{c.rot}</small></div>)}
            </div>
          </div>
        )}
        {crm && crm.leads > 0 && (
          <div className="ma-cri-crm">
            <div className="ma-cri-crm-tit">
              <span><Users2 aria-hidden="true" /> {int(crm.leads)} no CRM</span>
              <span><CalendarCheck aria-hidden="true" /> {int(crm.consultas)} consulta{crm.consultas === 1 ? '' : 's'}</span>
            </div>
            <div className="ma-etapas" aria-label="Etapa atual dos leads no funil">
              {etapas.filter((e) => crm.etapas[e.id]).map((e) => (
                <i key={e.id} className={`crm-cor ${e.cor ?? ''}`} style={{ flexGrow: crm.etapas[e.id] }} title={`${e.nome}: ${crm.etapas[e.id]} de ${total}`} />
              ))}
            </div>
            <button type="button" className="ma-link" onClick={aoLeads}>Ver os leads</button>
          </div>
        )}
      </div>
    </article>
  );
};

export const MetaCriativos = () => {
  const sem = useSemConta();
  const { params } = useFiltros();
  const r = useMeta<Resposta>('criativos', params);
  const [ordem, setOrdem] = useState<typeof ORDENS[number]['id']>('nota');
  const [filtro, setFiltro] = useState<'todos' | 'ativos' | 'video' | 'imagem'>('todos');
  const [previa, setPrevia] = useState<Anuncio | null>(null);
  const [leads, setLeads] = useState<Anuncio | null>(null);
  const fecharPrevia = useCallback(() => setPrevia(null), []);
  const fecharLeads = useCallback(() => setLeads(null), []);
  const lista = useMemo(() => {
    const crm = r.dado?.crm ?? {};
    let l = (r.dado?.anuncios ?? []).slice();
    if (filtro === 'ativos') l = l.filter((a) => a.status === 'ACTIVE');
    if (filtro === 'video') l = l.filter((a) => a.video);
    if (filtro === 'imagem') l = l.filter((a) => !a.video);
    const v = (a: Anuncio) => ordem === 'cpl' ? (a.cpl ?? 9e9) : ordem === 'consultas' ? -(crm[a.ad_id]?.consultas ?? 0) : -(a[ordem] as number)
    return l.sort((a, b) => Number(!!a.pendente) - Number(!!b.pendente) || v(a) - v(b));
  }, [r.dado, ordem, filtro]);
  if (sem) return sem;
  if (r.carregando) return <Carregando texto="Buscando os criativos na Meta…" />;
  if (r.erro && !r.dado) return <Erro texto={r.erro} />;
  const ads = r.dado?.anuncios ?? [];
  const contagem = { escalar: ads.filter((a) => a.veredito === 'escalar').length, ajustar: ads.filter((a) => a.veredito === 'ajustar').length, renovar: ads.filter((a) => a.veredito === 'renovar').length };
  return (
    <div className="ma-pilha">
      <div className="ma-linha-tit">
        <div className="ma-resumo-cri">
          <span><b>{ads.filter((a) => !a.pendente).length}</b> anúncios com veiculação</span>
          {contagem.escalar > 0 && <span className="cx-tag boa">{contagem.escalar} para escalar</span>}
          {contagem.ajustar > 0 && <span className="cx-tag atencao">{contagem.ajustar} para ajustar</span>}
          {contagem.renovar > 0 && <span className="cx-tag atencao">{contagem.renovar} {contagem.renovar === 1 ? 'cansado' : 'cansados'}</span>}
        </div>
        <div className="ma-acoes">
          <select className="cx-input ma-curto" value={filtro} onChange={(e) => setFiltro(e.target.value as typeof filtro)} aria-label="Mostrar">
            <option value="todos">Todos</option><option value="ativos">Só ativos</option><option value="video">Só vídeos</option><option value="imagem">Só imagens</option>
          </select>
          <select className="cx-input ma-curto" value={ordem} onChange={(e) => setOrdem(e.target.value as typeof ordem)} aria-label="Ordenar">
            {ORDENS.map((o) => <option key={o.id} value={o.id}>{o.rot}</option>)}
          </select>
          <button type="button" className="cx-btn" onClick={() => void r.recarregar()} disabled={r.atualizando} title="Buscar de novo na Meta">
            {r.atualizando ? <Loader2 className="ma-gira" aria-hidden="true" /> : <RefreshCw aria-hidden="true" />} Atualizar
          </button>
        </div>
      </div>
      {lista.length === 0 ? <p className="ma-sem">Nenhum anúncio com veiculação no período.</p> : (
        <div className="ma-criativos">
          {lista.map((a) => <Cartao key={a.ad_id} ad={a} crm={r.dado?.crm[a.ad_id]} etapas={r.dado?.etapas ?? []} aoVer={() => setPrevia(a)} aoLeads={() => setLeads(a)} />)}
        </div>
      )}
      {previa && <Previa ad={previa} aoFechar={fecharPrevia} />}
      {leads && <LeadsDoAnuncio ad={leads} etapas={r.dado?.etapas ?? []} aoFechar={fecharLeads} />}
    </div>
  );
};

export default MetaCriativos;

