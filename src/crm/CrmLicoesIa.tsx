// Simulador da IA · correções ("essa resposta ficou ruim, o certo era assim").
// Cada correção fica em ia_licoes e entra nas instruções da IA, no simulador e no atendimento de verdade.
import { useState, type FormEvent } from 'react';
import { GraduationCap, Pencil, Trash2 } from 'lucide-react';
import { CrmJanela } from './CrmUi';
import { crm } from './crmClient';
import './meta-ads.css';
import { confirmar } from '@/lib/dialogo';

export type Licao = { id: string; pergunta: string; resposta_ruim: string | null; certo: string; ativa: boolean; created_at: string };
export const carregarLicoes = async (): Promise<Licao[]> => {
  const { data } = await crm.from('ia_licoes').select('*').order('created_at', { ascending: false });
  return (data ?? []) as Licao[];
};

/** Janela de corrigir uma resposta (nova) ou de editar uma correção já salva. */
export const JanelaLicao = ({ licao, pergunta, resposta, aoFechar, aoSalvar }: {
  licao?: Licao; pergunta: string; resposta: string | null; aoFechar: () => void; aoSalvar: (l: Licao) => void;
}) => {
  const [f, setF] = useState({ pergunta: licao?.pergunta ?? pergunta, certo: licao?.certo ?? '' });
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');
  const salvar = async (e: FormEvent) => {
    e.preventDefault();
    if (!f.pergunta.trim() || !f.certo.trim()) return;
    setSalvando(true); setErro('');
    const linha = { pergunta: f.pergunta.trim().slice(0, 1500), certo: f.certo.trim().slice(0, 2000), resposta_ruim: (licao ? licao.resposta_ruim : resposta)?.slice(0, 1500) || null };
    const q = licao ? crm.from('ia_licoes').update(linha).eq('id', licao.id) : crm.from('ia_licoes').insert(linha);
    const { data, error } = await q.select('*').single();
    setSalvando(false);
    if (error || !data) { setErro('Não foi possível salvar a correção.'); return; }
    aoSalvar(data as Licao);
  };
  const ruim = licao ? licao.resposta_ruim : resposta;
  return (
    <CrmJanela titulo={licao ? 'Editar correção' : 'Corrigir a IA'} aoFechar={aoFechar}>
      <form className="cx-form" onSubmit={salvar}>
        <label className="cx-campo"><span>Quando a família disser algo como</span>
          <textarea className="cx-input" rows={2} maxLength={1500} value={f.pergunta} onChange={(e) => setF({ ...f, pergunta: e.target.value })} required /></label>
        {ruim && <div className="cx-campo"><span>A IA respondeu</span><p className="lic-ruim">{ruim}</p></div>}
        <label className="cx-campo"><span>O certo era</span>
          <textarea className="cx-input" rows={4} maxLength={2000} autoFocus value={f.certo} onChange={(e) => setF({ ...f, certo: e.target.value })} required
            placeholder="Escreva a resposta certa, ou explique com as suas palavras. Ex.: antes de falar o valor, perguntar o nome e a idade da criança." /></label>
        <p className="cx-dica-esq">A IA passa a seguir isto em toda conversa parecida, aqui e no WhatsApp de verdade.</p>
        {erro && <p className="cx-erro" role="alert">{erro}</p>}
        <div className="crm-form-acoes">
          <button type="button" className="cx-btn" onClick={aoFechar}>Cancelar</button>
          <button type="submit" className="cx-btn cheio" disabled={salvando || !f.certo.trim() || !f.pergunta.trim()}>{salvando ? 'Salvando…' : licao ? 'Salvar' : 'Salvar e responder de novo'}</button>
        </div>
      </form>
    </CrmJanela>
  );
};

/** Lista do que a IA já aprendeu: ligar/desligar, editar e apagar. */
export const ListaLicoes = ({ licoes, podeEditar, aoMudar }: { licoes: Licao[]; podeEditar: boolean; aoMudar: (f: (l: Licao[]) => Licao[]) => void }) => {
  const [editando, setEditando] = useState<Licao | null>(null);
  const [erro, setErro] = useState('');
  const alternar = async (l: Licao) => {
    setErro('');
    aoMudar((x) => x.map((y) => (y.id === l.id ? { ...y, ativa: !l.ativa } : y))); // na hora
    const { error } = await crm.from('ia_licoes').update({ ativa: !l.ativa }).eq('id', l.id);
    if (error) { aoMudar((x) => x.map((y) => (y.id === l.id ? l : y))); setErro('Não foi possível mudar.'); }
  };
  const apagar = async (l: Licao) => {
    if (!await confirmar('Apagar esta correção? A IA volta a responder como antes.')) return;
    setErro('');
    const { error } = await crm.from('ia_licoes').delete().eq('id', l.id);
    if (error) setErro('Não foi possível apagar.'); else aoMudar((x) => x.filter((y) => y.id !== l.id));
  };
  return (
    <section className="cx-card lic">
      <h2><GraduationCap aria-hidden="true" /> O que a IA já aprendeu {licoes.length > 0 && <span>{licoes.filter((l) => l.ativa).length}</span>}</h2>
      {licoes.length === 0 ? (
        <p className="cx-sub">Nada ainda. {podeEditar ? 'Quando uma resposta ficar ruim, clique em “Corrigir” embaixo dela e escreva o certo.' : 'As correções são feitas pela administração.'}</p>
      ) : (
        <ul>
          {licoes.map((l) => (
            <li key={l.id} className={l.ativa ? '' : 'desligada'}>
              <div><p><small>Quando disserem</small> {l.pergunta}</p><p><small>O certo é</small> {l.certo}</p></div>
              {podeEditar && (
                <div className="lic-acoes">
                  <button type="button" role="switch" aria-checked={l.ativa} className={`ma-chave${l.ativa ? ' ligada' : ''}`} title={l.ativa ? 'Em uso: clique para desligar' : 'Desligada: clique para usar'} aria-label="Usar esta correção" onClick={() => void alternar(l)}><i /></button>
                  <button type="button" className="ma-ico" title="Editar" aria-label="Editar correção" onClick={() => setEditando(l)}><Pencil /></button>
                  <button type="button" className="ma-ico" title="Apagar" aria-label="Apagar correção" onClick={() => void apagar(l)}><Trash2 /></button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {erro && <p className="cx-erro" role="alert">{erro}</p>}
      {editando && <JanelaLicao licao={editando} pergunta="" resposta={null} aoFechar={() => setEditando(null)}
        aoSalvar={(n) => { aoMudar((x) => x.map((y) => (y.id === n.id ? n : y))); setEditando(null); }} />}
    </section>
  );
};
