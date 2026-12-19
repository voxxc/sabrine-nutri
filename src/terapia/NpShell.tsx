import { lazy, Suspense, useState } from 'react';
import { Link, Navigate, Outlet, useNavigate } from 'react-router-dom';
import { NpCarregando, NpPagina } from './NpPagina';
import { NpWordmark } from './NpMarca';
import { lerModoCalmo, PAPEL_ROTULO, salvarModoCalmo } from './npClient';
import { useNpAuth } from './NpAuthContext';
import { NpVerComoFaixa } from './NpVerComo';
// menu lateral da administração: só carrega (com o CSS do CRM) para quem administra
const NpAdminShell = lazy(() => import('./NpAdminShell'));

export type NpShellCtx = { calmo: boolean };

const iniciais = (nome: string) =>
  nome.trim().split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join('') || '·';

const NpShell = () => {
  const { user, perfil, loading, signOut, ehFamilia, ehAtendente, verComo, sairVerComo } = useNpAuth();
  const nav = useNavigate();
  const [calmo, setCalmo] = useState(lerModoCalmo);

  if (loading) return <NpCarregando />;
  if (!user || !perfil || perfil.status !== 'ativo') return <Navigate to="/entrar" replace />;
  // atendente (recepção) usa só o CRM: nada da parte clínica
  if (ehAtendente) return <Navigate to="/crm" replace />;
  // quem administra (admin, equipe, nutricionista) usa o menu lateral; a família fica com os botões no meio
  if (!ehFamilia) return <Suspense fallback={<NpCarregando />}><NpAdminShell /></Suspense>;

  const alternarCalmo = () => {
    setCalmo((v) => {
      salvarModoCalmo(!v);
      return !v;
    });
  };

  const sair = async () => {
    // no "ver como", Sair só volta para a administração (não desloga o admin)
    if (verComo) { sairVerComo(); nav('/app', { replace: true }); return; }
    await signOut();
    nav('/', { replace: true });
  };

  return (
    <NpPagina calmo={calmo}>
      <NpVerComoFaixa />
      <header className="np-app-topo">
        <div className="np-w">
          <Link to="/app" aria-label="NeuroPaladar, início da área"><NpWordmark /></Link>
          <div className="np-app-eu">
            <button type="button" className="np-calmo-toggle" aria-label="Modo calmo" aria-pressed={calmo} onClick={alternarCalmo} title="Desliga animações e movimento">
              <span className="trilho" aria-hidden="true" /><span className="rot">Modo calmo</span>
            </button>
            <span className="quem">{perfil.nome}<small>{PAPEL_ROTULO[perfil.papel]}</small></span>
            <span className="np-avatar" aria-hidden="true">{iniciais(perfil.nome)}</span>
            <button type="button" className="np-sair" onClick={sair}>Sair</button>
          </div>
        </div>
      </header>
      <main className="np-app-main">
        <div className="np-w">
          <Outlet context={{ calmo } satisfies NpShellCtx} />
        </div>
      </main>
    </NpPagina>
  );
};

export default NpShell;
