// NeuroPaladar · Configurações (visão da administração): abas sublinhadas como no CRM.
// Categorias das bibliotecas, objetivos das estratégias e a escada padrão de degraus.
import { useEffect, useState, type FormEvent } from 'react';
import { Navigate, NavLink, Outlet } from 'react-router-dom';
import { ArrowDown, ArrowUp, Settings, Trash2 } from 'lucide-react';
import { CrmSecao } from '@/crm/CrmConfigLayout';
import { np } from './npClient';
import { useNpAuth } from './NpAuthContext';
import { confirmar } from '@/lib/dialogo';

const ABAS = [
  { para: 'categorias', rot: 'Categorias' },
  { para: 'objetivos', rot: 'Objetivos' },
  { para: 'degraus', rot: 'Escada de degraus' },
];

export const NpConfigLayout = () => {
  const { ehEquipe } = useNpAuth();
  if (!ehEquipe) return <Navigate to="/app" replace />;
  return (
    <div className="cx-config">
      <h1 className="cx-config-titulo"><Settings className="cx-ico" /> Configurações do NeuroPaladar</h1>
      <nav className="cx-abas" aria-label="Seções das configurações">
        {ABAS.map((a) => <NavLink key={a.para} to={`/app/config/${a.para}`} className={({ isActive }) => (isActive ? 'ativo' : '')}>{a.rot}</NavLink>)}
      </nav>
      <Outlet />
    </div>
  );
};

// ------------------------------------------------------------------ lista editável (nome + ordem)
type Linha = { id: string; nome: string; ordem: number; descricao?: string | null };
const ListaEditavel = ({ tabela, filtro, extra, comDescricao, max }: {
  tabela: 'np_categorias' | 'np_objetivos' | 'np_degraus'; filtro?: Record<string, string | null>;
  extra?: Record<string, unknown>; comDescricao?: boolean; max?: number;
}) => {
  const [lista, setLista] = useState<Linha[] | null>(null);
  const [novo, setNovo] = useState({ nome: '', descricao: '' });
  const [erro, setErro] = useState('');
  const chave = JSON.stringify(filtro ?? {});

  useEffect(() => {
    setLista(null);
    let q = np.from(tabela).select('*').order('ordem');
    for (const [k, v] of Object.entries(filtro ?? {})) q = v === null ? q.is(k, null) : q.eq(k, v);
    void q.then(({ data }: { data: Linha[] | null }) => setLista(data ?? []));
  }, [tabela, chave]); // eslint-disable-line react-hooks/exhaustive-deps

  const adicionar = async (e: FormEvent) => {
    e.preventDefault();
    const nome = novo.nome.trim();
    if (!nome || !lista) return;
    if (max && lista.length >= max) { setErro(`No máximo ${max}.`); return; }
    setErro('');
    const ordem = (lista[lista.length - 1]?.ordem ?? 0) + 1;
    const temp: Linha = { id: `tmp-${Date.now()}`, nome, ordem, descricao: novo.descricao || null };
    setLista([...lista, temp]); setNovo({ nome: '', descricao: '' });
    const { data, error } = await np.from(tabela).insert({ nome, ordem, ...(comDescricao ? { descricao: novo.descricao || null } : {}), ...(extra ?? {}) }).select('*').single();
    if (error || !data) { setLista((l) => (l ?? []).filter((x) => x.id !== temp.id)); setErro(error?.code === '23505' ? 'Já existe um item com esse nome.' : 'Não foi possível salvar.'); return; }
    setLista((l) => (l ?? []).map((x) => (x.id === temp.id ? (data as Linha) : x)));
  };
  const renomear = async (x: Linha, campo: 'nome' | 'descricao', valor: string) => {
    const v = valor.trim();
    if ((x[campo] ?? '') === v || (campo === 'nome' && !v)) return;
    setLista((l) => (l ?? []).map((y) => (y.id === x.id ? { ...y, [campo]: v || null } : y)));
    const { error } = await np.from(tabela).update({ [campo]: v || null }).eq('id', x.id);
    if (error) setErro('Não foi possível salvar a alteração.');
  };
  const mover = async (i: number, d: -1 | 1) => {
    if (!lista) return;
    const a = lista[i], b = lista[i + d];
    if (!a || !b) return;
    const nova = [...lista]; nova[i] = { ...b, ordem: a.ordem }; nova[i + d] = { ...a, ordem: b.ordem };
    if (tabela === 'np_degraus') {
      // degrau = posição na escada (os alimentos guardam o número): troca o texto, não a posição
      const na = [...lista]; na[i] = { ...a, nome: b.nome, descricao: b.descricao }; na[i + d] = { ...b, nome: a.nome, descricao: a.descricao };
      setLista(na);
      await Promise.all([
        np.from(tabela).update({ nome: b.nome, descricao: b.descricao ?? null }).eq('id', a.id),
        np.from(tabela).update({ nome: a.nome, descricao: a.descricao ?? null }).eq('id', b.id),
      ]);
      return;
    }
    setLista(nova);
    await Promise.all([np.from(tabela).update({ ordem: b.ordem }).eq('id', a.id), np.from(tabela).update({ ordem: a.ordem }).eq('id', b.id)]);
  };
  const apagar = async (x: Linha) => {
    if (!await confirmar(`Apagar "${x.nome}"? Os conteúdos ligados a ele ficam sem essa marcação.`)) return;
    setLista((l) => (l ?? []).filter((y) => y.id !== x.id));
    const { error } = await np.from(tabela).delete().eq('id', x.id);
    if (error) setErro('Não foi possível apagar (pode estar em uso).');
  };

  if (!lista) return <p className="cx-vazio">Carregando…</p>;
  return (
    <div className="np-cfg-lista">
      {lista.length === 0 && <p className="cx-vazio">Nada cadastrado ainda.</p>}
      <ul>
        {lista.map((x, i) => (
          <li key={`${x.id}-${x.nome}-${x.descricao ?? ''}`}>
            <span className="np-cfg-ordem">{i + 1}</span>
            <div className="np-cfg-campos">
              <input className="cx-input" defaultValue={x.nome} aria-label="Nome" maxLength={80} onBlur={(e) => void renomear(x, 'nome', e.target.value)} />
              {comDescricao && <input className="cx-input" defaultValue={x.descricao ?? ''} placeholder="Descrição (opcional)" aria-label="Descrição" maxLength={240} onBlur={(e) => void renomear(x, 'descricao', e.target.value)} />}
            </div>
            <button type="button" className="cx-icone-btn" onClick={() => void mover(i, -1)} disabled={i === 0} aria-label="Subir"><ArrowUp className="cx-ico" /></button>
            <button type="button" className="cx-icone-btn" onClick={() => void mover(i, 1)} disabled={i === lista.length - 1} aria-label="Descer"><ArrowDown className="cx-ico" /></button>
            <button type="button" className="cx-icone-btn" onClick={() => void apagar(x)} aria-label="Apagar"><Trash2 className="cx-ico" /></button>
          </li>
        ))}
      </ul>
      <form className="np-cfg-novo" onSubmit={adicionar}>
        <input className="cx-input" value={novo.nome} onChange={(e) => setNovo({ ...novo, nome: e.target.value })} placeholder="Novo item" maxLength={80} />
        {comDescricao && <input className="cx-input" value={novo.descricao} onChange={(e) => setNovo({ ...novo, descricao: e.target.value })} placeholder="Descrição (opcional)" maxLength={240} />}
        <button type="submit" className="cx-btn cheio" disabled={!novo.nome.trim()}>Adicionar</button>
      </form>
      {erro && <p className="cx-erro">{erro}</p>}
    </div>
  );
};

