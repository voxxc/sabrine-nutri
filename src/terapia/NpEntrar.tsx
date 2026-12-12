import { useState, type FormEvent, type ReactNode } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { NpPagina, NpCarregando } from './NpPagina';
import { NpPrato, NpWordmark } from './NpMarca';
import { useNpAuth } from './NpAuthContext';

/** Tela dividida: lado oliva com a marca e o prato, formulário à direita. */
export const NpTelaDividida = ({ children, citacao }: { children: ReactNode; citacao: string }) => (
  <NpPagina>
    <div className="np-split">
      <aside className="np-split-lado oliva">
        <Link to="/" aria-label="NeuroPaladar, início"><NpWordmark /></Link>
        <NpPrato legenda={false} />
        <p className="np-split-citacao">{citacao}</p>
      </aside>
      <main className="np-split-form">
        <div className="np-caixa">{children}</div>
      </main>
    </div>
  </NpPagina>
);

export const NpCampoSenha = ({ value, onChange, autoComplete, id }: { value: string; onChange: (v: string) => void; autoComplete: string; id: string }) => {
  const [ver, setVer] = useState(false);
  return (
    <div className="np-senha">
      <input id={id} className="np-input" type={ver ? 'text' : 'password'} value={value} onChange={(e) => onChange(e.target.value)} autoComplete={autoComplete} required minLength={autoComplete === 'new-password' ? 8 : undefined} />
      <button type="button" onClick={() => setVer((v) => !v)} aria-pressed={ver}>{ver ? 'Ocultar' : 'Mostrar'}</button>
    </div>
  );
};

const NpEntrar = () => {
  const { user, perfil, loading, signIn } = useNpAuth();
  const nav = useNavigate();
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);

  if (loading) return <NpCarregando />;
  if (user && perfil?.status === 'ativo') return <Navigate to="/app" replace />;

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    setErro('');
    setEnviando(true);
    const r = await signIn(email, senha);
    setEnviando(false);
    if (r.error) setErro(r.error);
    else nav('/app', { replace: true });
  };

  return (
    <NpTelaDividida citacao="Um degrau por vez. Cada pequeno avanço à mesa conta.">
      <div>
        <p className="np-eyebrow">Área do NeuroPaladar</p>
        <h1 style={{ marginTop: 14 }}>Entrar na <em>sua área.</em></h1>
      </div>
      <p className="np-lead">Entre com o e-mail e a senha do seu acesso. Famílias criam o acesso pelo link de convite da nutricionista.</p>
      <form className="np-form" onSubmit={enviar}>
        <label className="np-campo" htmlFor="np-email">
          <span>E-mail</span>
          <input id="np-email" className="np-input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required />
        </label>
        <div className="np-campo">
          <span><label htmlFor="np-senha">Senha</label></span>
          <NpCampoSenha id="np-senha" value={senha} onChange={setSenha} autoComplete="current-password" />
        </div>
        {erro && <p className="np-erro" role="alert">{erro}</p>}
        <button className="np-btn cheio bloco" type="submit" disabled={enviando}>{enviando ? 'Entrando…' : 'Entrar'}</button>
      </form>
      <p className="np-dica">Esqueceu a senha? Peça à sua nutricionista para redefinir o acesso.</p>
    </NpTelaDividida>
  );
};

export default NpEntrar;
