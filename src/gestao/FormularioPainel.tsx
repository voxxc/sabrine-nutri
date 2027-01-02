// Ficha › Anamnese: pedir o formulário à família (link), acompanhar e conferir o que ela respondeu.
import { useEffect, useState } from 'react';
import { Copy, MessageCircle, Send } from 'lucide-react';
import { crm, linkWhatsApp, telefoneBonito } from '@/crm/crmClient';
import { ANAMNESE, chamarFormulario, COLUNAS_FORM, dia, respondida, type Formulario, type Paciente, type Respostas } from './gesClient';
import { avisarPaciente } from './pacienteLink';
import { confirmar } from '@/lib/dialogo';

const PERGUNTAS = ANAMNESE.flatMap((b) => b.perguntas);
const emTexto = (v: string | string[] | undefined) => (Array.isArray(v) ? v.join(', ') : v ?? '').trim();
const quando = (iso: string) => new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const norm = (v: string, k: string) => (k === 'telefone' ? v.replace(/\D/g, '').slice(-8) : v.trim().toLowerCase());
const CADASTRO: [keyof Paciente & ('nome' | 'nascimento' | 'responsavel' | 'telefone' | 'email' | 'cidade'), string][] = [['nome', 'Nome'], ['nascimento', 'Nascimento'], ['responsavel', 'Responsável'], ['telefone', 'Telefone'], ['email', 'E-mail'], ['cidade', 'Cidade']];

