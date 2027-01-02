import { lazy, Suspense, type ComponentType } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { Dialogos } from '@/lib/dialogo';
import { NpAuthProvider } from '@/terapia/NpAuthContext';

const IrParaSite = () => {
  const { pathname, hash } = useLocation();
  window.location.replace(`/nutrisabrine${pathname.replace(/^\/nutrisabrine/i, '') || '/'}${hash}`);
  return null;
};

// Cada tela em um arquivo próprio, carregado só quando abre.
const pagina = <T extends ComponentType<any>>(carregar: () => Promise<{ default: T }>) => lazy(carregar);
const secao = (nome: 'NpEstrategias' | 'NpReceitas' | 'NpVideos' | 'NpMesa') =>
  pagina(() => import('@/terapia/NpSecao').then((m) => ({ default: m[nome] })));

const NpLanding = pagina(() => import('@/terapia/NpLanding'));
const NpEntrar = pagina(() => import('@/terapia/NpEntrar'));
const NpConvite = pagina(() => import('@/terapia/NpConvite'));
const NpPrivacidade = pagina(() => import('@/terapia/NpPrivacidade'));
const NpShell = pagina(() => import('@/terapia/NpShell'));
const NpInicio = pagina(() => import('@/terapia/NpInicio'));
const NpProfissionais = pagina(() => import('@/terapia/NpProfissionais'));
const NpPacientes = pagina(() => import('@/terapia/NpPacientes'));
const NpPaciente = pagina(() => import('@/terapia/NpPaciente'));
const NpBiblioteca = pagina(() => import('@/terapia/NpBiblioteca'));
const NpConteudo = pagina(() => import('@/terapia/NpConteudo'));
const NpEstrategias = secao('NpEstrategias');
const NpReceitas = secao('NpReceitas');
const NpVideos = secao('NpVideos');
const NpMesa = secao('NpMesa');
const NpEnvio = pagina(() => import('@/terapia/NpEnvio'));
const NpHoje = pagina(() => import('@/terapia/NpHoje'));
const NpPlano = pagina(() => import('@/terapia/NpPlano'));
const npCfg = (nome: 'NpConfigLayout' | 'NpConfigCategorias' | 'NpConfigObjetivos' | 'NpConfigDegraus') =>
  pagina(() => import('@/terapia/NpConfig').then((m) => ({ default: m[nome] })));
const NpConfigLayout = npCfg('NpConfigLayout');
const NpConfigCategorias = npCfg('NpConfigCategorias');
const NpConfigObjetivos = npCfg('NpConfigObjetivos');
const NpConfigDegraus = npCfg('NpConfigDegraus');
const CrmShell = pagina(() => import('@/crm/CrmShell'));
const CrmEntrar = pagina(() => import('@/crm/CrmEntrar'));
const CrmFunil = pagina(() => import('@/crm/CrmFunil'));
const CrmDashboard = pagina(() => import('@/crm/CrmDashboard'));
const CrmPerfil = pagina(() => import('@/crm/CrmPerfil'));
const canal = (nome: 'CrmWhatsMetaDisparos' | 'CrmWhatsMetaConfig' | 'CrmInstagramNotificacoes' | 'CrmInstagramPainel' | 'CrmInstagramConfig' | 'CrmInstagramInfo') =>
  pagina(() => import('@/crm/CrmCanais').then((m) => ({ default: m[nome] })));
