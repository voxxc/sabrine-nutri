// CRM · configurações (só admin): funis, etapas e origens.
import { useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { useNpAuth } from '@/terapia/NpAuthContext';
import { CorEtapa } from './CrmUi';
import { CrmSecao } from './CrmConfigLayout';
import { carregarConfig, CORES_ETAPA, crm, TIPO_ETAPA_ROTULO, type CrmEtapa, type CrmFunil, type CrmOrigem, type CrmTipoEtapa } from './crmClient';
import { confirmar, perguntar } from '@/lib/dialogo';

const CrmConfigKanban = () => {
  const { ehAdmin } = useNpAuth();
  const [funis, setFunis] = useState<CrmFunil[]>([]);
  const [etapas, setEtapas] = useState<CrmEtapa[]>([]);
  const [origens, setOrigens] = useState<CrmOrigem[]>([]);
  const [funilId, setFunilId] = useState('');
  const [msg, setMsg] = useState<{ tipo: 'ok' | 'erro'; texto: string } | null>(null);
  const [novaEtapa, setNovaEtapa] = useState('');
  const [novaOrigem, setNovaOrigem] = useState('');

  const recarregar = async () => {
    const c = await carregarConfig();
    setFunis(c.funis); setEtapas(c.etapas); setOrigens(c.origens);
    setFunilId((a) => (c.funis.some((f) => f.id === a) ? a : c.funis.find((f) => f.padrao)?.id ?? c.funis[0]?.id ?? ''));
  };
  useEffect(() => { void recarregar(); }, []);

  if (!ehAdmin) return <Navigate to="/crm" replace />;

  const erro = (texto: string) => setMsg({ tipo: 'erro', texto });
  const ok = (texto: string) => setMsg({ tipo: 'ok', texto });
  const funil = funis.find((f) => f.id === funilId);
  const lista = etapas.filter((e) => e.funil_id === funilId).sort((a, b) => a.ordem - b.ordem);

  // ---------------------------------------------------------------- etapas
  const salvarEtapa = async (e: CrmEtapa, patch: Partial<CrmEtapa>) => {
    setEtapas((l) => l.map((x) => (x.id === e.id ? { ...x, ...patch } : x)));
    const { error } = await crm.from('crm_etapas').update(patch).eq('id', e.id);
    if (error) { erro('Não foi possível salvar a etapa.'); void recarregar(); }
  };
  const mover = async (i: number, d: -1 | 1) => {
    const a = lista[i]; const b = lista[i + d];
    if (!a || !b) return;
    setEtapas((l) => l.map((x) => (x.id === a.id ? { ...x, ordem: b.ordem } : x.id === b.id ? { ...x, ordem: a.ordem } : x)));
    const r = await Promise.all([
      crm.from('crm_etapas').update({ ordem: b.ordem }).eq('id', a.id),
      crm.from('crm_etapas').update({ ordem: a.ordem }).eq('id', b.id),
    ]);
    if (r.some((x: { error: unknown }) => x.error)) { erro('Não foi possível reordenar.'); void recarregar(); }
  };
  const criarEtapa = async () => {
    const nome = novaEtapa.trim();
    if (!nome || !funilId) return;
    const ordem = (lista[lista.length - 1]?.ordem ?? 0) + 1;
    const { data, error } = await crm.from('crm_etapas').insert({ funil_id: funilId, nome, ordem, cor: 'areia' }).select('*').single();
    if (error || !data) { erro('Não foi possível criar a etapa.'); return; }
    setEtapas((l) => [...l, data as CrmEtapa]);
    setNovaEtapa('');
  };
  const apagarEtapa = async (e: CrmEtapa) => {
    const { count } = await crm.from('crm_contatos').select('id', { count: 'exact', head: true }).eq('etapa_id', e.id);
    if (count) { erro(`"${e.nome}" tem ${count} ${count === 1 ? 'contato' : 'contatos'}. Mova-os para outra etapa antes de apagar.`); return; }
    if (lista.length <= 1) { erro('O funil precisa de pelo menos uma etapa.'); return; }
    if (!await confirmar(`Apagar a etapa "${e.nome}"?`)) return;
    const { error } = await crm.from('crm_etapas').delete().eq('id', e.id);
    if (error) { erro('Não foi possível apagar a etapa.'); return; }
    setEtapas((l) => l.filter((x) => x.id !== e.id));
  };

  // ---------------------------------------------------------------- funis
  const criarFunil = async () => {
    const nome = await perguntar('Novo funil', { rotulo: 'Nome do funil', dica: 'Exemplos: Retorno, Grupo de pais.', ok: 'Criar funil' });
    if (!nome) return;
    const { data, error } = await crm.from('crm_funis').insert({ nome, ordem: (funis[funis.length - 1]?.ordem ?? 0) + 1 }).select('*').single();
    if (error || !data) { erro('Não foi possível criar o funil.'); return; }
    const f = data as CrmFunil;
    const etapasNovas = await crm.from('crm_etapas').insert([
      { funil_id: f.id, nome: 'Entrada', ordem: 1, cor: 'areia', tipo: 'aberta' },
      { funil_id: f.id, nome: 'Fechou', ordem: 2, cor: 'oliva', tipo: 'ganho' },
      { funil_id: f.id, nome: 'Não seguiu', ordem: 3, cor: 'damasco', tipo: 'perdido' },
    ]);
    await recarregar();
    setFunilId(f.id);
    if (etapasNovas.error) erro('O funil foi criado, mas sem etapas. Adicione as etapas abaixo.'); else ok('Funil criado com 3 etapas. Ajuste como quiser.');
  };
  const renomearFunil = async () => {
    if (!funil) return;
    const nome = await perguntar('Renomear funil', { rotulo: 'Nome do funil', inicial: funil.nome });
    if (!nome || nome === funil.nome) return;
    const { error } = await crm.from('crm_funis').update({ nome }).eq('id', funil.id);
    if (error) { erro('Não foi possível renomear.'); return; }
    setFunis((l) => l.map((x) => (x.id === funil.id ? { ...x, nome } : x)));
  };
  const tornarPadrao = async () => {
    if (!funil || funil.padrao) return;
    const atual = funis.find((f) => f.padrao);
    if (atual) await crm.from('crm_funis').update({ padrao: false }).eq('id', atual.id);
    const { error } = await crm.from('crm_funis').update({ padrao: true, arquivado: false }).eq('id', funil.id);
    if (error) erro('Não foi possível mudar o funil padrão.');
    await recarregar();
  };
  const arquivarFunil = async () => {
    if (!funil) return;
    if (funil.padrao && !funil.arquivado) { erro('Escolha outro funil como padrão antes de arquivar este.'); return; }
    const { error } = await crm.from('crm_funis').update({ arquivado: !funil.arquivado }).eq('id', funil.id);
    if (error) { erro('Não foi possível arquivar.'); return; }
    await recarregar();
  };

  // ---------------------------------------------------------------- origens
  const criarOrigem = async () => {
    const nome = novaOrigem.trim();
    if (!nome) return;
    const { data, error } = await crm.from('crm_origens').insert({ nome, ordem: (origens[origens.length - 1]?.ordem ?? 0) + 1 }).select('*').single();
    if (error || !data) { erro(error?.code === '23505' ? 'Já existe uma origem com esse nome.' : 'Não foi possível criar a origem.'); return; }
    setOrigens((l) => [...l, data as CrmOrigem]);
    setNovaOrigem('');
  };
  const salvarOrigem = async (o: CrmOrigem, patch: Partial<CrmOrigem>) => {
    setOrigens((l) => l.map((x) => (x.id === o.id ? { ...x, ...patch } : x)));
    const { error } = await crm.from('crm_origens').update(patch).eq('id', o.id);
    if (error) { erro('Não foi possível salvar a origem.'); void recarregar(); }
  };

  return (
    <>
      <CrmSecao titulo="Kanban" sub="Os funis do atendimento, as etapas (colunas) de cada um e de onde vêm os contatos." />
      {msg && <p className={msg.tipo === 'erro' ? 'cx-erro' : 'crm-ok'} role={msg.tipo === 'erro' ? 'alert' : 'status'}>{msg.texto}</p>}

      <div className="crm-config">
        <section className="cx-bloco">
          <div className="cx-bloco-cab">
            <h2>Funis e etapas</h2>
            <button type="button" className="cx-btn vazado" onClick={() => void criarFunil()}>Novo funil</button>
          </div>
          <div className="crm-filtros">
            <select className="cx-input" value={funilId} onChange={(e) => setFunilId(e.target.value)} aria-label="Funil">
              {funis.map((f) => <option key={f.id} value={f.id}>{f.nome}{f.padrao ? ' (padrão)' : ''}{f.arquivado ? ' (arquivado)' : ''}</option>)}
            </select>
            {funil && (
              <>
                <button type="button" className="crm-link" onClick={() => void renomearFunil()}>Renomear</button>
                {!funil.padrao && <button type="button" className="crm-link" onClick={() => void tornarPadrao()}>Tornar padrão</button>}
                <button type="button" className="crm-link" onClick={() => void arquivarFunil()}>{funil.arquivado ? 'Desarquivar' : 'Arquivar'}</button>
              </>
            )}
          </div>

          <ol className="crm-cfg-etapas">
            {lista.map((e, i) => (
              <li key={e.id}>
                <CorEtapa cor={e.cor} />
                <input className="cx-input" defaultValue={e.nome} maxLength={60} aria-label="Nome da etapa"
                  onBlur={(ev) => { const v = ev.target.value.trim(); if (v && v !== e.nome) void salvarEtapa(e, { nome: v }); }} />
                <select className="cx-input" value={e.cor} onChange={(ev) => void salvarEtapa(e, { cor: ev.target.value })} aria-label="Cor">
                  {CORES_ETAPA.map((c) => <option key={c.id} value={c.id}>{c.rot}</option>)}
                </select>
                <select className="cx-input" value={e.tipo} onChange={(ev) => void salvarEtapa(e, { tipo: ev.target.value as CrmTipoEtapa })} aria-label="Tipo">
                  {(Object.keys(TIPO_ETAPA_ROTULO) as CrmTipoEtapa[]).map((t) => <option key={t} value={t}>{TIPO_ETAPA_ROTULO[t]}</option>)}
                </select>
                <span className="crm-cfg-setas">
                  <button type="button" onClick={() => void mover(i, -1)} disabled={i === 0} aria-label="Subir">↑</button>
                  <button type="button" onClick={() => void mover(i, 1)} disabled={i === lista.length - 1} aria-label="Descer">↓</button>
                </span>
                <button type="button" className="crm-ev-x" onClick={() => void apagarEtapa(e)} aria-label={`Apagar ${e.nome}`}>×</button>
              </li>
            ))}
          </ol>
          <form className="crm-cfg-nova" onSubmit={(ev) => { ev.preventDefault(); void criarEtapa(); }}>
            <input className="cx-input" value={novaEtapa} onChange={(e) => setNovaEtapa(e.target.value)} placeholder="Nova etapa" maxLength={60} aria-label="Nova etapa" />
            <button type="submit" className="cx-btn cheio" disabled={!novaEtapa.trim()}>Adicionar</button>
          </form>
          <p className="cx-dica-esq">"Fechou" marca a data de fechamento e conta na conversão; "Não seguiu" pede o motivo na ficha.</p>
        </section>

        <section className="cx-bloco">
          <div className="cx-bloco-cab"><h2>Origens</h2></div>
          <ul className="crm-cfg-origens">
            {origens.map((o) => (
              <li key={o.id} className={o.ativo ? '' : 'inativa'}>
                <input className="cx-input" defaultValue={o.nome} maxLength={60} aria-label="Nome da origem"
                  onBlur={(ev) => { const v = ev.target.value.trim(); if (v && v !== o.nome) void salvarOrigem(o, { nome: v }); }} />
                <label className="crm-check"><input type="checkbox" checked={o.ativo} onChange={(ev) => void salvarOrigem(o, { ativo: ev.target.checked })} /> Em uso</label>
              </li>
            ))}
          </ul>
          <form className="crm-cfg-nova" onSubmit={(ev) => { ev.preventDefault(); void criarOrigem(); }}>
            <input className="cx-input" value={novaOrigem} onChange={(e) => setNovaOrigem(e.target.value)} placeholder="Nova origem" maxLength={60} aria-label="Nova origem" />
            <button type="submit" className="cx-btn cheio" disabled={!novaOrigem.trim()}>Adicionar</button>
          </form>
          <p className="cx-dica-esq">Desmarcar "Em uso" esconde a origem dos cadastros novos sem mexer nos contatos antigos.</p>
        </section>
      </div>
    </>
  );
};

export default CrmConfigKanban;
