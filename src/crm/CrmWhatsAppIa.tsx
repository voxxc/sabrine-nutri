// Equipe › WhatsApp › IA (modelo da aba "IA" do CRM Solvenza): comportamento da IA POR NÚMERO e POR PÚBLICO.
// Em branco ou desligado = a IA não atende. Leads: responde se ligado aqui OU se a conversa estiver no modo IA.
// Outros: só quando alguém liga a IA na conversa.
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { FlaskConical } from 'lucide-react';
import { useNpAuth } from '@/terapia/NpAuthContext';
import { crm } from './crmClient';
import { nomeNumero, type WaCanalPessoa } from './waPessoa';

export type Publico = 'lead' | 'outros';
export type PerfilIa = {
  ligada: boolean; persona: string; objetivo: string; passar_humano: string; fora_horario_msg: string;
  sempre: boolean; hora_ini: string; hora_fim: string; dias: number[];
  agendar: boolean; confirmar_vespera: boolean; lembrete_horas: number | null; lembrete_msg: string;
};
export const perfilVazio = (): PerfilIa => ({
  ligada: false, persona: '', objetivo: '', passar_humano: '', fora_horario_msg: '',
  sempre: false, hora_ini: '08:00', hora_fim: '18:00', dias: [1, 2, 3, 4, 5],
  agendar: true, confirmar_vespera: true, lembrete_horas: null, lembrete_msg: '',
});
export const PUBLICO_DICA: Record<Publico, string> = {
  lead: 'Contatos que estão no funil do CRM (vieram de anúncio, site, indicação…).',
  outros: 'Quem mandou mensagem e não é contato do funil.',
};
const DIAS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
type Cfg = Record<string, Record<Publico, PerfilIa>>;

