// Peças comuns do CRM: abas, cabeçalho, janela de novo contato.
import { useEffect, useState, type FormEvent } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { NpJanela, NpTrilha } from '@/terapia/NpUi';
import { useNpAuth } from '@/terapia/NpAuthContext';
import {
  acharDuplicado, crm, numeroOuNulo, posicaoEntre,
  type CrmContato, type CrmEtapa, type CrmFunil, type CrmOrigem, type CrmPessoa,
} from './crmClient';
import './crm.css';

export const CrmAbas = () => {
  const { ehAdmin } = useNpAuth();
  const abas = [
    { para: '/app/crm', rot: 'Funil', fim: true },
    { para: '/app/crm/conversas', rot: 'Conversas' },
    { para: '/app/crm/leads', rot: 'Leads' },
    { para: '/app/crm/contatos', rot: 'Contatos' },
    { para: '/app/crm/tarefas', rot: 'Tarefas' },
    ...(ehAdmin ? [{ para: '/app/crm/config', rot: 'Configurações' }] : []),
  ];
  return (
    <nav className="crm-abas" aria-label="Seções do CRM">
      {abas.map((a) => (
        <NavLink key={a.para} to={a.para} end={a.fim} className={({ isActive }) => (isActive ? 'ativo' : '')}>{a.rot}</NavLink>
      ))}
    </nav>
  );
};

export const CrmCabecalho = ({ titulo, enfase, atual, acoes }: { titulo: string; enfase: string; atual: string; acoes?: React.ReactNode }) => (
  <>
    <div className="np-titulo crm-titulo">
      <div>
        <NpTrilha itens={[{ rot: 'Início', para: '/app' }, { rot: 'CRM', para: '/app/crm' }, { rot: atual }]} />
        <h1>{titulo} <em>{enfase}</em></h1>
      </div>
      {acoes && <div className="crm-titulo-acoes">{acoes}</div>}
    </div>
    <CrmAbas />
  </>
);

export const CorEtapa = ({ cor }: { cor: string }) => <i className={`crm-cor ${cor}`} aria-hidden="true" />;

// ------------------------------------------------------------------ novo contato
type NovoProps = {
  funis: CrmFunil[];
  etapas: CrmEtapa[];
  origens: CrmOrigem[];
  pessoas: CrmPessoa[];
  funilInicial?: string;
  etapaInicial?: string;
  aoFechar: () => void;
  aoCriar: (c: CrmContato) => void;
};

