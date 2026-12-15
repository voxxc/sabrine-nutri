// CRM · ficha de triagem do contato: o que a IA de atendimento descobre na conversa (objetivo principal,
// quem fala, quem encaminhou, presencial ou online, resumo). A equipe pode conferir e corrigir.
import { useEffect, useState, type FormEvent } from 'react';
import { Bot, UserRound } from 'lucide-react';
import { dataHora, OBJETIVO_ROTULO, type CrmContato, type CrmObjetivo } from './crmClient';

type F = { parentesco: string; objetivo: string; objetivo_detalhe: string; encaminhado_por: string; modalidade: string; triagem_resumo: string };
const paraF = (c: CrmContato): F => ({
  parentesco: c.parentesco ?? '', objetivo: c.objetivo ?? '', objetivo_detalhe: c.objetivo_detalhe ?? '',
  encaminhado_por: c.encaminhado_por ?? '', modalidade: c.modalidade ?? '', triagem_resumo: c.triagem_resumo ?? '',
});

export const CrmTriagem = ({ contato, salvar }: { contato: CrmContato; salvar: (patch: Partial<CrmContato>, ok?: string) => Promise<boolean> }) => {
  const [f, setF] = useState<F>(() => paraF(contato));
  const [salvando, setSalvando] = useState(false);
  useEffect(() => setF(paraF(contato)), [contato.id, contato.triagem_em]); // eslint-disable-line react-hooks/exhaustive-deps

  const campo = (k: keyof F) => ({ value: f[k], onChange: (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value })) });
  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    setSalvando(true);
    const obj = (f.objetivo || null) as CrmObjetivo | null;
    await salvar({
      parentesco: f.parentesco.trim() || null,
      objetivo: obj,
      objetivo_detalhe: obj === 'outro' || obj === 'encaminhamento' ? f.objetivo_detalhe.trim() || null : null,
      encaminhado_por: obj === 'encaminhamento' ? f.encaminhado_por.trim() || null : null,
      modalidade: (f.modalidade || null) as CrmContato['modalidade'],
      triagem_resumo: f.triagem_resumo.trim() || null,
      triagem_por: 'equipe',
      triagem_em: new Date().toISOString(),
    }, 'Triagem salva.');
    setSalvando(false);
  };

  return (
    <form className="cx-bloco" onSubmit={enviar}>
      <div className="cx-bloco-cab">
        <h2>Triagem</h2>
        {contato.triagem_em && (
          <span className="cx-tag info cx-triagem-quem">
            {contato.triagem_por === 'ia' ? <Bot className="cx-ico" /> : <UserRound className="cx-ico" />}
            {contato.triagem_por === 'ia' ? 'Feita pela IA' : 'Pela equipe'} · {dataHora(contato.triagem_em)}
          </span>
        )}
      </div>
      <div className="cx-form-grade">
        <label className="cx-campo"><span>Objetivo principal</span>
          <select className="cx-input" {...campo('objetivo')}>
            <option value="">Ainda não sabemos</option>
            {(Object.keys(OBJETIVO_ROTULO) as CrmObjetivo[]).map((k) => <option key={k} value={k}>{OBJETIVO_ROTULO[k]}</option>)}
          </select>
        </label>
        <label className="cx-campo"><span>Quem está falando</span>
          <input className="cx-input" {...campo('parentesco')} maxLength={40} placeholder="Ex.: mãe, pai, avó" list="cx-parentescos" />
          <datalist id="cx-parentescos"><option value="Mãe" /><option value="Pai" /><option value="Avó" /><option value="Avô" /><option value="Responsável" /></datalist>
        </label>
        <label className="cx-campo"><span>Atendimento</span>
          <select className="cx-input" {...campo('modalidade')}>
            <option value="">Não informado</option>
            <option value="presencial">Presencial</option>
            <option value="online">Online</option>
          </select>
        </label>
        {f.objetivo === 'encaminhamento' && (
          <label className="cx-campo"><span>Quem encaminhou</span><input className="cx-input" {...campo('encaminhado_por')} maxLength={120} placeholder="Ex.: Dra. Ana, endocrinologista" /></label>
        )}
      </div>
      {(f.objetivo === 'outro' || f.objetivo === 'encaminhamento') && (
        <label className="cx-campo"><span>{f.objetivo === 'outro' ? 'O que a família procura' : 'Motivo do encaminhamento'}</span>
          <textarea className="cx-input cx-textarea" {...campo('objetivo_detalhe')} rows={2} maxLength={2000} />
        </label>
      )}
      <label className="cx-campo"><span>Resumo da conversa</span>
        <textarea className="cx-input cx-textarea" {...campo('triagem_resumo')} rows={3} maxLength={4000} placeholder="A IA preenche ao atender. A equipe pode completar." />
      </label>
      <div className="crm-form-acoes">
        <button className="cx-btn cheio" type="submit" disabled={salvando}>{salvando ? 'Salvando…' : 'Salvar triagem'}</button>
      </div>
    </form>
  );
};