export const CrmWhatsAppIa = ({ canais }: { canais: WaCanalPessoa[] }) => {
  const { user } = useNpAuth();
  const [cfg, setCfg] = useState<Cfg>({});
  const [canalId, setCanalId] = useState<string | null>(canais[0]?.id ?? null);
  const [publico, setPublico] = useState<Publico>('lead');
  const [ocupado, setOcupado] = useState(false);
  const [msg, setMsg] = useState<{ tipo: 'ok' | 'erro'; texto: string } | null>(null);

  useEffect(() => {
    const ids = canais.map((c) => c.id);
    const base: Cfg = Object.fromEntries(ids.map((id) => [id, { lead: perfilVazio(), outros: perfilVazio() }]));
    if (!ids.length) { setCfg(base); return; }
    void crm.from('wa_ia').select('*').in('canal_id', ids).then(({ data }: { data: (PerfilIa & { canal_id: string; publico: Publico })[] | null }) => {
      for (const r of data ?? []) {
        base[r.canal_id] ??= { lead: perfilVazio(), outros: perfilVazio() };
        base[r.canal_id][r.publico] = {
          ligada: r.ligada, persona: r.persona, objetivo: r.objetivo, passar_humano: r.passar_humano, fora_horario_msg: r.fora_horario_msg,
          sempre: r.sempre, hora_ini: r.hora_ini, hora_fim: r.hora_fim, dias: (r.dias ?? []).map(Number),
          agendar: r.agendar ?? true, confirmar_vespera: r.confirmar_vespera ?? true, lembrete_horas: r.lembrete_horas ?? null, lembrete_msg: r.lembrete_msg ?? '',
        };
      }
      setCfg({ ...base });
    });
  }, [canais]);

  if (!canais.length) return <p className="eqw-dica">Nenhum número ainda. Conecte ou compartilhe um número na aba Números.</p>;
  const atual = canalId ?? canais[0].id;
  const p = cfg[atual]?.[publico] ?? perfilVazio();
  const mudar = (patch: Partial<PerfilIa>) => setCfg((c) => {
    const cur = c[atual] ?? { lead: perfilVazio(), outros: perfilVazio() };
    return { ...c, [atual]: { ...cur, [publico]: { ...cur[publico], ...patch } } };
  });
  const gravar = (canal: string, pub: Publico, perfil: PerfilIa) => crm.from('wa_ia').upsert(
    { canal_id: canal, publico: pub, ...perfil, updated_by: user?.id ?? null }, { onConflict: 'canal_id,publico' },
  );
  const salvar = async () => {
    setOcupado(true); setMsg(null);
    const { error } = await gravar(atual, publico, p);
    setOcupado(false);
    setMsg(error ? { tipo: 'erro', texto: 'Não foi possível salvar (só a administração configura a IA).' } : { tipo: 'ok', texto: 'Comportamento salvo.' });
  };
  // copia os DOIS públicos deste número para todos os números da pessoa
  const replicar = async () => {
    const outros = canais.map((c) => c.id).filter((id) => id !== atual);
    if (!outros.length) return;
    const src = cfg[atual] ?? { lead: perfilVazio(), outros: perfilVazio() };
    setOcupado(true); setMsg(null);
    let falhas = 0;
    for (const id of outros) {
      const a = await gravar(id, 'lead', src.lead); const b = await gravar(id, 'outros', src.outros);
      if (a.error || b.error) falhas++;
    }
    setCfg((c) => ({ ...c, ...Object.fromEntries(outros.map((id) => [id, { lead: { ...src.lead }, outros: { ...src.outros } }])) }));
    setOcupado(false);
    setMsg(falhas ? { tipo: 'erro', texto: `Copiado com ${falhas} falha(s).` } : { tipo: 'ok', texto: `Copiado para ${outros.length} número(s).` });
  };

  return (
    <div className="eqw-corpo">
      <p className="eqw-dica">
        Configure a IA <b>por número</b> e por público. <b>Em branco ou desligado = a IA não atende.</b> Ligar aqui não liga a IA em todas as conversas:
        em <i>Leads</i> ela responde se o público estiver ligado aqui <i>ou</i> se a IA for ligada na conversa; em <i>Outros</i>, só quando alguém liga a IA na conversa.
      </p>
      {canais.length > 1 && (
        <div className="eqw-chips">
          {canais.map((c) => <button key={c.id} type="button" className={`eqw-chip ${atual === c.id ? 'sel' : ''}`} onClick={() => setCanalId(c.id)}>{nomeNumero(c)}</button>)}
        </div>
      )}
      <div className="eqw-abas eqw-abas-2" role="tablist">
        {(['lead', 'outros'] as Publico[]).map((v) => (
          <button key={v} type="button" role="tab" aria-selected={publico === v} className={publico === v ? 'ativo' : ''} onClick={() => setPublico(v)}>{v === 'lead' ? 'Leads' : 'Outros'}</button>
        ))}
      </div>
      <p className="eqw-dica">{PUBLICO_DICA[publico]}</p>

      <div className="eqw-linha"><span><b>Ligar a IA para este público</b></span>
        <label className="eqw-chave"><input type="checkbox" checked={p.ligada} onChange={(e) => mudar({ ligada: e.target.checked })} /><i aria-hidden="true" /></label>
      </div>
      <label className="cx-campo"><span>Persona (quem a IA é)</span>
        <textarea className="cx-input" rows={2} value={p.persona} onChange={(e) => mudar({ persona: e.target.value })} placeholder="Ex.: Você é a Ana, da recepção da Sabrine Nutri. Fala de um jeito leve e acolhedor." />
      </label>
      <label className="cx-campo"><span>Objetivo (o que fazer)</span>
        <textarea className="cx-input" rows={2} value={p.objetivo} onChange={(e) => mudar({ objetivo: e.target.value })} placeholder="Ex.: Entender a idade da criança e a principal queixa, explicar como é a primeira consulta e oferecer horário." />
      </label>
      <label className="cx-campo"><span>Quando passar para uma pessoa da equipe</span>
        <textarea className="cx-input" rows={2} value={p.passar_humano} onChange={(e) => mudar({ passar_humano: e.target.value })} placeholder="Ex.: Pergunta sobre preço, convênio, dúvida de saúde da criança ou quando a família pedir." />
      </label>

      <div className="eqw-caixa">
        <div className="eqw-linha eqw-sem-borda"><span><b>Atender 24 h (ignorar o horário)</b></span>
          <label className="eqw-chave"><input type="checkbox" checked={p.sempre} onChange={(e) => mudar({ sempre: e.target.checked })} /><i aria-hidden="true" /></label>
        </div>
        {!p.sempre && (
          <>
            <div className="eqw-horas">
              <label className="cx-campo"><span>Início</span><input className="cx-input" type="time" value={p.hora_ini} onChange={(e) => mudar({ hora_ini: e.target.value })} /></label>
              <label className="cx-campo"><span>Fim</span><input className="cx-input" type="time" value={p.hora_fim} onChange={(e) => mudar({ hora_fim: e.target.value })} /></label>
            </div>
            <div className="eqw-dias" role="group" aria-label="Dias de atendimento">
              {DIAS.map((d, i) => {
                const on = p.dias.includes(i);
                return <button key={d} type="button" aria-pressed={on} className={on ? 'sel' : ''} onClick={() => mudar({ dias: on ? p.dias.filter((x) => x !== i) : [...p.dias, i].sort((a, b) => a - b) })}>{d}</button>;
              })}
            </div>
          </>
        )}
        <label className="cx-campo"><span>Mensagem fora do horário</span>
          <textarea className="cx-input" rows={2} value={p.fora_horario_msg} onChange={(e) => mudar({ fora_horario_msg: e.target.value })}
            placeholder={p.sempre ? '(24 h ligado — sem mensagem de fora do horário)' : 'Ex.: Nosso horário é de segunda a sexta, das 8h às 18h. Respondemos assim que voltarmos! 💚'} />
        </label>
      </div>

      <div className="eqw-caixa">
        <div className="eqw-linha eqw-sem-borda"><span><b>Marcar consulta na agenda</b><br /><small>A IA oferece os horários livres da Agenda (Gestão) e marca quando a família escolhe.</small></span>
          <label className="eqw-chave"><input type="checkbox" checked={p.agendar} onChange={(e) => mudar({ agendar: e.target.checked })} /><i aria-hidden="true" /></label>
        </div>
        {publico === 'lead' && (
          <div className="eqw-linha eqw-sem-borda"><span><b>Confirmar a consulta na véspera</b><br /><small>Mensagem automática no dia anterior, entre 9h e 19h. A resposta da família marca a consulta como confirmada.</small></span>
            <label className="eqw-chave"><input type="checkbox" checked={p.confirmar_vespera} onChange={(e) => mudar({ confirmar_vespera: e.target.checked })} /><i aria-hidden="true" /></label>
          </div>
        )}
        <div className="eqw-linha eqw-sem-borda"><span><b>Lembrar quem parou de responder</b><br /><small>Uma vez por silêncio, dentro do horário da IA. Em branco = não lembra.</small></span>
          <label className="cx-campo eqw-lembrete-horas"><span>Depois de (horas)</span>
            <input className="cx-input" type="number" min={2} max={720} value={p.lembrete_horas ?? ''} placeholder="Ex.: 24"
              onChange={(e) => mudar({ lembrete_horas: e.target.value === '' ? null : Math.max(2, Math.min(720, Number(e.target.value) || 2)) })} />
          </label>
        </div>
        {p.lembrete_horas != null && (
          <label className="cx-campo"><span>Mensagem do lembrete</span>
            <textarea className="cx-input" rows={2} value={p.lembrete_msg} onChange={(e) => mudar({ lembrete_msg: e.target.value })}
              placeholder="Ex.: Oi! Ficou alguma dúvida sobre a consulta? Se quiser, vejo um horário para vocês." />
          </label>
        )}
      </div>

      {msg && <p className={msg.tipo === 'erro' ? 'cx-erro' : 'crm-ok'} role={msg.tipo === 'erro' ? 'alert' : 'status'}>{msg.texto}</p>}
      <div className="eqw-botoes">
        <button type="button" className="cx-btn vazado" disabled={ocupado || canais.length < 2} onClick={() => void replicar()}>Copiar para todos os números</button>
        <Link className="cx-btn vazado" to={`/crm/simulador-ia?canal=${atual}&publico=${publico}`}><FlaskConical className="eqw-ico" /> Testar no simulador</Link>
        <span className="eqw-espaco" />
        <button type="button" className="cx-btn cheio" disabled={ocupado} onClick={() => void salvar()}>{ocupado ? 'Salvando…' : 'Salvar comportamento'}</button>
      </div>
    </div>
  );
};
