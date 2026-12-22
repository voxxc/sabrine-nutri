// CRM · Google Ads.
import { CrmCabecalho } from './CrmUi';

export const CrmGoogleAds = () => (
  <>
    <CrmCabecalho titulo="Google Ads" enfase="" sub="Campanhas do Google: investimento, cliques e conversões ao lado dos contatos do CRM." />
    <div className="cx-pilha">
      <article className="cx-card">
        <h3>Ainda sem conta conectada</h3>
        <p>Para ligar o Google Ads são necessários: a conta de anúncios da Sabrine (ID de cliente, 10 dígitos), acesso de leitura liberado para o CRM e um token de desenvolvedor aprovado pelo Google. Quando a conta existir, a conexão é feita aqui e os números aparecem nesta tela.</p>
      </article>
      <article className="cx-card">
        <h3>Enquanto isso</h3>
        <p>Contatos que chegam pelo Google podem ser marcados com a origem "Google" ao cadastrar; o Dashboard já mostra quantos vieram de cada origem.</p>
      </article>
    </div>
  </>
);
