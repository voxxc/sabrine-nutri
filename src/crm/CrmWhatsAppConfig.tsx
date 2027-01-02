// CRM · Configurações › WhatsApp (só admin). Prepara os canais; a conta é ligada quando a clínica quiser.
// Com somenteReconectar (atendente/nutricionista em /crm/whatsapp): só vê os números, gera QR de novo e confere o status.
//  * QR code (Evolution própria da Sabrine): "Conectar por QR code" → ler no celular (Aparelhos conectados)
//  * API oficial (Meta): colar App ID, WABA ID, Phone Number ID, App Secret e token; cadastrar o webhook na Meta
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { chamarFuncao, crm, STATUS_CANAL, telefoneBonito, type WaCanal } from './crmClient';
import { confirmar, perguntar } from '@/lib/dialogo';

type Info = { evolution: 'nao_instalada' | 'online' | 'fora_do_ar'; webhook_meta: string };
type FormMeta = { canal_id?: string; nome: string; app_id: string; waba_id: string; phone_number_id: string; app_secret: string; token: string };
const VAZIO: FormMeta = { nome: 'WhatsApp oficial', app_id: '', waba_id: '', phone_number_id: '', app_secret: '', token: '' };

const Copiar = ({ valor, rot }: { valor: string; rot: string }) => {
  const [ok, setOk] = useState(false);
  return (
    <div className="crm-copiar">
      <span>{rot}</span>
      <code>{valor}</code>
      <button type="button" className="crm-link" onClick={() => { void navigator.clipboard.writeText(valor); setOk(true); setTimeout(() => setOk(false), 1500); }}>{ok ? 'Copiado' : 'Copiar'}</button>
    </div>
  );
};

