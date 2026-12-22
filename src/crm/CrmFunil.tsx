// CRM · Funil (kanban). Arrastar o card muda a etapa na hora (UI otimista) e grava em seguida.
import { useCallback, useEffect, useMemo, useState, type DragEvent } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { useNpAuth } from '@/terapia/NpAuthContext';
import { CorEtapa, CrmCabecalho, CrmNovoContato } from './CrmUi';
import { useAbrirFicha, useContatoMudou } from './fichaLink';
import {
  carregarConfig, carregarContatos, carregarPessoas, crm, diasDesde, dinheiro, idadeTexto, linkWhatsApp, posicaoEntre,
  telefoneBonito, type CrmContato, type CrmEtapa, type CrmFunil as Funil, type CrmOrigem, type CrmPessoa,
} from './crmClient';

const iniciais = (nome: string) =>
  nome.trim().split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join('') || '·';
const LS_FUNIL = 'crm-funil-atual';

const CrmFunil = () => {
  const { ehCrm, user } = useNpAuth();
  const abrirFicha = useAbrirFicha();
  const [funis, setFunis] = useState<Funil[]>([]);
  const [etapas, setEtapas] = useState<CrmEtapa[]>([]);
  const [origens, setOrigens] = useState<CrmOrigem[]>([]);
  const [pessoas, setPessoas] = useState<CrmPessoa[]>([]);
  const [funilId, setFunilId] = useState<string>(() => localStorage.getItem(LS_FUNIL) ?? '');
  const [contatos, setContatos] = useState<CrmContato[] | null>(null);
  const [busca, setBusca] = useState('');
  const [so, setSo] = useState<'todos' | 'meus'>('todos');
  const [novo, setNovo] = useState<{ etapa?: string } | null>(null);
  const [arrastando, setArrastando] = useState<string | null>(null);
  const [alvo, setAlvo] = useState<{ etapa: string; antesDe: string | null } | null>(null);
  const [erro, setErro] = useState('');

  useEffect(() => {
    void Promise.all([carregarConfig(), carregarPessoas()]).then(([c, p]) => {
      setFunis(c.funis); setEtapas(c.etapas); setOrigens(c.origens); setPessoas(p);
      const ativos = c.funis.filter((f) => !f.arquivado);
      setFunilId((atual) => (ativos.some((f) => f.id === atual) ? atual : ativos.find((f) => f.padrao)?.id ?? ativos[0]?.id ?? ''));
    });
  }, []);

  useEffect(() => {
    if (!funilId) return;
    localStorage.setItem(LS_FUNIL, funilId);
    setContatos(null);
    void carregarContatos({ funil: funilId }).then(setContatos);
  }, [funilId]);

  // o que muda na ficha lateral aparece no quadro na hora
  useContatoMudou(useCallback(({ id, contato }) => setContatos((l) => {
    if (!l) return l;
    const resto = l.filter((x) => x.id !== id);
    return contato && contato.funil_id === funilId && !contato.arquivado_em ? [...resto, contato] : resto;
  }), [funilId]));

  const colunas = useMemo(() => etapas.filter((e) => e.funil_id === funilId).sort((a, b) => a.ordem - b.ordem), [etapas, funilId]);
  const origemNome = useMemo(() => Object.fromEntries(origens.map((o) => [o.id, o.nome])), [origens]);
  const pessoaNome = useMemo(() => Object.fromEntries(pessoas.map((p) => [p.user_id, p.nome])), [pessoas]);

  const visiveis = useMemo(() => {
    const t = busca.trim().toLowerCase();
    const tDig = t.replace(/\D/g, '');
    return (contatos ?? []).filter((c) => {
      if (so === 'meus' && c.responsavel_id !== user?.id) return false;
      if (!t) return true;
      return [c.nome, c.crianca_nome, c.email, c.queixa].some((v) => v?.toLowerCase().includes(t))
        || (tDig.length >= 4 && (c.telefone_digitos ?? '').includes(tDig));
    });
  }, [contatos, busca, so, user]);

  const resumo = useMemo(() => {
    const tipo = Object.fromEntries(colunas.map((e) => [e.id, e.tipo]));
    const todos = contatos ?? [];
    const abertos = todos.filter((c) => tipo[c.etapa_id] === 'aberta');
    const ganhos = todos.filter((c) => tipo[c.etapa_id] === 'ganho');
    const perdidos = todos.filter((c) => tipo[c.etapa_id] === 'perdido');
    const novos30 = todos.filter((c) => (diasDesde(c.created_at) ?? 99) <= 30).length;
    const mes = new Date(); mes.setDate(1); mes.setHours(0, 0, 0, 0);
    const ganhosMes = ganhos.filter((c) => c.fechado_em && new Date(c.fechado_em) >= mes);
    const taxa = ganhos.length + perdidos.length ? Math.round((ganhos.length / (ganhos.length + perdidos.length)) * 100) : null;
    return {
      abertos: abertos.length,
      previsto: abertos.reduce((s, c) => s + (c.valor_previsto ?? 0), 0),
      novos30,
      ganhosMes: ganhosMes.length,
      valorMes: ganhosMes.reduce((s, c) => s + (c.valor_fechado ?? c.valor_previsto ?? 0), 0),
      taxa,
    };
  }, [contatos, colunas]);

  if (!ehCrm) return <Navigate to="/app" replace />;

  // ---------------------------------------------------------------- arrastar e soltar
  const aoArrastar = (e: DragEvent, id: string) => {
    e.dataTransfer.setData('text/plain', id);
    e.dataTransfer.effectAllowed = 'move';
    setArrastando(id);
  };
  const sobreColuna = (e: DragEvent, etapa: string) => {
    e.preventDefault();
    // acha o card logo abaixo do ponteiro para soltar entre os dois
    const cards = Array.from((e.currentTarget as HTMLElement).querySelectorAll<HTMLElement>('[data-card]'))
      .filter((el) => el.dataset.card !== arrastando);
    const antes = cards.find((el) => { const r = el.getBoundingClientRect(); return e.clientY < r.top + r.height / 2; });
    const antesDe = antes?.dataset.card ?? null;
    if (alvo?.etapa !== etapa || alvo.antesDe !== antesDe) setAlvo({ etapa, antesDe });
  };
  const soltar = async (e: DragEvent, etapa: string) => {
    e.preventDefault();
    const id = e.dataTransfer.getData('text/plain') || arrastando;
    const antesDe = alvo?.etapa === etapa ? alvo.antesDe : null;
    setArrastando(null); setAlvo(null);
    if (!id || !contatos) return;
    const card = contatos.find((c) => c.id === id);
    if (!card) return;
    const coluna = contatos.filter((c) => c.etapa_id === etapa && c.id !== id).sort((a, b) => a.posicao - b.posicao);
    const i = antesDe ? coluna.findIndex((c) => c.id === antesDe) : coluna.length;
    const posicao = posicaoEntre(coluna[i - 1]?.posicao ?? null, coluna[i]?.posicao ?? null);
    if (card.etapa_id === etapa && Math.abs(card.posicao - posicao) < 1e-9) return;
    const antesCard = { ...card };
    const agora = new Date().toISOString();
    setContatos((l) => (l ?? []).map((c) => (c.id === id
      ? { ...c, etapa_id: etapa, posicao, etapa_desde: c.etapa_id === etapa ? c.etapa_desde : agora }
      : c)));
    setErro('');
    const { error } = await crm.from('crm_contatos').update({ etapa_id: etapa, posicao }).eq('id', id);
    if (error) {
      setContatos((l) => (l ?? []).map((c) => (c.id === id ? antesCard : c)));
      setErro('Não foi possível mover o card. Ele voltou para onde estava.');
    }
  };

  const funisAtivos = funis.filter((f) => !f.arquivado);

  return (
    <>
      <CrmCabecalho
        titulo="Pipelines" enfase="" atual="Pipelines"
        acoes={<button type="button" className="cx-btn cheio" onClick={() => setNovo({})} disabled={!colunas.length}>Novo contato</button>}
      />

      <div className="crm-resumo">
        <div><b>{resumo.abertos}</b><span>em andamento{resumo.previsto ? ` · ${dinheiro(resumo.previsto)}` : ''}</span></div>
        <div><b>{resumo.novos30}</b><span>novos em 30 dias</span></div>
        <div><b>{resumo.ganhosMes}</b><span>fecharam este mês{resumo.valorMes ? ` · ${dinheiro(resumo.valorMes)}` : ''}</span></div>
        <div><b>{resumo.taxa == null ? '—' : `${resumo.taxa}%`}</b><span>de conversão (fechou ÷ decidiu)</span></div>
      </div>

      <div className="crm-filtros">
        {funisAtivos.length > 1 && (
          <select className="cx-input" value={funilId} onChange={(e) => setFunilId(e.target.value)} aria-label="Funil">
            {funisAtivos.map((f) => <option key={f.id} value={f.id}>{f.nome}</option>)}
          </select>
        )}
        <input className="cx-input crm-busca" type="search" placeholder="Buscar por nome, criança, telefone…" value={busca} onChange={(e) => setBusca(e.target.value)} aria-label="Buscar" />
        <div className="crm-segmento" role="group" aria-label="Mostrar">
          <button type="button" aria-pressed={so === 'todos'} onClick={() => setSo('todos')}>Todos</button>
          <button type="button" aria-pressed={so === 'meus'} onClick={() => setSo('meus')}>Meus</button>
        </div>
      </div>

      {erro && <p className="cx-erro" role="alert">{erro}</p>}

      {contatos === null ? (
        <p className="cx-lead">Carregando…</p>
      ) : !colunas.length ? (
        <article className="cx-card"><h3>Este funil ainda não tem etapas</h3><p>Crie as etapas em <Link to="/crm/config/kanban">Configurações</Link>.</p></article>
      ) : (
        <div className="crm-quadro" style={{ ['--colunas' as string]: colunas.length }}>
          {colunas.map((col) => {
            const cards = visiveis.filter((c) => c.etapa_id === col.id).sort((a, b) => a.posicao - b.posicao);
            const soma = cards.reduce((s, c) => s + (c.valor_previsto ?? 0), 0);
            return (
              <section
                key={col.id}
                className={`crm-coluna ${col.tipo} ${alvo?.etapa === col.id ? 'alvo' : ''}`}
                onDragOver={(e) => sobreColuna(e, col.id)}
                onDragLeave={(e) => { if (!(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node)) setAlvo(null); }}
                onDrop={(e) => void soltar(e, col.id)}
                aria-label={col.nome}
              >
                <header className="crm-coluna-cab">
                  <CorEtapa cor={col.cor} />
                  <h2>{col.nome}</h2>
                  <span className="crm-conta">{cards.length}</span>
                  <button type="button" className="crm-mais" onClick={() => setNovo({ etapa: col.id })} aria-label={`Novo contato em ${col.nome}`}>+</button>
                </header>
                {soma > 0 && <p className="crm-coluna-soma">{dinheiro(soma)}</p>}
                <div className="crm-cards">
                  {cards.map((c) => {
                    const dias = diasDesde(c.etapa_desde) ?? 0;
                    const wa = linkWhatsApp(c.telefone);
                    const parado = col.tipo === 'aberta' && dias >= 7;
                    return (
                      <div key={c.id} className="crm-card-wrap">
                        {alvo?.etapa === col.id && alvo.antesDe === c.id && <div className="crm-marca-soltar" />}
                        <article
                          data-card={c.id}
                          className={`crm-card ${arrastando === c.id ? 'arrastando' : ''}`}
                          draggable
                          onDragStart={(e) => aoArrastar(e, c.id)}
                          onDragEnd={() => { setArrastando(null); setAlvo(null); }}
                          onClick={() => abrirFicha(c.id)}
                          onKeyDown={(e) => { if (e.key === 'Enter') abrirFicha(c.id); }}
                          tabIndex={0}
                          role="button"
                          aria-label={`${c.nome}${c.crianca_nome ? `, ${c.crianca_nome}` : ''}`}
                        >
                          <div className="crm-card-topo">
                            <b>{c.nome}</b>
                            {c.responsavel_id && <span className="crm-bolinha" title={pessoaNome[c.responsavel_id] ?? ''}>{iniciais(pessoaNome[c.responsavel_id] ?? '')}</span>}
                          </div>
                          {c.crianca_nome && <p className="crm-card-crianca">{c.crianca_nome}{c.crianca_nascimento ? ` · ${idadeTexto(c.crianca_nascimento)}` : ''}</p>}
                          {c.queixa && <p className="crm-card-queixa">{c.queixa}</p>}
                          <div className="crm-card-pe">
                            {c.origem_id && <span className="crm-chip">{origemNome[c.origem_id]}</span>}
                            {c.paciente_id && <span className="crm-chip paciente">Paciente</span>}
                            {c.valor_previsto ? <span className="crm-chip">{dinheiro(c.valor_previsto)}</span> : null}
                            <span className={`crm-dias ${parado ? 'parado' : ''}`} title="Dias nesta etapa">{dias === 0 ? 'hoje' : `${dias}d`}</span>
                            {wa && (
                              <a className="crm-wa" href={wa} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} title={`WhatsApp ${telefoneBonito(c.telefone)}`} aria-label="Abrir WhatsApp">
                                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20l1.3-4A8 8 0 1 1 8 18.8z" /><path d="M9 9.5c0 3 2.5 5.5 5.5 5.5l1-1.5-2-1-1 1c-1-.5-2-1.5-2.5-2.5l1-1-1-2z" /></svg>
                              </a>
                            )}
                          </div>
                        </article>
                      </div>
                    );
                  })}
                  {alvo?.etapa === col.id && alvo.antesDe === null && <div className="crm-marca-soltar" />}
                  {cards.length === 0 && <p className="crm-vazio">Arraste um card para cá</p>}
                </div>
              </section>
            );
          })}
        </div>
      )}

      {novo && (
        <CrmNovoContato
          funis={funis} etapas={etapas} origens={origens} pessoas={pessoas}
          funilInicial={funilId} etapaInicial={novo.etapa}
          aoFechar={() => setNovo(null)}
          aoCriar={(c) => { setNovo(null); if (c.funil_id === funilId) setContatos((l) => [...(l ?? []), c]); }}
        />
      )}
    </>
  );
};

export default CrmFunil;
