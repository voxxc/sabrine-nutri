import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import { NpCarregando } from './NpPagina';
import { NpCampoSenha, NpTelaDividida } from './NpEntrar';
import { npContas } from './npClient';
import { useNpAuth } from './NpAuthContext';

type Info =
  | { valido: false; motivo: string }
  | { valido: true; crianca: string; profissional: string; nome_sugerido: string; logado: { email: string; temPerfil: boolean } | null };

const PARENTESCOS = ['Mãe', 'Pai', 'Avó', 'Avô', 'Responsável legal', 'Cuidador(a)', 'Outro'];

const NpConvite = () => {
  const { token = '' } = useParams();
  const nav = useNavigate();
  const { recarregar, signIn } = useNpAuth();
  const [info, setInfo] = useState<Info | null>(null);
  const [nome, setNome] = useState('');
  const [parentesco, setParentesco] = useState('');
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [aceite, setAceite] = useState(false);
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [jaTenhoConta, setJaTenhoConta] = useState(false);

  const carregar = useCallback(async () => {
    try {
      const r = await npContas<Info>({ action: 'convite_info', token });
      setInfo(r);
      if (r.valido && r.nome_sugerido) setNome((n) => n || r.nome_sugerido);
    } catch (e) {
      setInfo({ valido: false, motivo: (e as Error).message || 'Não foi possível abrir o convite.' });
    }
  }, [token]);

  useEffect(() => { void carregar(); }, [carregar]);

  if (!info) return <NpCarregando />;

  if (!info.valido) {
    return (
      <NpTelaDividida citacao="Um degrau por vez. Cada pequeno avanço à mesa conta.">
        <div>
          <p className="np-eyebrow">Convite</p>
          <h1 style={{ marginTop: 14 }}>Não deu para <em>abrir este link.</em></h1>
        </div>
        <p className="np-erro" role="alert">{(info as { motivo: string }).motivo}</p>
        <Link className="np-btn cheio bloco" to="/entrar">Ir para o login</Link>
      </NpTelaDividida>
    );
  }

  const logado = info.logado;

  // entra com uma conta que já existe no Vouti (sem perfil no NeuroPaladar ainda)
  const entrarExistente = async (e: FormEvent) => {
    e.preventDefault();
    setErro('');
    setEnviando(true);
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password: senha });
    setEnviando(false);
    if (error) { setErro('E-mail ou senha incorretos.'); return; }
    setSenha('');
    setJaTenhoConta(false);
    await carregar();
  };

  const aceitar = async (e: FormEvent) => {
    e.preventDefault();
    setErro('');
    if (!aceite) { setErro('Para continuar, aceite o termo de uso e privacidade.'); return; }
    setEnviando(true);
    try {
      await npContas({
        action: 'convite_aceitar', token, aceite: true, nome: nome.trim(), parentesco,
        ...(logado ? {} : { email: email.trim(), senha }),
      });
      if (logado) {
        await recarregar();
      } else {
        const r = await signIn(email, senha);
        if (r.error) throw new Error('Seu acesso foi criado. Entre com o e-mail e a senha que você escolheu.');
      }
      nav('/app', { replace: true });
    } catch (err) {
      setErro((err as Error).message);
      setEnviando(false);
    }
  };

  const sair = async () => {
    await supabase.auth.signOut({ scope: 'local' });
    await carregar();
  };

  return (
    <NpTelaDividida citacao={`O plano de ${info.crianca} chega aqui, um degrau por vez.`}>
      <div>
        <p className="np-eyebrow">Convite</p>
        <h1 style={{ marginTop: 14 }}>Olá! Vamos criar <em>o seu acesso.</em></h1>
      </div>
      <div className="np-convite-cab">
        <p><b>{info.profissional}</b> convidou você para acompanhar o plano alimentar de <b>{info.crianca}</b> no NeuroPaladar.</p>
      </div>

      {jaTenhoConta && !logado ? (
        <form className="np-form" onSubmit={entrarExistente}>
          <p className="np-lead" style={{ fontSize: 15 }}>Entre com a conta que você já usa no Vouti. Depois é só confirmar o convite.</p>
          <label className="np-campo" htmlFor="np-cv-email-e">
            <span>E-mail</span>
            <input id="np-cv-email-e" className="np-input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required />
          </label>
          <div className="np-campo">
            <span><label htmlFor="np-cv-senha-e">Senha</label></span>
            <NpCampoSenha id="np-cv-senha-e" value={senha} onChange={setSenha} autoComplete="current-password" />
          </div>
          {erro && <p className="np-erro" role="alert">{erro}</p>}
          <button className="np-btn cheio bloco" type="submit" disabled={enviando}>{enviando ? 'Entrando…' : 'Entrar e continuar'}</button>
          <button className="np-btn vazado bloco" type="button" onClick={() => { setJaTenhoConta(false); setErro(''); }}>Voltar e criar acesso novo</button>
        </form>
      ) : (
        <form className="np-form" onSubmit={aceitar}>
          {logado && (
            <p className="np-acesso">
              <span>Você está conectada(o) como <b>{logado.email}</b>. O convite será ligado a esta conta.</span>
              <button type="button" className="np-acao" style={{ justifySelf: 'start' }} onClick={sair}>Usar outra conta</button>
            </p>
          )}
          {!(logado && logado.temPerfil) && (
            <label className="np-campo" htmlFor="np-cv-nome">
              <span>Seu nome</span>
              <input id="np-cv-nome" className="np-input" value={nome} onChange={(e) => setNome(e.target.value)} autoComplete="name" required minLength={2} maxLength={120} />
            </label>
          )}
          <label className="np-campo" htmlFor="np-cv-par">
            <span>Você é</span>
            <select id="np-cv-par" className="np-select" value={parentesco} onChange={(e) => setParentesco(e.target.value)} required>
              <option value="" disabled>Escolha</option>
              {PARENTESCOS.map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
          </label>
          {!logado && (
            <>
              <label className="np-campo" htmlFor="np-cv-email">
                <span>E-mail</span>
                <input id="np-cv-email" className="np-input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required />
              </label>
              <div className="np-campo">
                <span><label htmlFor="np-cv-senha">Crie uma senha (mínimo 8)</label></span>
                <NpCampoSenha id="np-cv-senha" value={senha} onChange={setSenha} autoComplete="new-password" />
              </div>
            </>
          )}
          <label className="np-check">
            <input type="checkbox" checked={aceite} onChange={(e) => setAceite(e.target.checked)} />
            <span>
              Sou responsável por {info.crianca} e concordo com o <Link to="/privacidade" target="_blank">termo de uso e privacidade</Link>,
              incluindo o tratamento dos dados de saúde da criança para o acompanhamento nutricional.
            </span>
          </label>
          {erro && <p className="np-erro" role="alert">{erro}</p>}
          <button className="np-btn cheio bloco" type="submit" disabled={enviando}>{enviando ? 'Criando acesso…' : logado ? 'Confirmar convite' : 'Criar meu acesso'}</button>
          {!logado && (
            <button className="np-btn vazado bloco" type="button" onClick={() => { setJaTenhoConta(true); setErro(''); }}>Já tenho conta no Vouti</button>
          )}
        </form>
      )}
    </NpTelaDividida>
  );
};

export default NpConvite;
