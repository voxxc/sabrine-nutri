// CRM · quadro "Funil" dos leads (mesmo do CRM Solvenza): os leads em colunas pela etapa em que estão AGORA.
// Usado no Dashboard (clique num número ou numa barra do Funil comercial) e em Meta Ads › Criativos.
// A janela fica aberta por baixo da ficha: dá para abrir um lead, fechar e seguir para o próximo.
import { useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import { useLocation } from 'react-router-dom';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { useAbrirFicha } from './fichaLink';
import { OFF_TRAFEGO, origemDe, type CrmContato, type CrmEtapa, type CrmFunil, type CrmOrigem } from './crmClient';
import './leads-funil.css';

export const diaCurto = (d: string | null | undefined) => (d ? new Date(d).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit' }) : '—');

// ------------------------------------------------------------------ barra que se arrasta (no lugar da nativa)
const BarraColunas = ({ alvo, dep }: { alvo: RefObject<HTMLDivElement>; dep: string }) => {
  const trilho = useRef<HTMLDivElement>(null);
  const [m, setM] = useState({ vis: 1, pos: 0 }); // fração visível · posição (0..1)
  useEffect(() => {
    const el = alvo.current;
    if (!el) return;
    const upd = () => {
      const max = el.scrollWidth - el.clientWidth;
      setM({ vis: el.scrollWidth ? el.clientWidth / el.scrollWidth : 1, pos: max > 0 ? el.scrollLeft / max : 0 });
    };
    upd();
    el.addEventListener('scroll', upd, { passive: true });
    const ro = new ResizeObserver(upd);
    ro.observe(el);
    return () => { el.removeEventListener('scroll', upd); ro.disconnect(); };
  }, [alvo, dep]);
  if (m.vis >= 0.995) return null; // cabe tudo
  const larg = Math.max(m.vis * 100, 10);
  const arrastar = (e: React.PointerEvent) => {
    const el = alvo.current, tr = trilho.current;
    if (!el || !tr) return;
    e.preventDefault(); e.stopPropagation();
    const x0 = e.clientX, s0 = el.scrollLeft;
    const fator = (el.scrollWidth - el.clientWidth) / (tr.clientWidth * (1 - larg / 100) || 1);
    const mover = (ev: PointerEvent) => { el.scrollLeft = s0 + (ev.clientX - x0) * fator; };
    const soltar = () => {
      window.removeEventListener('pointermove', mover); window.removeEventListener('pointerup', soltar); window.removeEventListener('pointercancel', soltar);
      document.body.style.userSelect = '';
    };
    document.body.style.userSelect = 'none';
    window.addEventListener('pointermove', mover); window.addEventListener('pointerup', soltar); window.addEventListener('pointercancel', soltar);
  };
  const pular = (e: React.PointerEvent) => {
    const el = alvo.current, tr = trilho.current;
    if (!el || !tr || e.target !== tr) return;
    const r = tr.getBoundingClientRect();
    el.scrollTo({ left: ((e.clientX - r.left) / r.width) * el.scrollWidth - el.clientWidth / 2, behavior: 'smooth' });
  };
  const passo = (dir: 1 | -1) => alvo.current?.scrollBy({ left: dir * 236, behavior: 'smooth' });
  return (
    <div className="lj-barra">
      <button type="button" aria-label="Colunas anteriores" disabled={m.pos <= 0.001} onClick={() => passo(-1)}><ChevronLeft aria-hidden="true" /></button>
      <div ref={trilho} className="lj-trilho" onPointerDown={pular}>
        <div className="lj-pegador" title="Arraste para os lados" onPointerDown={arrastar} style={{ width: `${larg}%`, left: `${m.pos * (100 - larg)}%` }}><i /><i /><i /></div>
      </div>
      <button type="button" aria-label="Próximas colunas" disabled={m.pos >= 0.999} onClick={() => passo(1)}><ChevronRight aria-hidden="true" /></button>
    </div>
  );
};

// ------------------------------------------------------------------ colunas
export type ColunaLeads = {
  id: string; nome: string; cor: string | null; ordem: number; quadro?: string;
  itens: { key: string; contatoId: string | null; nome: string; data: string | null; extra?: ReactNode; linha?: string }[];
};
export const LeadsFunil = ({ colunas, onAbrir, selecionado }: { colunas: ColunaLeads[]; onAbrir: (id: string) => void; selecionado?: string | null }) => {
  const rolagem = useRef<HTMLDivElement>(null);
  return (
    <div className="lj-funil">
      <div className="lj-colunas" ref={rolagem}>
        {colunas.map((c, i) => (
          <section key={c.id} className="lj-coluna" aria-label={`${c.nome}: ${c.itens.length}`}>
            <i className={`crm-cor ${c.cor ?? ''}`} aria-hidden="true" />
            <header>
              {c.quadro && (i === 0 || colunas[i - 1].quadro !== c.quadro) && <small>{c.quadro}</small>}
              <p><b title={c.nome}>{c.nome}</b><span>{c.itens.length}</span></p>
            </header>
            <div className="lj-cartoes">
              {c.itens.map((d) => (
                <button key={d.key} type="button" disabled={!d.contatoId} className={d.contatoId && d.contatoId === selecionado ? 'sel' : ''}
                  title={d.contatoId ? 'Abrir ficha' : 'Lead sem contato no CRM'} onClick={() => d.contatoId && onAbrir(d.contatoId)}>
                  <b>{d.nome}</b>
                  <span>{diaCurto(d.data)}{d.extra}</span>
                  {d.linha && <small>{d.linha}</small>}
                </button>
              ))}
            </div>
          </section>
        ))}
      </div>
      <BarraColunas alvo={rolagem} dep={colunas.map((c) => `${c.id}:${c.itens.length}`).join('|')} />
    </div>
  );
};

/** Troca Funil × Lista. */
export type VisaoLeads = 'funil' | 'lista';
export const TrocaVisao = ({ valor, onChange }: { valor: VisaoLeads; onChange: (v: VisaoLeads) => void }) => (
  <div className="lj-troca" role="tablist" aria-label="Visualização">
    {([['funil', 'Funil'], ['lista', 'Lista']] as const).map(([k, t]) => (
      <button key={k} type="button" role="tab" aria-selected={valor === k} onClick={() => onChange(k)}>{t}</button>
    ))}
  </div>
);

// ------------------------------------------------------------------ janela
/** Janela larga que fica POR BAIXO da ficha: Esc fecha primeiro a ficha, depois ela. */
export const JanelaLarga = ({ titulo, cabecalho, larga, aoFechar, children }: { titulo: string; cabecalho: ReactNode; larga?: boolean; aoFechar: () => void; children: ReactNode }) => {
  const ref = useRef<HTMLDivElement>(null);
  const fechar = useRef(aoFechar);
  fechar.current = aoFechar;
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('.fc-painel, .cx-janela-fundo')) fechar.current(); };
    document.addEventListener('keydown', k);
    const antes = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    ref.current?.focus();
    return () => { document.removeEventListener('keydown', k); document.body.style.overflow = antes; };
  }, []);
  return (
    <div className="lj-fundo" onClick={aoFechar}>
      <div className={`lj-janela ${larga ? 'larga' : ''}`} role="dialog" aria-modal="true" aria-label={titulo} tabIndex={-1} ref={ref} onClick={(e) => e.stopPropagation()}>
        <div className="lj-cab">{cabecalho}</div>
        <button type="button" className="lj-x" onClick={aoFechar} aria-label="Fechar"><X aria-hidden="true" /></button>
        {children}
      </div>
    </div>
  );
};

