import { Link } from 'react-router-dom';
import { NpPagina } from './NpPagina';
import { NpWordmark } from './NpMarca';

// RASCUNHO: texto-base para revisão jurídica antes de valer como termo definitivo.
const NpPrivacidade = () => (
  <NpPagina>
    <header className="np-topo">
      <div className="np-w">
        <Link to="/" aria-label="NeuroPaladar, início"><NpWordmark /></Link>
        <Link className="np-btn claro peq" to="/entrar" style={{ marginLeft: 'auto' }}>Entrar</Link>
      </div>
    </header>
    <main className="np-w">
      <article className="np-doc">
        <p className="np-eyebrow">Termo de uso e privacidade</p>
        <h1>Como cuidamos dos dados <em>da sua família.</em></h1>
        <p className="versao">Versão 1, de 28 de novembro de 2026.</p>

        <h2>1. O que é o NeuroPaladar</h2>
        <p>
          O NeuroPaladar é uma plataforma de apoio ao acompanhamento nutricional infantil. Ele leva para casa o plano definido
          pela nutricionista em consulta e permite que a família registre a evolução da criança à mesa. A plataforma é
          operada pela Vouti e usada pela nutricionista responsável pelo atendimento.
        </p>
        <p>O NeuroPaladar não substitui a consulta, não faz diagnóstico e não serve para emergências.</p>

        <h2>2. Quais dados tratamos</h2>
        <ul>
          <li>Do responsável: nome, e-mail, telefone (se informado), grau de parentesco e a data do aceite deste termo.</li>
          <li>Da criança: nome, data de nascimento, alergias, texturas aceitas e recusadas, observações da nutricionista e o plano alimentar.</li>
          <li>Registros feitos pela família: degrau da escada de aproximação, alimento, comentários e fotos, quando enviadas.</li>
        </ul>

        <h2>3. Para que usamos</h2>
        <p>
          Somente para o acompanhamento nutricional da criança: montar e enviar o plano, liberar conteúdos adequados e permitir
          que a nutricionista acompanhe a evolução entre as consultas. Não vendemos dados, não usamos para publicidade e não
          compartilhamos com terceiros além dos fornecedores de infraestrutura necessários para a plataforma funcionar.
        </p>

        <h2>4. Base legal</h2>
        <p>
          Dados de saúde são dados sensíveis (Lei 13.709/2018, LGPD, art. 11) e dados de crianças exigem consentimento específico
          de um dos pais ou do responsável legal (art. 14). Ao aceitar o convite, você declara ser responsável pela criança e
          consente com o tratamento descrito neste termo, para a finalidade de tutela da saúde em atendimento feito por
          profissional de saúde.
        </p>

        <h2>5. Quem vê o quê</h2>
        <ul>
          <li>A família vê apenas as crianças às quais foi vinculada por convite.</li>
          <li>A nutricionista vê apenas os próprios pacientes.</li>
          <li>A equipe de conteúdo vê a biblioteca, não os dados das crianças.</li>
          <li>Essas regras são aplicadas diretamente no banco de dados, não apenas na tela.</li>
        </ul>

        <h2>6. Guarda e segurança</h2>
        <p>
          Os dados ficam em servidor próprio da Vouti, com acesso restrito, conexão criptografada e arquivos (fotos e vídeos) em área
          privada, liberados apenas por links temporários. Mantemos os dados enquanto durar o acompanhamento e pelo prazo exigido
          pelas normas profissionais aplicáveis; depois disso, são excluídos ou anonimizados.
        </p>

        <h2>7. Seus direitos</h2>
        <p>
          Você pode pedir, a qualquer momento, acesso, correção, cópia ou exclusão dos dados, e revogar este consentimento.
          A revogação encerra o acesso à plataforma, sem afetar o atendimento presencial. Para isso, fale com a sua
          nutricionista ou escreva para contato@vouti.com.br.
        </p>

        <h2>8. Mudanças neste termo</h2>
        <p>Se este termo mudar de forma relevante, avisaremos na plataforma e pediremos um novo aceite quando a lei exigir.</p>
      </article>
    </main>
    <footer className="np-rodape">
      <div className="np-w">
        <NpWordmark />
        <nav aria-label="Rodapé"><Link to="/">Início</Link><a href="https://vouti.com.br" target="_blank" rel="noopener noreferrer">Uma plataforma Vouti</a></nav>
      </div>
    </footer>
  </NpPagina>
);

export default NpPrivacidade;
