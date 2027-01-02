// Peças comuns do CRM: cabeçalho da página, janela e novo contato.
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Info } from 'lucide-react';
import { useAbrirFicha } from './fichaLink';
import { useNpAuth } from '@/terapia/NpAuthContext';
import { OFF_TRAFEGO,
  acharDuplicado, crm, numeroOuNulo,
  type CrmContato, type CrmEtapa, type CrmFunil, type CrmOrigem, type CrmPessoa,
  patchDaEtapa,
} from './crmClient';

/** Cabeçalho da página (o caminho fica na barra de vidro do topo). */
export const CrmCabecalho = ({ titulo, enfase, acoes, sub }: { titulo: string; enfase: string; atual?: string; acoes?: ReactNode; sub?: string }) => (
  <div className="cx-titulo">
    <div>
      <h1>{`${titulo} ${enfase}`.trim().replace(/[.·\s]+$/, '')}</h1>
      {sub && <p className="cx-sub">{sub}</p>}
    </div>
    {acoes && <div className="cx-titulo-acoes">{acoes}</div>}
  </div>
);

/** Janela central (no celular sobe de baixo), fecha com Esc e clique fora. */
export const CrmJanela = ({ titulo, aoFechar, children, classe }: { titulo: string; aoFechar: () => void; children: ReactNode; classe?: string }) => {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') aoFechar(); };
    document.addEventListener('keydown', k);
    const antes = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    ref.current?.focus();
    return () => { document.removeEventListener('keydown', k); document.body.style.overflow = antes; };
  }, [aoFechar]);
  return (
    <div className="cx-janela-fundo" onClick={aoFechar}>
      <div className={`cx-janela ${classe ?? ''}`} role="dialog" aria-modal="true" aria-label={titulo} tabIndex={-1} ref={ref} onClick={(e) => e.stopPropagation()}>
        <div className="cx-janela-cab">
          <h2>{titulo}</h2>
          <button type="button" className="cx-janela-x" onClick={aoFechar} aria-label="Fechar">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        </div>
        <div className="cx-janela-corpo">{children}</div>
      </div>
    </div>
  );
};

export const CorEtapa = ({ cor }: { cor: string }) => <i className={`crm-cor ${cor}`} aria-hidden="true" />;

// ------------------------------------------------------------------ novo contato
type NovoProps = {
  funis: CrmFunil[];
  etapas: CrmEtapa[];
  origens: CrmOrigem[];
  pessoas: CrmPessoa[];
  funilInicial?: string;
  etapaInicial?: string;
  /** fora da pipeline (tela Contatos): começa em "Nenhum" e o funil é opcional */
  podeSemFunil?: boolean;
  aoFechar: () => void;
  aoCriar: (c: CrmContato) => void;
};