export const CrmNovoContato = ({ funis, etapas, origens, pessoas, funilInicial, etapaInicial, aoFechar, aoCriar }: NovoProps) => {
  const { user } = useNpAuth();
  const nav = useNavigate();
  const funilPadrao = funilInicial ?? funis.find((f) => f.padrao && !f.arquivado)?.id ?? funis[0]?.id ?? '';
  const [f, setF] = useState({
    nome: '', telefone: '', email: '', crianca_nome: '', crianca_nascimento: '', queixa: '',
    origem_id: '', indicado_por: '', funil_id: funilPadrao, etapa_id: etapaInicial ?? '',
    responsavel_id: user?.id ?? '', valor_previsto: '',
  });
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [duplicado, setDuplicado] = useState<{ id: string; nome: string; crianca_nome: string | null } | null>(null);

  const etapasDoFunil = etapas.filter((e) => e.funil_id === f.funil_id);
  useEffect(() => {
    if (!etapasDoFunil.some((e) => e.id === f.etapa_id)) setF((x) => ({ ...x, etapa_id: etapasDoFunil[0]?.id ?? '' }));
  }, [f.funil_id]); // eslint-disable-line react-hooks/exhaustive-deps

  // avisa (sem bloquear) quando já existe alguém com o mesmo telefone/e-mail
  useEffect(() => {
    const t = setTimeout(() => { void acharDuplicado(f.telefone, f.email).then(setDuplicado); }, 400);
    return () => clearTimeout(t);
  }, [f.telefone, f.email]);

  const campo = (k: keyof typeof f) => ({
    value: f[k],
    onChange: (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value })),
  });

  const salvar = async (e: FormEvent) => {
    e.preventDefault();
    setErro('');
    if (f.nome.trim().length < 2) { setErro('Informe o nome de quem entrou em contato.'); return; }
    if (!f.telefone.trim() && !f.email.trim()) { setErro('Informe ao menos um telefone ou e-mail.'); return; }
    if (!f.etapa_id) { setErro('Escolha a etapa.'); return; }
    setEnviando(true);
    // vai para o fim da coluna
    const { data: ult } = await crm.from('crm_contatos').select('posicao').eq('etapa_id', f.etapa_id)
      .order('posicao', { ascending: false }).limit(1);
    const posicao = posicaoEntre(((ult ?? [])[0] as { posicao: number } | undefined)?.posicao ?? null, null);
    const { data, error } = await crm.from('crm_contatos').insert({
      nome: f.nome.trim(),
      telefone: f.telefone.trim() || null,
      email: f.email.trim().toLowerCase() || null,
      crianca_nome: f.crianca_nome.trim() || null,
      crianca_nascimento: f.crianca_nascimento || null,
      queixa: f.queixa.trim() || null,
      origem_id: f.origem_id || null,
      indicado_por: f.indicado_por.trim() || null,
      funil_id: f.funil_id,
      etapa_id: f.etapa_id,
      responsavel_id: f.responsavel_id || null,
      valor_previsto: numeroOuNulo(f.valor_previsto),
      posicao,
    }).select('*').single();
    setEnviando(false);
    if (error || !data) { setErro('Não foi possível salvar o contato. Tente de novo.'); return; }
    aoCriar(data as CrmContato);
  };

  const origemEhIndicacao = origens.find((o) => o.id === f.origem_id)?.nome.toLowerCase().startsWith('indica');

  return (
    <NpJanela titulo="Novo contato" aoFechar={aoFechar}>
      <form className="np-form crm-form" onSubmit={salvar}>
        <fieldset className="np-fieldset">
          <legend>Quem entrou em contato</legend>
          <div className="np-form-grade">
            <label className="np-campo"><span>Nome</span>
              <input className="np-input" {...campo('nome')} maxLength={120} autoFocus autoComplete="off" placeholder="Ex.: Ana (mãe)" />
            </label>
            <label className="np-campo"><span>WhatsApp / telefone</span>
              <input className="np-input" {...campo('telefone')} inputMode="tel" autoComplete="off" placeholder="(45) 99999-9999" />
            </label>
            <label className="np-campo"><span>E-mail</span>
              <input className="np-input" type="email" {...campo('email')} autoComplete="off" />
            </label>
            <label className="np-campo"><span>Origem</span>
              <select className="np-input" {...campo('origem_id')}>
                <option value="">—</option>
                {origens.filter((o) => o.ativo).map((o) => <option key={o.id} value={o.id}>{o.nome}</option>)}
              </select>
            </label>
            {origemEhIndicacao && (
              <label className="np-campo"><span>Indicado por</span>
                <input className="np-input" {...campo('indicado_por')} maxLength={120} />
              </label>
            )}
          </div>
          {duplicado && (
            <p className="np-aviso crm-duplicado">
              Já existe um contato com esse telefone ou e-mail: <b>{duplicado.nome}</b>
              {duplicado.crianca_nome ? ` (${duplicado.crianca_nome})` : ''}.{' '}
              <button type="button" className="crm-link" onClick={() => nav(`/app/crm/contatos/${duplicado.id}`)}>Abrir</button>
            </p>
          )}
        </fieldset>

        <fieldset className="np-fieldset">
          <legend>A criança</legend>
          <div className="np-form-grade">
            <label className="np-campo"><span>Nome da criança</span>
              <input className="np-input" {...campo('crianca_nome')} maxLength={120} autoComplete="off" />
            </label>
            <label className="np-campo"><span>Nascimento</span>
              <input className="np-input" type="date" {...campo('crianca_nascimento')} />
            </label>
          </div>
          <label className="np-campo"><span>Queixa / motivo do contato</span>
            <textarea className="np-input np-textarea" {...campo('queixa')} rows={2} maxLength={2000} placeholder="Ex.: come só 5 alimentos, recusa verduras" />
          </label>
        </fieldset>

        <fieldset className="np-fieldset">
          <legend>No funil</legend>
          <div className="np-form-grade">
            {funis.filter((x) => !x.arquivado).length > 1 && (
              <label className="np-campo"><span>Funil</span>
                <select className="np-input" {...campo('funil_id')}>
                  {funis.filter((x) => !x.arquivado).map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}
                </select>
              </label>
            )}
            <label className="np-campo"><span>Etapa</span>
              <select className="np-input" {...campo('etapa_id')}>
                {etapasDoFunil.map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}
              </select>
            </label>
            <label className="np-campo"><span>Responsável</span>
              <select className="np-input" {...campo('responsavel_id')}>
                <option value="">Ninguém</option>
                {pessoas.map((p) => <option key={p.user_id} value={p.user_id}>{p.nome}</option>)}
              </select>
            </label>
            <label className="np-campo"><span>Valor previsto (R$)</span>
              <input className="np-input" {...campo('valor_previsto')} inputMode="decimal" placeholder="Opcional" />
            </label>
          </div>
        </fieldset>

        {erro && <p className="np-erro" role="alert">{erro}</p>}
        <div className="crm-form-acoes">
          <button type="button" className="np-btn vazado" onClick={aoFechar}>Cancelar</button>
          <button type="submit" className="np-btn cheio" disabled={enviando}>{enviando ? 'Salvando…' : 'Salvar contato'}</button>
        </div>
      </form>
    </NpJanela>
  );
};