export type LeadDaJanela = { contato: CrmContato; data: string | null; valor?: number };

export const JanelaLeads = ({ titulo, leads, etapas, funis, origens, comTotal, fmt, aoFechar }: {
  titulo: string; leads: LeadDaJanela[]; etapas: CrmEtapa[]; funis: CrmFunil[]; origens: CrmOrigem[];
  comTotal?: boolean; fmt: (v: number) => string; aoFechar: () => void;
}) => {
  const abrir = useAbrirFicha();
  const aberta = new URLSearchParams(useLocation().search).get('ficha');
  const [visao, setVisao] = useState<VisaoLeads>('funil');
  const [aba, setAba] = useState('todos');

  const todos = useMemo(() => leads
    .map((l) => ({ ...l, origem: origemDe(l.contato, origens) }))
    .sort((a, b) => (b.data ?? '').localeCompare(a.data ?? '')), [leads, origens]);
  const n = (id: string) => todos.filter((l) => l.origem.id === id).length;
  // todas as origens sempre à vista (a desativada só aparece se ainda tiver lead)
  const abas = [...origens.filter((o) => o.ativo || n(o.id) > 0).map((o) => ({ id: o.id, rot: o.nome })), { id: 'off', rot: OFF_TRAFEGO }].map((a) => ({ ...a, n: n(a.id) }));
  const visiveis = aba === 'todos' ? todos : todos.filter((l) => l.origem.id === aba);

  const colunas = useMemo(() => {
    const m = new Map<string, ColunaLeads>();
    visiveis.forEach((l) => {
      const e = etapas.find((x) => x.id === l.contato.etapa_id);
      const f = funis.find((x) => x.id === e?.funil_id);
      const id = e?.id ?? 'sem';
      if (!m.has(id)) m.set(id, { id, nome: e?.nome ?? 'Sem etapa', cor: e?.cor ?? null, ordem: e ? (f?.ordem ?? 0) * 1000 + e.ordem : 1e9, quadro: f?.nome, itens: [] });
      m.get(id)!.itens.push({
        key: l.contato.id, contatoId: l.contato.id, nome: l.contato.nome, data: l.data,
        extra: l.valor ? <em> · {fmt(l.valor)}</em> : null,
        linha: [l.contato.crianca_nome, l.origem.nome].filter(Boolean).join(' · '),
      });
    });
    return [...m.values()].sort((a, b) => a.ordem - b.ordem);
  }, [visiveis, etapas, funis, fmt]);
  const nomeEtapa = (c: CrmContato) => etapas.find((e) => e.id === c.etapa_id)?.nome ?? 'Sem etapa';

  return (
    <JanelaLarga titulo={`Leads: ${titulo}`} larga={visao === 'funil'} aoFechar={aoFechar} cabecalho={(
      <>
        <h2>Leads · {titulo}<span>{visiveis.length}</span>{comTotal && <strong>total {fmt(visiveis.reduce((s, l) => s + (l.valor ?? 0), 0))}</strong>}</h2>
        <TrocaVisao valor={visao} onChange={setVisao} />
      </>
    )}>
      <div className="lj-abas" role="tablist" aria-label="Origem dos leads">
        {[...abas, { id: 'todos', rot: 'Todos', n: todos.length }].map((a) => (
          <button key={a.id} type="button" role="tab" aria-selected={aba === a.id} onClick={() => setAba(a.id)}>{a.rot} <span>{a.n}</span></button>
        ))}
      </div>
      {visiveis.length === 0 ? <p className="lj-vazio">Nenhum lead nesta origem e período.</p>
        : visao === 'funil' ? <LeadsFunil colunas={colunas} onAbrir={abrir} selecionado={aberta} /> : (
          <ul className="lj-lista">
            {visiveis.map((l) => (
              <li key={l.contato.id} className={aberta === l.contato.id ? 'sel' : ''}>
                <div>
                  <b>{l.contato.nome}</b>
                  <small>{[diaCurto(l.data), l.contato.crianca_nome, l.origem.nome, nomeEtapa(l.contato)].filter(Boolean).join(' · ')}{l.valor ? <em> · {fmt(l.valor)}</em> : null}</small>
                </div>
                <button type="button" className="cx-btn" onClick={() => abrir(l.contato.id)}>Ver ficha</button>
              </li>
            ))}
          </ul>
        )}
    </JanelaLarga>
  );
};
