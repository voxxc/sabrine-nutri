// CRM · Configurações › Equipe › WhatsApp da pessoa (modelo da janela "WhatsApp — Nome" do CRM Solvenza).
//  Números: um ou mais números (instâncias Evolution) da pessoa, cada um com QR, status e comportamento;
//           "Usar número existente": tornar-se titular de um número sem dono ou compartilhar o de outra pessoa.
//  Meta:    número da API oficial atribuído à pessoa (as conversas dele entram na caixa dela).
//  Config.: por pessoa + número — nome do botão no menu e assinatura "*Nome:*" nas mensagens enviadas.
// Cada número da pessoa vira uma caixa de Conversas própria no menu dela.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link2, MessageCircle, Plus, RefreshCw, Smartphone } from 'lucide-react';
import { CrmJanela } from './CrmUi';
import { chamarFuncao, crm, STATUS_CANAL, telefoneBonito, type WaCanal } from './crmClient';
import { nomeNumero, rotuloCaixa, type WaCanalPessoa } from './waPessoa';
import { CrmWhatsAppIa } from './CrmWhatsAppIa';
import { confirmar, perguntar } from '@/lib/dialogo';

type Pessoa = { user_id: string; nome: string; email: string | null; papel: string; status: string };
type Aba = 'numeros' | 'meta' | 'ia' | 'config';
type Msg = { tipo: 'ok' | 'erro'; texto: string } | null;
type Outro = WaCanal & { dono_id: string | null };

const primeiroNome = (n: string) => n.trim().split(/\s+/)[0] ?? n;

