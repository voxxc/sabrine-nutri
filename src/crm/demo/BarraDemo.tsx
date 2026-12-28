// Chave "Dados de exemplo" (barra de cima do CRM) e a faixa que avisa que os números são inventados.
import { FlaskConical } from 'lucide-react';
import { demoLigado, trocarDemo } from './estado';

export const ChaveDemo = () => (
  <button type="button" role="switch" aria-checked={demoLigado} className={`dm-chave${demoLigado ? ' ligada' : ''}`} onClick={() => trocarDemo(!demoLigado)}
    title={demoLigado ? 'Voltar aos dados de verdade' : 'Ver esta tela preenchida com anúncios inventados'}>
    <i aria-hidden="true" /> Dados de exemplo
  </button>
);

export const FaixaDemo = () => (
  <p className="dm-faixa" role="status">
    <FlaskConical aria-hidden="true" />
    <span><b>Dados de exemplo.</b> Campanhas, números e leads desta tela são inventados, só para ver como fica. Pode clicar em tudo: nada é gravado.</span>
    <button type="button" className="cx-btn vazado" onClick={() => trocarDemo(false)}>Ver os dados de verdade</button>
  </p>
);