export const CrmWhatsAppConfig = ({ somenteReconectar = false }: { somenteReconectar?: boolean }) => {
  const r = somenteReconectar;
  const [info, setInfo] = useState<Info | null>(null);
  const [canais, setCanais] = useState<WaCanal[]>([]);
  const [msg, setMsg] = useState<{ tipo: 'ok' | 'erro'; texto: string } | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [meta, setMeta] = useState<FormMeta | null>(null);

  const recarregar = useCallback(async () => {
    const { data } = await crm.from('wa_canais').select('*').in('tipo', ['evolution', 'meta']).order('created_at');
    setCanais((data ?? []) as WaCanal[]);
  }, []);
  useEffect(() => {
    void chamarFuncao<Info>('wa-canais', { action: 'info' }).then((r) => r.data && setInfo(r.data));
    void recarregar();
  }, [recarregar]);

  // enquanto algum QR está na tela, confere a cada 4 s se o celular já leu (e pega o QR novo)
  const esperando = canais.some((c) => c.status === 'aguardando_qr');
  useEffect(() => {
    if (!esperando) return;
    const t = setInterval(async () => {
      for (const c of canais.filter((x) => x.status === 'aguardando_qr')) await chamarFuncao('wa-canais', { action: 'atualizar', canal_id: c.id });
      await recarregar();
    }, 4000);
    return () => clearInterval(t);
  }, [esperando, canais, recarregar]);

  const acao = async (action: string, canal: WaCanal | null, extra: Record<string, unknown> = {}, ok?: string) => {
    setOcupado(`${action}:${canal?.id ?? ''}`); setMsg(null);
    const r = await chamarFuncao<{ canal?: WaCanal }>('wa-canais', { action, canal_id: canal?.id, ...extra });
    setOcupado(null);
    if (r.error) { setMsg({ tipo: 'erro', texto: r.error }); return null; }
    await recarregar();
    if (ok) setMsg({ tipo: 'ok', texto: ok });
    return r.data ?? null;
  };

  const conectarQr = async () => {
    const nome = await perguntar('Novo número de WhatsApp', { rotulo: 'Nome deste WhatsApp', inicial: canais.length ? 'WhatsApp 2' : 'WhatsApp da clínica', dica: 'É o nome que aparece nas conversas.', ok: 'Continuar' });
    if (!nome) return;
    await acao('criar_evolution', null, { nome }, 'Leia o QR code no celular: WhatsApp › Aparelhos conectados › Conectar aparelho.');
  };

  const salvarMeta = async (e: FormEvent) => {
    e.preventDefault();
    if (!meta) return;
    const r = await acao('salvar_meta', meta.canal_id ? ({ id: meta.canal_id } as WaCanal) : null, {
      nome: meta.nome, app_id: meta.app_id, waba_id: meta.waba_id, phone_number_id: meta.phone_number_id, app_secret: meta.app_secret, token: meta.token,
    });
    if (r) {
      setMeta(null);
      const c = r.canal;
      setMsg(c?.status === 'conectado'
        ? { tipo: 'ok', texto: 'API oficial conectada. Falta cadastrar o webhook na Meta (veja abaixo).' }
        : { tipo: 'erro', texto: `Salvo, mas ainda não conectou: ${c?.ultimo_erro ?? 'confira os dados.'}` });
    }
  };

  const ajustar = async (c: WaCanal, patch: Partial<Pick<WaCanal, 'nome' | 'padrao' | 'criar_contato'>>) => {
    if (patch.padrao) {
      const atual = canais.find((x) => x.padrao && x.id !== c.id);
      if (atual) await crm.from('wa_canais').update({ padrao: false }).eq('id', atual.id);
    }
    const { error } = await crm.from('wa_canais').update(patch).eq('id', c.id);
    if (error) setMsg({ tipo: 'erro', texto: 'Não foi possível salvar.' });
    await recarregar();
  };

  const apagar = async (c: WaCanal) => {
    if (!await confirmar(`Apagar "${c.nome}"? As conversas e mensagens deste número somem do CRM (os contatos continuam).`)) return;
    await acao('apagar', c, {}, 'Canal apagado.');
  };

  return (
    <section className="cx-bloco crm-wa-config">
      <div className="cx-bloco-cab">
        <h2>{r ? 'Conexão do WhatsApp' : 'WhatsApp'}</h2>
        {!r && <div className="cx-bloco-acoes">
          <button type="button" className="cx-btn cheio" onClick={() => void conectarQr()} disabled={!!ocupado || info?.evolution === 'nao_instalada'}>Conectar por QR code</button>
          <button type="button" className="cx-btn vazado" onClick={() => setMeta({ ...VAZIO })} disabled={!!ocupado}>Conectar API oficial (Meta)</button>
        </div>}
      </div>
      {r ? (
        <p className="cx-dica-esq">
          Se o WhatsApp cair, clique em <b>Conectar (QR code)</b> e leia o código com o celular da clínica. Para conectar um número novo ou apagar um número, fale com a administração.
        </p>
      ) : <p className="cx-dica-esq">
        QR code: usa o número que a clínica já tem, conectado como no WhatsApp Web (servidor próprio da Sabrine Nutri
        {info ? `, ${info.evolution === 'online' ? 'no ar' : info.evolution === 'fora_do_ar' ? 'FORA DO AR' : 'não instalado'}` : ''}).
        API oficial: número cadastrado na Meta, sem risco de bloqueio, mas fora de 24 h só com modelo aprovado.
      </p>}
      {msg && <p className={msg.tipo === 'erro' ? 'cx-erro' : 'crm-ok'} role={msg.tipo === 'erro' ? 'alert' : 'status'}>{msg.texto}</p>}

      {meta && !r && (
        <form className="cx-card crm-wa-meta" onSubmit={salvarMeta}>
          <h3>{meta.canal_id ? 'Editar API oficial' : 'Conectar API oficial (Meta)'}</h3>
          <p>No Gerenciador de Negócios da Sabrine: crie um app (tipo Empresa) com o produto WhatsApp, um usuário do sistema com acesso ao app e ao WhatsApp, e gere um token permanente com <code>whatsapp_business_messaging</code> e <code>whatsapp_business_management</code>.</p>
          <div className="cx-form-grade">
            <label className="cx-campo"><span>Nome</span><input className="cx-input" value={meta.nome} onChange={(e) => setMeta({ ...meta, nome: e.target.value })} maxLength={60} /></label>
            <label className="cx-campo"><span>App ID</span><input className="cx-input" value={meta.app_id} onChange={(e) => setMeta({ ...meta, app_id: e.target.value })} inputMode="numeric" /></label>
            <label className="cx-campo"><span>WhatsApp Business Account ID (WABA)</span><input className="cx-input" value={meta.waba_id} onChange={(e) => setMeta({ ...meta, waba_id: e.target.value })} inputMode="numeric" /></label>
            <label className="cx-campo"><span>Phone Number ID</span><input className="cx-input" value={meta.phone_number_id} onChange={(e) => setMeta({ ...meta, phone_number_id: e.target.value })} inputMode="numeric" required /></label>
            <label className="cx-campo"><span>App Secret {meta.canal_id ? '(vazio = mantém)' : ''}</span><input className="cx-input" type="password" autoComplete="new-password" value={meta.app_secret} onChange={(e) => setMeta({ ...meta, app_secret: e.target.value })} /></label>
            <label className="cx-campo"><span>Token de acesso {meta.canal_id ? '(vazio = mantém)' : ''}</span><input className="cx-input" type="password" autoComplete="new-password" value={meta.token} onChange={(e) => setMeta({ ...meta, token: e.target.value })} /></label>
          </div>
          <div className="crm-form-acoes">
            <button type="button" className="cx-btn vazado" onClick={() => setMeta(null)}>Cancelar</button>
            <button type="submit" className="cx-btn cheio" disabled={!!ocupado}>{ocupado ? 'Conferindo…' : 'Salvar e conferir'}</button>
          </div>
        </form>
      )}

      {canais.length === 0 ? (
        <p className="cx-vazio">Nenhum número conectado ainda.{r ? ' Peça à administração para conectar.' : ''}</p>
      ) : (
        <ul className="crm-wa-canais">
          {canais.map((c) => (
            <li key={c.id} className={`crm-wa-canal ${c.status}`}>
              <div className="crm-wa-canal-cab">
                <div>
                  <b>{c.nome}</b>
                  <small>{c.tipo === 'evolution' ? 'QR code' : 'API oficial'}{c.telefone ? ` · ${telefoneBonito(c.telefone)}` : ''}</small>
                </div>
                <span className={`crm-wa-status ${c.status}`}>{STATUS_CANAL[c.status]}</span>
              </div>

              {c.status === 'aguardando_qr' && c.qrcode && (
                <div className="crm-wa-qr">
                  <img src={c.qrcode} alt="QR code para conectar o WhatsApp" />
                  <p>No celular: WhatsApp › <b>Aparelhos conectados</b> › <b>Conectar aparelho</b> e aponte para o código. Ele se renova sozinho; esta tela avisa quando conectar.</p>
                </div>
              )}
              {c.ultimo_erro && <p className="cx-erro">{c.ultimo_erro}</p>}

              {c.tipo === 'meta' && info && !r && (
                <div className="crm-wa-webhook">
                  <p className="cx-dica-esq">No app da Meta › WhatsApp › Configuração › Webhook: cole os dois valores e assine o campo <b>messages</b>.</p>
                  <Copiar rot="URL de retorno" valor={info.webhook_meta} />
                  <Copiar rot="Verify token" valor={c.meta_verify_token} />
                </div>
              )}

              {!r && <div className="crm-wa-opcoes">
                <label className="crm-check"><input type="checkbox" checked={c.padrao} disabled={c.padrao} onChange={() => void ajustar(c, { padrao: true })} /> Padrão para conversas novas</label>
                <label className="crm-check"><input type="checkbox" checked={c.criar_contato} onChange={(e) => void ajustar(c, { criar_contato: e.target.checked })} /> Número novo vira contato (fora da pipeline)</label>
              </div>}

              <div className="crm-wa-botoes">
                {c.tipo === 'evolution' && c.status !== 'conectado' && (
                  <button type="button" className="cx-btn cheio" disabled={!!ocupado} onClick={() => void acao('qr', c)}>{c.status === 'aguardando_qr' ? 'Novo QR code' : 'Conectar (QR code)'}</button>
                )}
                <button type="button" className="cx-btn vazado" disabled={!!ocupado} onClick={() => void acao('atualizar', c, {}, 'Status atualizado.')}>Conferir status</button>
                {c.tipo === 'meta' && !r && (
                  <button type="button" className="cx-btn vazado" onClick={() => setMeta({ canal_id: c.id, nome: c.nome, app_id: c.meta_app_id ?? '', waba_id: c.meta_waba_id ?? '', phone_number_id: c.meta_phone_number_id ?? '', app_secret: '', token: '' })}>Editar dados</button>
                )}
                {c.tipo === 'evolution' && c.status === 'conectado' && !r && (
                  <button type="button" className="cx-btn vazado" disabled={!!ocupado} onClick={async () => { if (await confirmar('Desconectar este WhatsApp do CRM?')) void acao('desconectar', c, {}, 'Desconectado.'); }}>Desconectar</button>
                )}
                {!r && <button type="button" className="cx-btn vazado crm-apagar" disabled={!!ocupado} onClick={() => void apagar(c)}>Apagar</button>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
};