export const CrmEquipeWhatsApp = ({ pessoa, equipe, aoFechar }: { pessoa: Pessoa; equipe: Pessoa[]; aoFechar: () => void }) => {
  const [aba, setAba] = useState<Aba>('numeros');
  const [canais, setCanais] = useState<WaCanalPessoa[] | null>(null);
  const [selId, setSelId] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [msg, setMsg] = useState<Msg>(null);
  const [usarExistente, setUsarExistente] = useState<Outro[] | null>(null);
  const [metas, setMetas] = useState<Outro[] | null>(null);

  const nomeDe = useCallback((id: string | null | undefined) => equipe.find((p) => p.user_id === id)?.nome ?? '—', [equipe]);

  const recarregar = useCallback(async () => {
    const r = await chamarFuncao<{ canais: WaCanalPessoa[] }>('wa-canais', { action: 'pessoa_canais', user_id: pessoa.user_id });
    if (r.error) { setMsg({ tipo: 'erro', texto: r.error }); setCanais([]); return []; }
    const lista = r.data?.canais ?? [];
    setCanais(lista);
    setSelId((atual) => (atual && lista.some((c) => c.id === atual) ? atual : lista.find((c) => c.tipo === 'evolution')?.id ?? lista[0]?.id ?? null));
    return lista;
  }, [pessoa.user_id]);
  useEffect(() => { void recarregar(); }, [recarregar]);

  const evolution = useMemo(() => (canais ?? []).filter((c) => c.tipo === 'evolution'), [canais]);
  const sel = (canais ?? []).find((c) => c.id === selId) ?? null;
  const selEvo = sel?.tipo === 'evolution' ? sel : evolution[0] ?? null;

  // enquanto o QR está na tela, confere a cada 4 s se o celular já leu
  const esperando = selEvo?.status === 'aguardando_qr' && !selEvo.vinculada;
  useEffect(() => {
    if (!esperando || !selEvo) return;
    const t = setInterval(async () => {
      await chamarFuncao('wa-canais', { action: 'atualizar', canal_id: selEvo.id });
      await recarregar();
    }, 4000);
    return () => clearInterval(t);
  }, [esperando, selEvo, recarregar]);

  const acao = async (action: string, extra: Record<string, unknown>, ok?: string) => {
    setOcupado(true); setMsg(null);
    const r = await chamarFuncao<{ canal?: WaCanal }>('wa-canais', { action, ...extra });
    setOcupado(false);
    if (r.error) { setMsg({ tipo: 'erro', texto: r.error }); return null; }
    if (ok) setMsg({ tipo: 'ok', texto: ok });
    return r.data ?? {};
  };

  // ---------------------------------------------------------------- Números (Evolution)
  const novoNumero = async () => {
    // número que CAIU volta com "Gerar QR" no próprio número — número novo é só para quem nunca foi conectado
    const caidos = evolution.filter((c) => !c.vinculada && c.status !== 'conectado' && (c.telefone || c.conversas > 0));
    if (caidos.length && !await confirmar(
      `${caidos.map((c) => nomeNumero(c)).join(', ')} está desconectado. Para reconectar, não crie outro: clique nele na lista e depois em "Gerar QR".\n\n`
      + 'Crie um número novo só se ele nunca foi conectado ao CRM.',
      { titulo: 'Criar um número novo mesmo assim?', ok: 'Criar mesmo assim' },
    )) return;
    const nome = await perguntar('Novo número de WhatsApp', { rotulo: 'Nome deste WhatsApp', inicial: `WhatsApp ${primeiroNome(pessoa.nome)}${evolution.length ? ` ${evolution.length + 1}` : ''}`, dica: 'É o nome que aparece nas conversas.', ok: 'Continuar' });
    if (!nome) return;
    const r = await acao('criar_evolution', { nome, dono_id: pessoa.user_id }, 'Número criado. Leia o QR code no celular.');
    if (r) { const lista = await recarregar(); const novo = (r as { canal?: WaCanal }).canal?.id; if (novo && lista.some((c) => c.id === novo)) setSelId(novo); }
  };

  const abrirUsarExistente = async () => {
    setMsg(null);
    const { data } = await crm.from('wa_canais').select('*').in('tipo', ['evolution', 'meta']).order('created_at');
    const meus = new Set((canais ?? []).map((c) => c.id));
    setUsarExistente(((data ?? []) as Outro[]).filter((c) => !meus.has(c.id)));
  };
  const tornarTitular = async (c: Outro) => {
    if (!await confirmar(`Passar "${c.nome}" para ${pessoa.nome}? As conversas deste número vão para a caixa dela e os contatos novos entram com ela como responsável.`)) return;
    if (await acao('definir_dono', { canal_id: c.id, user_id: pessoa.user_id }, `${c.nome} agora é de ${primeiroNome(pessoa.nome)}.`)) {
      setUsarExistente(null); await recarregar(); setSelId(c.id);
    }
  };
  const compartilhar = async (c: Outro) => {
    if (await acao('vincular', { canal_id: c.id, user_id: pessoa.user_id }, `${primeiroNome(pessoa.nome)} agora usa este número junto com a titular.`)) {
      setUsarExistente(null); await recarregar(); setSelId(c.id);
    }
  };

  const desconectar = async (c: WaCanalPessoa) => {
    const aviso = c.compartilhado
      ? `Este número também é usado por ${c.vinculados.map(nomeDe).join(', ')}. Desconectar derruba o número para todas. Para tirar só uma pessoa, use "Desvincular" na janela dela.`
      : 'As conversas continuam aqui; para voltar, é só "Gerar QR".';
    if (!await confirmar(aviso, { titulo: 'Desconectar este WhatsApp do CRM?' })) return;
    if (await acao('desconectar', { canal_id: c.id }, 'WhatsApp desconectado. O histórico continua no CRM.')) await recarregar();
  };
  const desvincular = async (c: WaCanalPessoa) => {
    if (!await confirmar(`${primeiroNome(pessoa.nome)} deixa de usar este número. Ele continua conectado para a titular (${nomeDe(c.dono_id)}) e as demais.`, { titulo: 'Desvincular deste número?' })) return;
    if (await acao('desvincular', { canal_id: c.id, user_id: pessoa.user_id }, 'Desvinculada deste número.')) await recarregar();
  };
  const tirarTitular = async (c: WaCanalPessoa) => {
    if (!await confirmar(`Deixar "${c.nome}" sem titular? O número continua conectado; as conversas voltam para a caixa geral.`, { ok: 'Deixar sem titular' })) return;
    if (await acao('definir_dono', { canal_id: c.id, user_id: null }, 'O número ficou sem titular.')) await recarregar();
  };
  const ajustar = async (c: WaCanalPessoa, patch: Partial<Pick<WaCanal, 'padrao' | 'criar_contato'>>) => {
    setMsg(null);
    if (patch.padrao) await crm.from('wa_canais').update({ padrao: false }).eq('padrao', true).neq('id', c.id);
    const { error } = await crm.from('wa_canais').update(patch).eq('id', c.id);
    if (error) setMsg({ tipo: 'erro', texto: 'Não foi possível salvar.' });
    await recarregar();
  };

  // ---------------------------------------------------------------- Meta
  useEffect(() => {
    if (aba !== 'meta' || metas) return;
    void crm.from('wa_canais').select('*').eq('tipo', 'meta').order('created_at').then(({ data }: { data: Outro[] | null }) => setMetas(data ?? []));
  }, [aba, metas]);
  const [metaEscolhido, setMetaEscolhido] = useState('');
  const metaDela = (metas ?? []).filter((m) => m.dono_id === pessoa.user_id);
  const salvarMeta = async () => {
    const m = (metas ?? []).find((x) => x.id === metaEscolhido);
    if (!m) return;
    if (m.dono_id && m.dono_id !== pessoa.user_id && !await confirmar(`Hoje este número é de ${nomeDe(m.dono_id)}.`, { titulo: `Passar o número para ${pessoa.nome}?`, ok: 'Passar' })) return;
    if (await acao('definir_dono', { canal_id: m.id, user_id: pessoa.user_id }, 'Número da API oficial atribuído.')) { setMetas(null); setMetaEscolhido(''); await recarregar(); }
  };
  const removerMeta = async (m: Outro) => {
    if (await acao('definir_dono', { canal_id: m.id, user_id: null }, 'Número da API oficial removido desta pessoa.')) { setMetas(null); await recarregar(); }
  };

  // ---------------------------------------------------------------- Config. (por pessoa + número)
  const [cfgId, setCfgId] = useState<string | null>(null);
  const cfgCanal = (canais ?? []).find((c) => c.id === (cfgId ?? selId)) ?? (canais ?? [])[0] ?? null;
  const [cfg, setCfg] = useState<{ nav: string; ass: string; ativa: boolean | null }>({ nav: '', ass: '', ativa: null });
  useEffect(() => {
    if (cfgCanal) setCfg({ nav: cfgCanal.nav_label ?? '', ass: cfgCanal.assinatura ?? '', ativa: cfgCanal.assinatura_ativa });
  }, [cfgCanal?.id, cfgCanal?.nav_label, cfgCanal?.assinatura, cfgCanal?.assinatura_ativa]); // eslint-disable-line react-hooks/exhaustive-deps
  const cfgIndice = (canais ?? []).findIndex((c) => c.id === cfgCanal?.id);
  const assinaturaLigada = cfg.ativa ?? !!cfgCanal?.compartilhado;
  const nomeAssinatura = (cfg.ass.trim() || pessoa.nome).replace(/[*_~`]/g, '');
  const salvarCfg = async () => {
    if (!cfgCanal) return;
    if (await acao('config_pessoa', { canal_id: cfgCanal.id, user_id: pessoa.user_id, nav_label: cfg.nav, assinatura: cfg.ass, assinatura_ativa: cfg.ativa }, 'Configurações salvas.')) await recarregar();
  };

  // ---------------------------------------------------------------- tela
  const Pontinho = ({ c }: { c: WaCanal }) => <i className={`eqw-ponto ${c.status === 'conectado' ? 'ok' : c.status === 'aguardando_qr' ? 'qr' : ''}`} aria-hidden="true" />;

  return (
    <CrmJanela titulo={`WhatsApp — ${pessoa.nome}`} aoFechar={aoFechar} classe="eqw">
      <div className="eqw-abas" role="tablist">
        {([['numeros', 'Números'], ['meta', 'Meta (oficial)'], ['ia', 'IA'], ['config', 'Config.']] as [Aba, string][]).map(([v, r]) => (
          <button key={v} type="button" role="tab" aria-selected={aba === v} className={aba === v ? 'ativo' : ''} onClick={() => { setAba(v); setMsg(null); }}>{r}</button>
        ))}
      </div>
      {msg && <p className={msg.tipo === 'erro' ? 'cx-erro' : 'crm-ok'} role={msg.tipo === 'erro' ? 'alert' : 'status'}>{msg.texto}</p>}

      {canais === null ? <p className="eq-vazio">Carregando…</p> : aba === 'numeros' ? (
        <div className="eqw-corpo">
          <div className="eqw-chips">
            {evolution.map((c) => (
              <button key={c.id} type="button" className={`eqw-chip ${selEvo?.id === c.id ? 'sel' : ''}`} onClick={() => setSelId(c.id)} disabled={ocupado} title={c.telefone ? telefoneBonito(c.telefone) : undefined}>
                <Pontinho c={c} />{nomeNumero(c)}{c.vinculada ? ' · compartilhado' : ''}
              </button>
            ))}
            <button type="button" className="eqw-chip novo" onClick={() => void novoNumero()} disabled={ocupado}><Plus /> Novo número</button>
            <button type="button" className="eqw-chip novo" onClick={() => void abrirUsarExistente()} disabled={ocupado} title="Assumir um número sem titular ou compartilhar o número de outra pessoa"><Link2 /> Usar número existente</button>
          </div>

          {usarExistente && (
            <div className="eqw-caixa">
              <div className="eqw-caixa-cab"><b>Usar um número que já existe</b><button type="button" className="crm-link" onClick={() => setUsarExistente(null)}>Fechar</button></div>
              <p className="eqw-dica"><b>Tornar titular</b>: o número passa a ser de {primeiroNome(pessoa.nome)}. <b>Compartilhar</b>: {primeiroNome(pessoa.nome)} usa o número junto com a titular (vê e responde as conversas, mas não gera QR nem desconecta).</p>
              {usarExistente.length === 0 ? <p className="eqw-dica">Nenhum outro número no CRM.</p> : (
                <ul className="eqw-lista">
                  {usarExistente.map((c) => (
                    <li key={c.id}>
                      <Pontinho c={c} />
                      <span><b>{c.nome}</b><small>{c.tipo === 'meta' ? 'API oficial' : 'QR code'}{c.telefone ? ` · ${telefoneBonito(c.telefone)}` : ''} · {c.dono_id ? `titular: ${nomeDe(c.dono_id)}` : 'sem titular'}</small></span>
                      {!c.dono_id && <button type="button" className="cx-btn cheio" disabled={ocupado} onClick={() => void tornarTitular(c)}>Tornar titular</button>}
                      {c.dono_id && <button type="button" className="cx-btn vazado" disabled={ocupado} onClick={() => void compartilhar(c)}>Compartilhar</button>}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {!selEvo ? (
            <div className="eqw-vazio">
              <Smartphone />
              <p>{primeiroNome(pessoa.nome)} ainda não tem número de WhatsApp.</p>
              <p className="eqw-dica">Clique em <b>Novo número</b> e leia o QR com o celular dela, ou em <b>Usar número existente</b>.</p>
            </div>
          ) : (
            <>
              {selEvo.vinculada ? (
                <p className="eqw-aviso info"><b>Número compartilhado.</b> Titular: <b>{nomeDe(selEvo.dono_id)}</b>.{selEvo.vinculados.filter((id) => id !== pessoa.user_id).length ? ` Também usam: ${selEvo.vinculados.filter((id) => id !== pessoa.user_id).map(nomeDe).join(', ')}.` : ''}</p>
              ) : selEvo.compartilhado ? (
                <p className="eqw-aviso info"><b>Número compartilhado.</b> Também usam: {selEvo.vinculados.map(nomeDe).join(', ')}.</p>
              ) : null}

              <div className="eqw-estado">
                {selEvo.status === 'conectado' ? (
                  <>
                    <span className="crm-wa-status conectado">Conectado</span>
                    <p>Número: <b>{telefoneBonito(selEvo.telefone)}</b></p>
                    <p className="eqw-dica"><MessageCircle className="eqw-ico" /> {selEvo.conversas} {selEvo.conversas === 1 ? 'conversa' : 'conversas'} · aparece no menu de {primeiroNome(pessoa.nome)} como «{rotuloCaixa(selEvo.nav_label, (canais ?? []).findIndex((c) => c.id === selEvo.id))}»</p>
                  </>
                ) : selEvo.vinculada ? (
                  <p>O número está <b>{STATUS_CANAL[selEvo.status].toLowerCase()}</b>. Quem reconecta (QR) é a titular: <b>{nomeDe(selEvo.dono_id)}</b>.</p>
                ) : selEvo.status === 'aguardando_qr' && selEvo.qrcode ? (
                  <>
                    <img className="eqw-qr" src={selEvo.qrcode} alt="QR code para conectar o WhatsApp" />
                    <p className="eqw-dica">No celular de {primeiroNome(pessoa.nome)}: <b>WhatsApp › Aparelhos conectados › Conectar aparelho</b> e aponte para o código. Ele se renova sozinho; esta janela avisa quando conectar.</p>
                  </>
                ) : (
                  <>
                    <span className={`crm-wa-status ${selEvo.status}`}>{STATUS_CANAL[selEvo.status]}</span>
                    <p className="eqw-dica">Clique em <b>Gerar QR</b> e leia com o celular.</p>
                  </>
                )}
                {selEvo.ultimo_erro && <p className="cx-erro">{selEvo.ultimo_erro}</p>}
              </div>

              <p className="eqw-dica">Número que <b>caiu</b>: clique nele na lista e em <b>Gerar QR</b> (não crie número novo). No celular, deixe no máximo 3 outros aparelhos e não remova o do CRM.</p>

              <div className="eqw-botoes">
                {!selEvo.vinculada && selEvo.status !== 'conectado' && (
                  <button type="button" className="cx-btn cheio" disabled={ocupado} onClick={() => void acao('qr', { canal_id: selEvo.id }).then(() => recarregar())}><RefreshCw className="eqw-ico" /> Gerar QR</button>
                )}
                <button type="button" className="cx-btn vazado" disabled={ocupado} onClick={() => void acao('atualizar', { canal_id: selEvo.id }, 'Status atualizado.').then(() => recarregar())}>Conferir status</button>
                <span className="eqw-espaco" />
                {selEvo.vinculada
                  ? <button type="button" className="cx-btn vazado crm-apagar" disabled={ocupado} onClick={() => void desvincular(selEvo)}>Desvincular</button>
                  : selEvo.status === 'conectado' && <button type="button" className="cx-btn vazado crm-apagar" disabled={ocupado} onClick={() => void desconectar(selEvo)}>Desconectar</button>}
              </div>

              {!selEvo.vinculada && (
                <div className="eqw-caixa">
                  <div className="eqw-caixa-cab"><b>Comportamento deste número</b></div>
                  <label className="crm-check"><input type="checkbox" checked={selEvo.criar_contato} onChange={(e) => void ajustar(selEvo, { criar_contato: e.target.checked })} /> Número novo que escrever vira contato (fora da pipeline), com {primeiroNome(pessoa.nome)} como responsável</label>
                  <label className="crm-check"><input type="checkbox" checked={selEvo.padrao} disabled={selEvo.padrao} onChange={() => void ajustar(selEvo, { padrao: true })} /> Padrão da clínica para conversas novas (quem não tem número próprio envia por ele)</label>
                  <p className="eqw-dica">As conversas deste número ficam numa caixa própria no menu de {primeiroNome(pessoa.nome)}{selEvo.compartilhado ? ' e de quem compartilha' : ''}. O nome do botão e a assinatura ficam na aba <button type="button" className="crm-link" onClick={() => { setCfgId(selEvo.id); setAba('config'); }}>Config.</button></p>
                  <button type="button" className="crm-link eqw-tirar" disabled={ocupado} onClick={() => void tirarTitular(selEvo)}>Deixar este número sem titular</button>
                </div>
              )}
            </>
          )}
        </div>
      ) : aba === 'ia' ? (
        <CrmWhatsAppIa canais={canais} />
      ) : aba === 'meta' ? (
        <div className="eqw-corpo">
          <p className="eqw-dica">Atribua a {primeiroNome(pessoa.nome)} um número da API oficial (Meta). As conversas desse número entram <b>na caixa dela</b> e os contatos novos chegam com ela como responsável.</p>
          {metas === null ? <p className="eq-vazio">Carregando…</p> : metas.length === 0 ? (
            <p className="eqw-dica">Nenhum número da API oficial no CRM. A administração conecta em <b>Configurações › Integrações</b>.</p>
          ) : (
            <>
              {metaDela.map((m) => (
                <div key={m.id} className="eqw-linha"><Pontinho c={m} /><span><b>{m.nome}</b>{m.telefone ? ` · ${telefoneBonito(m.telefone)}` : ''}</span><button type="button" className="cx-btn vazado crm-apagar" disabled={ocupado} onClick={() => void removerMeta(m)}>Remover</button></div>
              ))}
              <label className="cx-campo"><span>Número da API oficial</span>
                <select className="cx-input" value={metaEscolhido} onChange={(e) => setMetaEscolhido(e.target.value)}>
                  <option value="">Escolha um número…</option>
                  {metas.filter((m) => m.dono_id !== pessoa.user_id).map((m) => (
                    <option key={m.id} value={m.id}>{m.nome}{m.telefone ? ` · ${telefoneBonito(m.telefone)}` : ''}{m.dono_id ? ` (hoje de ${nomeDe(m.dono_id)})` : ''}</option>
                  ))}
                </select>
              </label>
              <div className="eqw-botoes"><button type="button" className="cx-btn cheio" disabled={ocupado || !metaEscolhido} onClick={() => void salvarMeta()}>Salvar número</button></div>
            </>
          )}
        </div>
      ) : (
        <div className="eqw-corpo">
          {!cfgCanal ? <p className="eqw-dica">Conecte ou compartilhe um número primeiro (aba Números).</p> : (
            <>
              {(canais ?? []).length > 1 && (
                <div className="eqw-chips">
                  {(canais ?? []).map((c) => (
                    <button key={c.id} type="button" className={`eqw-chip ${cfgCanal.id === c.id ? 'sel' : ''}`} onClick={() => setCfgId(c.id)}><Pontinho c={c} />{nomeNumero(c)}</button>
                  ))}
                </div>
              )}
              <p className="eqw-dica">Vale para <b>{pessoa.nome}</b> neste número ({cfgCanal.telefone ? telefoneBonito(cfgCanal.telefone) : cfgCanal.nome}).</p>
              <label className="cx-campo"><span>Nome do botão no menu</span>
                <input className="cx-input" value={cfg.nav} maxLength={40} placeholder={rotuloCaixa(null, Math.max(cfgIndice, 0))} onChange={(e) => setCfg({ ...cfg, nav: e.target.value })} />
              </label>
              <div className="eqw-linha eqw-linha-alta">
                <span><b>Assinatura nas mensagens</b><small>Coloca o nome em negrito no início de toda mensagem enviada pelo CRM.{cfg.ativa === null ? ` Padrão: ${cfgCanal.compartilhado || cfgCanal.vinculada ? 'ligada (número compartilhado)' : 'desligada'}.` : ''}</small></span>
                <label className="eqw-chave"><input type="checkbox" checked={assinaturaLigada} onChange={(e) => setCfg({ ...cfg, ativa: e.target.checked })} /><i aria-hidden="true" /></label>
              </div>
              <label className="cx-campo"><span>Nome que aparece</span>
                <input className="cx-input" value={cfg.ass} maxLength={60} placeholder={pessoa.nome} onChange={(e) => setCfg({ ...cfg, ass: e.target.value })} />
              </label>
              <div>
                <p className="eqw-dica">Prévia no WhatsApp</p>
                <div className="eqw-balao">{assinaturaLigada && <b>{nomeAssinatura}:</b>}<span>Olá! Tudo bem? Podemos confirmar a consulta de amanhã?</span></div>
                <p className="eqw-dica">Mensagem mandada direto pelo celular não leva assinatura.</p>
              </div>
              <div className="eqw-botoes"><span className="eqw-espaco" /><button type="button" className="cx-btn cheio" disabled={ocupado} onClick={() => void salvarCfg()}>{ocupado ? 'Salvando…' : 'Salvar'}</button></div>
            </>
          )}
        </div>
      )}
    </CrmJanela>
  );
};
