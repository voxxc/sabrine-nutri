// "Ver como": o admin escolhe uma família (ou a visão genérica de cliente) e passa a ver o NeuroPaladar
// exatamente como ela vê — só visualização, nada é gravado. Botão discreto no fim da barra de cima.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Eye, Search, UserRound, Users, X } from 'lucide-react';
import { np } from './npClient';
import { useNpAuth } from './NpAuthContext';
import './np-ver-como.css';

type Familia = { user_id: string; nome: string; email: string | null; criancas: string[] };
const sem = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export const NpVerComoBotao = ({ rotulo = 'Ver como' }: { rotulo?: string }) => {
  const { iniciarVerComo, verComo } = useNpAuth();
  const nav = useNavigate();
  const [aberto, setAberto] = useState(false);
  const [busca, setBusca] = useState('');
  const [familias, setFamilias] = useState<Familia[] | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const campo = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!aberto) return;
    setTimeout(() => campo.current?.focus(), 60);
    if (familias === null) {
      void Promise.all([
        np.from('np_perfis').select('user_id, nome, email').eq('papel', 'familia').eq('status', 'ativo').order('nome'),
        np.from('np_vinculos').select('user_id, paciente:np_pacientes(nome)'),
      ]).then(([p, v]: [{ data: { user_id: string; nome: string; email: string | null }[] | null }, { data: { user_id: string; paciente: { nome: string } | null }[] | null }]) => {
        const filhos: Record<string, string[]> = {};
        for (const x of v.data ?? []) if (x.paciente) (filhos[x.user_id] ??= []).push(x.paciente.nome);
        setFamilias((p.data ?? []).map((f) => ({ ...f, criancas: filhos[f.user_id] ?? [] })));
      });
    }
    const fora = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setAberto(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setAberto(false); };
    document.addEventListener('mousedown', fora); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', fora); document.removeEventListener('keydown', esc); };
  }, [aberto, familias]);

  const lista = useMemo(() => {
    const q = sem(busca.trim());
    const l = familias ?? [];
    return q ? l.filter((f) => sem([f.nome, f.email ?? '', ...f.criancas].join(' ')).includes(q)) : l;
  }, [familias, busca]);

  const escolher = (user_id: string | null, nome: string, detalhe?: string) => {
    setAberto(false); setBusca('');
    iniciarVerComo({ user_id, nome, detalhe });
    nav('/app');
  };

  return (
    <div className="vc" ref={ref}>
      <button type="button" className={`vc-botao ${aberto ? 'aberto' : ''}`} onClick={() => setAberto((v) => !v)} aria-expanded={aberto} title="Ver a plataforma como uma família vê">
        <Eye className="vc-ico" /> {rotulo}
      </button>
      {aberto && (
        <div className="vc-caixa" role="dialog" aria-label="Ver como">
          <label className="vc-busca">
            <Search className="vc-ico" />
            <input ref={campo} value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar família ou criança…" />
            {busca && <button type="button" onClick={() => setBusca('')} aria-label="Limpar"><X className="vc-ico" /></button>}
          </label>
          <div className="vc-lista">
            {!busca && (
              <button type="button" className={`vc-item ${verComo && !verComo.user_id ? 'atual' : ''}`} onClick={() => escolher(null, 'Cliente', 'visão genérica')}>
                <span className="vc-av"><Users className="vc-ico" /></span>
                <span><b>Visão cliente</b><small>Genérica: uma família sem criança vinculada</small></span>
              </button>
            )}
            {familias === null ? <p className="vc-vazio">Carregando…</p>
              : lista.length === 0 ? <p className="vc-vazio">{busca ? 'Nenhuma família encontrada.' : 'Nenhuma família cadastrada ainda.'}</p>
                : lista.map((f) => {
                  const det = f.criancas.length ? `${f.criancas.length === 1 ? 'Criança' : 'Crianças'}: ${f.criancas.join(', ')}` : 'Sem criança vinculada';
                  return (
                    <button key={f.user_id} type="button" className={`vc-item ${verComo?.user_id === f.user_id ? 'atual' : ''}`} onClick={() => escolher(f.user_id, f.nome, det)}>
                      <span className="vc-av"><UserRound className="vc-ico" /></span>
                      <span><b>{f.nome}</b><small>{det}</small></span>
                    </button>
                  );
                })}
          </div>
        </div>
      )}
    </div>
  );
};

/** Faixa no topo enquanto o admin está vendo como uma família. */
export const NpVerComoFaixa = () => {
  const { verComo, sairVerComo } = useNpAuth();
  const nav = useNavigate();
  if (!verComo) return null;
  return (
    <div className="vc-faixa" role="status">
      <span className="vc-faixa-txt"><Eye className="vc-ico" /> Vendo como <b>{verComo.nome}</b>{verComo.detalhe ? <small> · {verComo.detalhe}</small> : null}<em>só visualização</em></span>
      <span className="vc-faixa-acoes">
        <NpVerComoBotao rotulo="Trocar" />
        <button type="button" className="vc-sair" onClick={() => { sairVerComo(); nav('/app'); }}>Voltar à administração</button>
      </span>
    </div>
  );
};
