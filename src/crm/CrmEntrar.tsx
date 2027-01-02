// CRM · tela de entrada (mesmas contas do sistema da Sabrine; só a equipe passa).
import { useEffect, useState, type FormEvent } from 'react';
import { CampoSenha } from '@/lib/CampoSenha';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useNpAuth } from '@/terapia/NpAuthContext';
import './crm-temas.css';
import './crm-tema.css';
import './crm.css';

const CrmEntrar = () => {
  const { user, perfil, loading, ehCrm, signIn } = useNpAuth();
  const nav = useNavigate();
  const loc = useLocation();
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);
  const destino = (loc.state as { de?: string } | null)?.de ?? '/crm';

  useEffect(() => {
    document.title = 'Entrar · CRM Sabrine Nutri';
    if (!document.getElementById('cx-fonte')) {
      const l = document.createElement('link');
      l.id = 'cx-fonte'; l.rel = 'stylesheet';
      l.href = 'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Cormorant+Garamond:wght@500;600;700&display=swap';
      document.head.appendChild(l);
    }
  }, []);

  if (!loading && user && perfil?.status === 'ativo' && ehCrm) return <Navigate to={destino} replace />;

  const entrar = async (e: FormEvent) => {
    e.preventDefault();
    setErro('');
    setEnviando(true);
    const r = await signIn(email, senha);
    setEnviando(false);
    if (r.error) { setErro(r.error.replace('NeuroPaladar', 'CRM')); return; }
    nav(destino, { replace: true });
  };

  return (
    <div className="crmx cx-tela-login">
      <form className="cx-card cx-login-card" onSubmit={entrar}>
        <img className="cx-login-logo" src="/marca/sabrine-logo-oliva.png" alt="Sabrine Zambiazi Nutricionista" />
        <div>
          <h1>Entrar</h1>
          <p className="cx-sub">Acesso da equipe da clínica.</p>
        </div>
        <label className="cx-campo"><span>E-mail</span>
          <input className="cx-input" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus />
        </label>
        <label className="cx-campo"><span>Senha</span>
          <CampoSenha className="cx-input" autoComplete="current-password" value={senha} onChange={(e) => setSenha(e.target.value)} required />
        </label>
        {erro && <p className="cx-erro" role="alert">{erro}</p>}
        <button className="cx-btn cheio cx-btn-largo" type="submit" disabled={enviando}>{enviando ? 'Entrando…' : 'Entrar'}</button>
      </form>
    </div>
  );
};

export default CrmEntrar;