const WaMetaDisparos = canal('CrmWhatsMetaDisparos');
const WaMetaConfig = canal('CrmWhatsMetaConfig');
const IgNotificacoes = canal('CrmInstagramNotificacoes');
const IgPainel = canal('CrmInstagramPainel');
const IgConfig = canal('CrmInstagramConfig');
const IgInfo = canal('CrmInstagramInfo');
const meta = (nome: 'CrmMetaAdsLayout' | 'MetaVisao' | 'MetaCampanhas' | 'MetaPublicos' | 'MetaAnalise' | 'MetaGtm') => pagina(() => import('@/crm/CrmMetaAds').then((m) => ({ default: m[nome] })));
const MetaAdsLayout = meta('CrmMetaAdsLayout');
const MetaVisao = meta('MetaVisao');
const MetaCampanhas = meta('MetaCampanhas');
const MetaPublicos = meta('MetaPublicos');
const MetaAnalise = meta('MetaAnalise');
const MetaGtm = meta('MetaGtm');
const MetaCriativos = pagina(() => import('@/crm/CrmMetaCriativos'));
const GoogleAds = pagina(() => import('@/crm/CrmGoogleAds'));
const CrmContatos = pagina(() => import('@/crm/CrmContatos'));
const CrmContato = pagina(() => import('@/crm/CrmContato'));
const CrmTarefas = pagina(() => import('@/crm/CrmTarefas'));
const CrmWhatsAppConexao = pagina(() => import('@/crm/CrmWhatsAppConfig').then((m) => ({ default: () => <m.CrmWhatsAppConfig somenteReconectar /> })));
const CrmSimuladorIa = pagina(() => import('@/crm/CrmSimuladorIa').then((m) => ({ default: m.CrmSimuladorIa })));
const CrmConfigLayout = pagina(() => import('@/crm/CrmConfigLayout'));
const CrmConfigKanban = pagina(() => import('@/crm/CrmConfigKanban'));
const aba = (nome: 'CrmConfigUso' | 'CrmConfigEquipe' | 'CrmConfigEmail' | 'CrmConfigSeguranca') =>
  pagina(() => import('@/crm/CrmConfigAbas').then((m) => ({ default: m[nome] })));
const CrmConfigUso = aba('CrmConfigUso');
const CrmConfigIntegracoes = pagina(() => import('@/crm/CrmIntegracoes').then((m) => ({ default: m.CrmIntegracoes })));
const CrmConfigEquipe = aba('CrmConfigEquipe');
const CrmConfigEmail = aba('CrmConfigEmail');
const CrmConfigSeguranca = aba('CrmConfigSeguranca');
const CrmConversas = pagina(() => import('@/crm/CrmConversas'));
const CrmLeads = pagina(() => import('@/crm/CrmLeads'));
const GesShell = pagina(() => import('@/gestao/GesShell'));
const GesAgenda = pagina(() => import('@/gestao/GesAgenda'));
const GesPacientes = pagina(() => import('@/gestao/GesPacientes'));
const GesPaciente = pagina(() => import('@/gestao/GesPaciente'));
const FormularioFamilia = pagina(() => import('@/gestao/FormularioFamilia'));
const GesConfig = pagina(() => import('@/gestao/GesConfig'));

// endereços antigos (/app/crm/...) do tempo em que o CRM ficava dentro do NeuroPaladar
const ParaCrmNovo = () => {
  const { pathname, search } = useLocation();
  return <Navigate to={pathname.replace(/^\/app\/crm/, '/crm') + search} replace />;
};

