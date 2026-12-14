// CRM · Configurações: abas sublinhadas na horizontal (mesmo modelo do CRM Solvenza).
import { Navigate, NavLink, Outlet } from 'react-router-dom';
import { useNpAuth } from '@/terapia/NpAuthContext';
import { Settings } from 'lucide-react';

const ABAS = [
  { para: 'ia', rot: 'IA & Transcrição' },
  { para: 'uso-da-api', rot: 'Uso da API' },
  { para: 'kanban', rot: 'Kanban' },
  { para: 'integracoes', rot: 'Integrações' },
  { para: 'equipe', rot: 'Equipe' },
  { para: 'email', rot: 'Resend / E-mail' },
  { para: 'seguranca', rot: 'Segurança' },
];

/** Título de cada aba (serifado, como no CRM Solvenza). */
export const CrmSecao = ({ titulo, sub, acoes }: { titulo: string; sub?: React.ReactNode; acoes?: React.ReactNode }) => (
  <div className="cx-secao">
    <div>
      <h2>{titulo}</h2>
      {sub && <p className="cx-sub">{sub}</p>}
    </div>
    {acoes && <div className="cx-titulo-acoes">{acoes}</div>}
  </div>
);

const CrmConfigLayout = () => {
  const { ehAdmin } = useNpAuth();
  if (!ehAdmin) return <Navigate to="/crm" replace />;
  return (
    <div className="cx-config">
      <h1 className="cx-config-titulo"><Settings className="cx-ico" /> Configurações</h1>
      <nav className="cx-abas" aria-label="Seções das configurações">
        {ABAS.map((a) => (
          <NavLink key={a.para} to={`/crm/config/${a.para}`} className={({ isActive }) => (isActive ? 'ativo' : '')}>{a.rot}</NavLink>
        ))}
      </nav>
      <Outlet />
    </div>
  );
};

export default CrmConfigLayout;