export const FormularioPainel = ({ p, r, mudarR, salvar }: { p: Paciente; r: Respostas; mudarR: (id: string, v: string | string[]) => void; salvar: (x: Partial<Paciente>, ok?: string) => Promise<boolean> }) => {
  const [fs, setFs] = useState<Formulario[] | null>(null);
  const [url, setUrl] = useState(''); const [ocupado, setOcupado] = useState(false); const [erro, setErro] = useState(''); const [ok, setOk] = useState('');
  const carregar = async () => {
    const { data, error } = await crm.from('ges_formularios').select(COLUNAS_FORM).eq('paciente_id', p.id).is('cancelado_em', null).order('created_at', { ascending: false });
    if (error) setErro('Não foi possível carregar o formulário da família.'); else setFs((data ?? []) as unknown as Formulario[]);
  };
  useEffect(() => { void carregar(); }, [p.id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!fs) return erro ? <p className="cx-erro">{erro}</p> : null;

  const aberto = fs.find((f) => !f.enviado_em); const vencido = !!aberto && new Date(aberto.expira_em).getTime() < Date.now();
  const enviados = fs.filter((f) => f.enviado_em); const novo = enviados.find((f) => !f.conferido_em); const ultimo = novo ?? enviados[0];
  const respostaCadastro = (f: Formulario, k: (typeof CADASTRO)[number][0]) => (k === 'responsavel' ? (f.dados.parentesco === 'Sou o paciente' ? '' : f.dados.respondente) : f.dados[k]) ?? '';
  const difCad = novo ? CADASTRO.filter(([k]) => { const v = respostaCadastro(novo, k); return v && norm(v, k) !== norm(String(p[k] ?? ''), k); }) : [];
  const difAna = novo ? PERGUNTAS.filter((q) => respondida(novo.respostas[q.id]) && emTexto(novo.respostas[q.id]) !== emTexto(r[q.id])) : [];

  const pedir = async () => {
    setOcupado(true); setErro(''); setOk('');
    try { const x = await chamarFormulario<{ url: string }>({ acao: 'link', paciente_id: p.id }); setUrl(x.url); await carregar(); avisarPaciente(p.id); } catch (e) { setErro((e as Error).message); }
    setOcupado(false);
  };
  const copiar = async () => { try { await navigator.clipboard.writeText(url); setOk('Link copiado.'); } catch { setErro('Não deu para copiar: selecione o link e copie.'); } };
  const marcar = async (f: Formulario, x: Partial<Formulario>) => {
    const antes = fs; setErro(''); setFs(x.cancelado_em ? fs.filter((y) => y.id !== f.id) : fs.map((y) => (y.id === f.id ? { ...y, ...x } : y)));
    const { error } = await crm.from('ges_formularios').update(x).eq('id', f.id);
    if (error) { setFs(antes); setErro('Não foi possível salvar. Tente de novo.'); return; }
    if (x.cancelado_em) setUrl('');
    avisarPaciente(p.id);
  };
  const texto = `Olá! Para a Nutri Sabrine se preparar para a consulta de ${p.nome.split(' ')[0]}, responda este formulário. Dá para parar e continuar depois pelo mesmo link:\n${url}`;
  const wa = !p.nao_contatar ? linkWhatsApp(p.telefone) : null;
  const ativo = p.situacao !== 'falecido' && !p.arquivado_em;

  return (
    <section className="cx-bloco gp-formfam">
      <div className="cx-bloco-cab"><h2>Formulário da família</h2>
        {novo ? <span className="cx-tag atencao">Respostas novas</span> : aberto ? <span className="cx-tag info">{vencido ? 'Link vencido' : aberto.salvo_em ? 'Respondendo' : aberto.aberto_em ? 'Link aberto' : 'Aguardando'}</span> : ultimo ? <span className="cx-tag boa">Conferido</span> : null}</div>
      {!novo && !aberto && !ultimo && <p className="cx-dica-esq">A família responde pelo celular antes da consulta, e as respostas entram nesta anamnese.</p>}
      {aberto && <p className="cx-dica-esq">{vencido ? `O link venceu em ${new Date(aberto.expira_em).toLocaleDateString('pt-BR')}. Gere de novo: o que já foi respondido continua lá.` : aberto.salvo_em ? `A família começou a responder. Última alteração em ${quando(aberto.salvo_em)}.` : aberto.aberto_em ? `Aberto em ${quando(aberto.aberto_em)}, ainda sem respostas.` : `Link criado em ${quando(aberto.created_at)} e ainda não aberto.`}{!vencido && ` Vale até ${new Date(aberto.expira_em).toLocaleDateString('pt-BR')}.`}</p>}

      {ultimo && <>
        <p className="cx-dica-esq">Respondido por {ultimo.dados.respondente}{ultimo.dados.parentesco ? ` (${ultimo.dados.parentesco.toLowerCase()})` : ''} em {quando(ultimo.enviado_em!)}.</p>
        {novo && (difCad.length + difAna.length === 0 ? <p className="crm-ok">Tudo o que a família respondeu já está na ficha.</p> : <>
          <p className="cx-aviso">O que estava em branco já foi preenchido. Aqui a resposta da família é <b>diferente</b> do que está na ficha: escolha o que vale.</p>
          <ul className="gp-dif">
            {difCad.map(([k, rot]) => { const v = respostaCadastro(novo, k); const mostra = (x: string) => (k === 'nascimento' ? dia(x) : k === 'telefone' ? telefoneBonito(x) : x); return <li key={k}><b>{rot}</b><p><small>Na ficha</small>{mostra(String(p[k] ?? '')) || 'Em branco'}</p><p><small>Família</small>{mostra(v)}</p><button type="button" className="cx-btn" onClick={() => void salvar({ [k]: v } as Partial<Paciente>)}>Usar a da família</button></li>; })}
            {difAna.map((q) => <li key={q.id}><b>{q.rot}</b><p><small>Na ficha</small>{emTexto(r[q.id]) || 'Em branco'}</p><p><small>Família</small>{emTexto(novo.respostas[q.id])}</p><button type="button" className="cx-btn" onClick={() => mudarR(q.id, novo.respostas[q.id])}>Usar a da família</button></li>)}
          </ul></>)}
        <details className="gp-original"><summary>Ler as respostas como a família enviou</summary>
          <dl className="gp-clinico">{PERGUNTAS.filter((q) => respondida(ultimo.respostas[q.id])).map((q) => <div key={q.id}><dt>{q.rot}</dt><dd>{emTexto(ultimo.respostas[q.id])}</dd></div>)}</dl></details>
      </>}

      {url && <div className="gp-link"><input className="cx-input" readOnly value={url} onFocus={(e) => e.target.select()} aria-label="Link do formulário" />
        <button type="button" className="cx-btn cheio" onClick={() => void copiar()}><Copy className="cx-ico" /> Copiar</button>
        {wa && <a className="cx-btn" href={`${wa}?text=${encodeURIComponent(texto)}`} target="_blank" rel="noreferrer"><MessageCircle className="cx-ico" /> Abrir no WhatsApp</a>}</div>}
      {erro && <p className="cx-erro" role="alert">{erro}</p>}{ok && <p className="crm-ok" role="status">{ok}</p>}
      <div className="crm-form-acoes">
        {aberto && <button type="button" className="cx-btn" onClick={async () => { if (await confirmar(aberto.salvo_em ? 'Cancelar o link? A família já começou a responder e não vai conseguir continuar.' : 'Cancelar o link? Ele para de funcionar.', { ok: 'Cancelar link', nao: 'Voltar' })) void marcar(aberto, { cancelado_em: new Date().toISOString() }); }}>Cancelar link</button>}
        {ativo && !url && <button type="button" className={`cx-btn${novo ? '' : ' cheio'}`} disabled={ocupado} onClick={() => void pedir()}><Send className="cx-ico" /> {ocupado ? 'Gerando…' : aberto ? (vencido ? 'Gerar link de novo' : 'Ver o link') : ultimo ? 'Pedir de novo' : 'Gerar link'}</button>}
        {novo && <button type="button" className="cx-btn cheio" onClick={() => void marcar(novo, { conferido_em: new Date().toISOString() })}>Já conferi</button>}
      </div>
    </section>
  );
};