export const CrmNovoContato = ({ funis, etapas, origens, pessoas, funilInicial, etapaInicial, podeSemFunil, aoFechar, aoCriar }: NovoProps) => {
  const { user } = useNpAuth();
  const abrirFicha = useAbrirFicha();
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
    if (podeSemFunil && !f.etapa_id) return;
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
    if (!f.etapa_id && !podeSemFunil) { setErro('Escolha a etapa.'); return; }
    setEnviando(true);
    // vai para o fim da coluna
    const lugar = await patchDaEtapa(etapas.find((x) => x.id === f.etapa_id) ?? null);
    const { data, error } = await crm.from('crm_contatos').insert({
      nome: f.nome.trim(),
      telefone: f.telefone.trim() || null,
      email: f.email.trim().toLowerCase() || null,
      crianca_nome: f.crianca_nome.trim() || null,
      crianca_nascimento: f.crianca_nascimento || null,
      queixa: f.queixa.trim() || null,
      origem_id: f.origem_id || null,
      indicado_por: f.indicado_por.trim() || null,
      responsavel_id: f.responsavel_id || null,
      valor_previsto: numeroOuNulo(f.valor_previsto),
      ...lugar,
    }).select('*').single();
    setEnviando(false);
    if (error || !data) { setErro('Não foi possível salvar o contato. Tente de novo.'); return; }
    aoCriar(data as CrmContato);
  };

  const origemEhIndicacao = origens.find((o) => o.id === f.origem_id)?.nome.toLowerCase().startsWith('indica');

  return (
    <CrmJanela titulo="Novo contato" aoFechar={aoFechar}>
      <form className="cx-form crm-form" onSubmit={salvar}>
        <fieldset className="cx-fieldset">
          <legend>Quem entrou em contato</legend>
          <div className="cx-form-grade">
            <label className="cx-campo"><span>Nome</span>
              <input className="cx-input" {...campo('nome')} maxLength={120} autoFocus autoComplete="off" placeholder="Ex.: Ana (mãe)" />
            </label>
            <label className="cx-campo"><span>WhatsApp / telefone</span>
              <input className="cx-input" {...campo('telefone')} inputMode="tel" autoComplete="off" placeholder="(45) 99999-9999" />
            </label>
            <label className="cx-campo"><span>E-mail</span>
              <input className="cx-input" type="email" {...campo('email')} autoComplete="off" />
            </label>
            <label className="cx-campo"><span>Origem</span>
              <select className="cx-input" {...campo('origem_id')}>
                <option value="">{f.indicado_por.trim() ? 'Indicação' : OFF_TRAFEGO}</option>
                {origens.filter((o) => o.ativo).map((o) => <option key={o.id} value={o.id}>{o.nome}</option>)}
              </select>
            </label>
            {origemEhIndicacao && (
              <label className="cx-campo"><span>Indicado por</span>
                <input className="cx-input" {...campo('indicado_por')} maxLength={120} />
              </label>
            )}
          </div>
          {duplicado && (
            <p className="cx-aviso crm-duplicado">
              Já existe um contato com esse telefone ou e-mail: <b>{duplicado.nome}</b>
              {duplicado.crianca_nome ? ` (${duplicado.crianca_nome})` : ''}.{' '}
              <button type="button" className="crm-link" onClick={() => { abrirFicha(duplicado.id); aoFechar(); }}>Abrir</button>
            </p>
          )}
        </fieldset>

        <fieldset className="cx-fieldset">
          <legend>A criança</legend>
          <div className="cx-form-grade">
            <label className="cx-campo"><span>Nome da criança</span>
              <input className="cx-input" {...campo('crianca_nome')} maxLength={120} autoComplete="off" />
            </label>
            <label className="cx-campo"><span>Nascimento</span>
              <input className="cx-input" type="date" {...campo('crianca_nascimento')} />
            </label>
          </div>
          <label className="cx-campo"><span>Queixa / motivo do contato</span>
            <textarea className="cx-input cx-textarea" {...campo('queixa')} rows={2} maxLength={2000} placeholder="Ex.: come só 5 alimentos, recusa verduras" />
          </label>
        </fieldset>

        <fieldset className="cx-fieldset">
          <legend>No funil</legend>
          <div className="cx-form-grade">
            {funis.filter((x) => !x.arquivado).length > 1 && (
              <label className="cx-campo"><span>Funil</span>
                <select className="cx-input" {...campo('funil_id')}>
                  {funis.filter((x) => !x.arquivado).map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}
                </select>
              </label>
            )}
            <label className="cx-campo"><span>Etapa</span>
              <select className="cx-input" {...campo('etapa_id')}>
                {podeSemFunil && <option value="">Nenhum (fora da pipeline)</option>}
                {etapasDoFunil.map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}
              </select>
            </label>
            <label className="cx-campo"><span>Responsável</span>
              <select className="cx-input" {...campo('responsavel_id')}>
                <option value="">Ninguém</option>
                {pessoas.map((p) => <option key={p.user_id} value={p.user_id}>{p.nome}</option>)}
              </select>
            </label>
            <label className="cx-campo"><span>Valor previsto (R$)</span>
              <input className="cx-input" {...campo('valor_previsto')} inputMode="decimal" placeholder="Opcional" />
            </label>
          </div>
        </fieldset>

        {erro && <p className="cx-erro" role="alert">{erro}</p>}
        <div className="crm-form-acoes">
          <button type="button" className="cx-btn vazado" onClick={aoFechar}>Cancelar</button>
          <button type="submit" className="cx-btn cheio" disabled={enviando}>{enviando ? 'Salvando…' : 'Salvar contato'}</button>
        </div>
      </form>
    </CrmJanela>
  );
};

/** Caixinha que abre ao clicar (o "Popover" do CRM Solvenza). Fecha clicando fora ou com Esc. */
export const CrmPopover = ({ gatilho, rotulo, children, largura = 320 }: { gatilho: ReactNode; rotulo: string; children: ReactNode; largura?: number }) => {
  const [aberto, setAberto] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!aberto) return;
    const fora = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setAberto(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setAberto(false); };
    document.addEventListener('mousedown', fora); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', fora); document.removeEventListener('keydown', esc); };
  }, [aberto]);
  return (
    <span className="cx-pop" ref={ref}>
      <button type="button" className="cx-pop-gatilho" aria-label={rotulo} title={rotulo} onClick={(e) => { e.stopPropagation(); setAberto((v) => !v); }}>{gatilho}</button>
      {aberto && <span className="cx-pop-caixa" role="dialog" style={{ width: largura }} onClick={(e) => e.stopPropagation()}>{children}</span>}
    </span>
  );
};

/** "i" com a explicação de um número (Dica do CRM Solvenza). */
export const Dica = ({ titulo, texto }: { titulo: string; texto: ReactNode }) => (
  <CrmPopover rotulo={`Como é calculado: ${titulo}`} gatilho={<Info className="cx-ico cx-dica-ico" />} largura={280}>
    <b className="cx-pop-titulo">{titulo}</b>
    <span className="cx-pop-texto">{texto}</span>
  </CrmPopover>
);