export default function App() {
  return (
    <BrowserRouter>
      <NpAuthProvider>
        <Suspense fallback={<div className="np-carregando-pagina" />}>
          <Routes>
            <Route path="/" element={<NpLanding />} />
            <Route path="/entrar" element={<NpEntrar />} />
            <Route path="/convite/:token" element={<NpConvite />} />
            <Route path="/formulario/:token" element={<FormularioFamilia />} />
            <Route path="/privacidade" element={<NpPrivacidade />} />
            <Route path="/app" element={<NpShell />}>
              <Route index element={<NpInicio />} />
              <Route path="profissionais" element={<NpProfissionais />} />
              <Route path="pacientes" element={<NpPacientes />} />
              <Route path="pacientes/:id" element={<NpPaciente />} />
              <Route path="biblioteca" element={<NpBiblioteca />} />
              <Route path="biblioteca/:id" element={<NpConteudo />} />
              <Route path="hoje" element={<NpHoje />} />
              <Route path="plano" element={<NpPlano />} />
              <Route path="envio" element={<NpEnvio />} />
              <Route path="estrategias" element={<NpEstrategias />} />
              <Route path="receitas" element={<NpReceitas />} />
              <Route path="receitas/:cat" element={<NpReceitas />} />
              <Route path="videos" element={<NpVideos />} />
              <Route path="videos/:cat" element={<NpVideos />} />
              <Route path="mesa" element={<NpMesa />} />
              <Route path="mesa/:cat" element={<NpMesa />} />
              <Route path="config" element={<NpConfigLayout />}>
                <Route index element={<Navigate to="categorias" replace />} />
                <Route path="categorias" element={<NpConfigCategorias />} />
                <Route path="objetivos" element={<NpConfigObjetivos />} />
                <Route path="degraus" element={<NpConfigDegraus />} />
              </Route>
            </Route>
            {/* CRM: sistema separado do NeuroPaladar, mesmo login */}
            <Route path="/crm/entrar" element={<CrmEntrar />} />
            <Route path="/crm" element={<CrmShell />}>
              <Route index element={<CrmDashboard />} />
              <Route path="pipelines" element={<CrmFunil />} />
              <Route path="conversas" element={<CrmConversas />} />
              <Route path="conversas/n/:canalId" element={<CrmConversas />} />
              <Route path="whatsapp-meta" element={<CrmConversas filtro="meta" />} />
              <Route path="whatsapp-meta/disparos" element={<WaMetaDisparos />} />
              <Route path="whatsapp-meta/config" element={<WaMetaConfig />} />
              <Route path="instagram" element={<CrmConversas filtro="instagram" />} />
              <Route path="instagram/notificacoes" element={<IgNotificacoes />} />
              <Route path="instagram/painel" element={<IgPainel />} />
              <Route path="instagram/config" element={<IgConfig />} />
              <Route path="instagram/info" element={<IgInfo />} />
              <Route path="meta-ads" element={<MetaAdsLayout />}>
                <Route index element={<MetaVisao />} />
                <Route path="campanhas" element={<MetaCampanhas />} />
                <Route path="criativos" element={<MetaCriativos />} />
                <Route path="publicos" element={<MetaPublicos />} />
                <Route path="analise" element={<MetaAnalise />} />
                <Route path="leads" element={<CrmLeads embutido />} />
                <Route path="gtm" element={<MetaGtm />} />
              </Route>
              <Route path="google-ads" element={<GoogleAds />} />
              <Route path="perfil" element={<CrmPerfil />} />
              <Route path="leads" element={<Navigate to="/crm/meta-ads/leads" replace />} />
              <Route path="contatos" element={<CrmContatos />} />
              <Route path="contatos/:id" element={<CrmContato />} />
              <Route path="agenda" element={<GesAgenda sistema="crm" />} />
              <Route path="tarefas" element={<CrmTarefas />} />
              <Route path="whatsapp" element={<CrmWhatsAppConexao />} />
              <Route path="simulador-ia" element={<CrmSimuladorIa />} />
              <Route path="config" element={<CrmConfigLayout />}>
                <Route index element={<Navigate to="integracoes" replace />} />
                <Route path="ia" element={<Navigate to="/crm/config/integracoes?aba=gemini" replace />} />
                <Route path="uso-da-api" element={<CrmConfigUso />} />
                <Route path="kanban" element={<CrmConfigKanban />} />
                <Route path="integracoes" element={<CrmConfigIntegracoes />} />
                <Route path="equipe" element={<CrmConfigEquipe />} />
                <Route path="email" element={<CrmConfigEmail />} />
                <Route path="seguranca" element={<CrmConfigSeguranca />} />
              </Route>
            </Route>
            {/* Gestão da clínica: agenda, pacientes e (nas próximas fases) atendimento, prontuário e financeiro */}
            <Route path="/gestao" element={<GesShell />}>
              <Route index element={<GesAgenda />} />
              <Route path="pacientes" element={<GesPacientes />} />
              <Route path="pacientes/:id" element={<GesPaciente />} />
              <Route path="config" element={<GesConfig />} />
            </Route>
            <Route path="/app/crm/*" element={<ParaCrmNovo />} />
            {/* site da Nutri Sabrine (cópia estática em public/nutrisabrine): aceita /NutriSabrine também */}
            <Route path="/NutriSabrine/*" element={<IrParaSite />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
        <Dialogos />
      </NpAuthProvider>
    </BrowserRouter>
  );
}