// ------------------------------------------------------------------ abas
const TIPOS_CAT = [
  { tipo: 'receita', rot: 'Receitas' }, { tipo: 'video', rot: 'Vídeos' }, { tipo: 'mesa', rot: 'Organização à mesa' },
];
export const NpConfigCategorias = () => {
  const [tipo, setTipo] = useState('receita');
  return (
    <section className="cx-card np-cfg">
      <CrmSecao titulo="Categorias" sub="As divisões que aparecem dentro de cada biblioteca (ex.: Café da manhã, Lanches)." />
      <div className="cx-abas-pilula" role="tablist">
        {TIPOS_CAT.map((t) => <button key={t.tipo} type="button" role="tab" aria-selected={tipo === t.tipo} className={tipo === t.tipo ? 'ativo' : ''} onClick={() => setTipo(t.tipo)}>{t.rot}</button>)}
      </div>
      <ListaEditavel tabela="np_categorias" filtro={{ tipo }} extra={{ tipo }} />
    </section>
  );
};
export const NpConfigObjetivos = () => (
  <section className="cx-card np-cfg">
    <CrmSecao titulo="Objetivos" sub="Usados para marcar e filtrar a Biblioteca de estratégias (ex.: Aceitar texturas novas)." />
    <ListaEditavel tabela="np_objetivos" comDescricao />
  </section>
);
export const NpConfigDegraus = () => (
  <section className="cx-card np-cfg">
    <CrmSecao titulo="Escada de degraus" sub="Os passos padrão de aproximação de um alimento novo, do primeiro contato até comer. Até 12 degraus." />
    <ListaEditavel tabela="np_degraus" filtro={{ profissional_id: null }} comDescricao max={12} />
  </section>
);
