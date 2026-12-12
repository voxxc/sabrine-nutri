import { useState } from 'react';
import { Link } from 'react-router-dom';
import { NpPagina } from './NpPagina';
import { NpPrato, NpWordmark } from './NpMarca';
import fotoSabrine from './sabrine-portrait.jpg'; // foto do site nutrisabrine.com.br (original, só reduzida)
import { DEGRAUS } from './npClient';
import { useNpAuth } from './NpAuthContext';

const PASSOS = [
  { t: 'Consulta', d: 'A nutricionista avalia a criança e define os objetivos da fase: textura, variedade, rotina, autonomia.' },
  { t: 'Plano', d: 'Ela monta o plano com estratégias, receitas e vídeos da biblioteca e envia para a família.' },
  { t: 'Em casa', d: 'A família segue o passo a passo, no ritmo da criança, com o modo calmo quando precisar.' },
  { t: 'Registro', d: 'Cada pequeno avanço vira um registro. A nutricionista acompanha e ajusta antes do retorno.' },
];

const TIPOS = [
  { t: 'Estratégias', d: 'Como apresentar, quanto oferecer, o que dizer e o que evitar à mesa.', c: 'var(--damasco)', i: 'E' },
  { t: 'Receitas', d: 'Com adaptação de textura, substituições e alerta de alérgenos.', c: 'var(--caramelo-claro)', i: 'R' },
  { t: 'Vídeos', d: 'Demonstrações curtas, gravadas pela equipe, para ver antes de fazer.', c: 'var(--salvia)', i: 'V' },
  { t: 'Montagem da mesa', d: 'Prato, ambiente e rotina que deixam a refeição mais previsível.', c: 'var(--sobre-oliva)', i: 'M' },
];

const CUIDADOS = [
  { i: '◐', t: 'Modo calmo', d: 'Um toque desliga animações e movimento. Pensado para crianças e famílias com sensibilidade sensorial.' },
  { i: '✓', t: 'Só quem cuida vê', d: 'Os dados da criança ficam visíveis apenas para a família convidada e para a nutricionista responsável.' },
  { i: '§', t: 'LGPD na base', d: 'Dados de saúde e de crianças tratados com consentimento do responsável e regras de acesso no banco.' },
];

const NpLanding = () => {
  const { user, perfil } = useNpAuth();
  const [degrau, setDegrau] = useState(0);
  const logado = !!(user && perfil);

  return (
    <NpPagina>
      <header className="np-topo">
        <div className="np-w">
          <Link to="/" aria-label="NeuroPaladar, início"><NpWordmark /></Link>
          <nav aria-label="Seções">
            <a href="#como">Como funciona</a>
            <a href="#biblioteca">Biblioteca</a>
            <a href="#cuidado">Cuidado</a>
          </nav>
          <Link className="np-btn claro peq" to={logado ? '/app' : '/entrar'}>{logado ? 'Abrir minha área' : 'Entrar'}</Link>
        </div>
      </header>

      <main>
        <section className="np-hero">
          <div className="np-w">
            <div className="np-hero-in">
              <p className="np-eyebrow">Terapia alimentar infantil</p>
              <h1>A terapia alimentar, <em>na prática,</em> dentro de casa.</h1>
              <p className="np-lead">
                O NeuroPaladar leva o plano da consulta para a rotina da família: o que oferecer, como apresentar e como
                registrar cada pequeno avanço da criança à mesa, um degrau por vez.
              </p>
              <div className="np-acoes">
                <Link className="np-btn cheio" to={logado ? '/app' : '/entrar'}>{logado ? 'Abrir minha área' : 'Entrar'}</Link>
                <a className="np-btn vazado" href="#como">Como funciona</a>
              </div>
              <p className="np-nota"><span className="np-pto" aria-hidden="true" />Acesso por convite, para pacientes em acompanhamento com a Nutri Sabrine.</p>
            </div>
            <figure className="np-hero-foto">
              <img src={fotoSabrine} alt="Sabrine Zambiazi, nutricionista, no consultório" width={1100} height={1096} loading="eager" />
              <figcaption><b>Sabrine Zambiazi</b><span>Nutricionista · Cascavel/PR</span></figcaption>
            </figure>
          </div>
        </section>

        <section className="np-faixa areia" id="como">
          <div className="np-w">
            <div className="np-cabeca np-rev">
              <p className="np-eyebrow">Os dois lados da mesa</p>
              <h2 className="np-h2">Quem orienta e quem oferece, <em>no mesmo plano.</em></h2>
            </div>
            <div className="np-lados">
              <article className="np-lado np-rev">
                <p className="np-quem">Para a nutricionista</p>
                <h3>Prescreve, envia e acompanha.</h3>
                <ul className="np-verbos">
                  <li><b>Monta</b>o plano de cada criança com conteúdos da biblioteca.</li>
                  <li><b>Libera</b>receitas e vídeos no momento certo do tratamento.</li>
                  <li><b>Acompanha</b>os registros da família entre uma consulta e outra.</li>
                </ul>
              </article>
              <article className="np-lado np-rev">
                <p className="np-quem">Para a família</p>
                <h3>Entende, aplica e registra.</h3>
                <ul className="np-verbos">
                  <li><b>Recebe</b>o plano por convite, com tudo explicado em linguagem simples.</li>
                  <li><b>Aplica</b>em casa, vendo o vídeo antes e a receita adaptada.</li>
                  <li><b>Registra</b>o degrau do dia: olhou, tocou, provou, comeu.</li>
                </ul>
              </article>
            </div>

            <div className="np-cabeca np-rev" style={{ marginTop: 96 }}>
              <p className="np-eyebrow">Como funciona</p>
              <h2 className="np-h2">Da consulta à mesa em <em>quatro passos.</em></h2>
            </div>
            <ol className="np-passos">
              {PASSOS.map((p, i) => (
                <li key={p.t} className="np-passo np-rev" style={{ transitionDelay: `${i * 90}ms` }}>
                  <span className="n">{i + 1}</span>
                  <h3>{p.t}</h3>
                  <p>{p.d}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="np-faixa oliva" id="biblioteca">
          <div className="np-w">
            <div className="np-cabeca np-rev">
              <p className="np-eyebrow">Biblioteca</p>
              <h2 className="np-h2">Conteúdo feito pela equipe, <em>liberado pela nutricionista.</em></h2>
              <p className="np-lead">Cada material é marcado por objetivo, idade e textura, para que o plano chegue certo para cada criança.</p>
            </div>
            <div className="np-tipos">
              {TIPOS.map((t, i) => (
                <article key={t.t} className="np-tipo np-rev" style={{ transitionDelay: `${i * 80}ms` }}>
                  <span className="ico" style={{ background: t.c, color: 'var(--oliva-fundo)' }} aria-hidden="true">{t.i}</span>
                  <h3>{t.t}</h3>
                  <p>{t.d}</p>
                </article>
              ))}
            </div>
            <div className="np-demos">
              <article className="np-demo np-rev">
                <h3>A escada de aproximação</h3>
                <p>O alimento novo não precisa ser comido no primeiro dia. Cada degrau conta como avanço. Toque nos degraus:</p>
                <div className="np-escada" role="group" aria-label="Degraus da escada de aproximação">
                  {DEGRAUS.map((d, i) => (
                    <button
                      key={d.n}
                      type="button"
                      className={`np-degrau ${i < degrau ? 'feito' : ''}`}
                      aria-pressed={i === degrau}
                      onClick={() => setDegrau(i)}
                    >
                      <span className="bola">{d.n}</span>
                      {d.nome}
                    </button>
                  ))}
                </div>
                <p className="np-escada-texto" aria-live="polite"><b>{DEGRAUS[degrau].nome}.</b> {DEGRAUS[degrau].desc}</p>
              </article>
              <article className="np-demo np-rev">
                <h3>Textura é parte do plano</h3>
                <p>Crocante, macio, úmido, seco: a biblioteca filtra receitas pelas texturas que a criança já aceita e pelas que estão em treino.</p>
                <div className="np-texturas">
                  <div className="np-tex crocante"><div className="pad" /><span>Crocante</span></div>
                  <div className="np-tex macio"><div className="pad" /><span>Macio</span></div>
                  <div className="np-tex umido"><div className="pad" /><span>Úmido</span></div>
                  <div className="np-tex seco"><div className="pad" /><span>Seco</span></div>
                </div>
              </article>
            </div>
          </div>
        </section>

        <section className="np-faixa" id="cuidado">
          <div className="np-w">
            <div className="np-cabeca np-rev">
              <p className="np-eyebrow">Cuidado</p>
              <h2 className="np-h2">Feito para a rotina <em>de cada família.</em></h2>
            </div>
            <div className="np-cuidados">
              {CUIDADOS.map((c, i) => (
                <article key={c.t} className="np-cuidado np-rev" style={{ transitionDelay: `${i * 80}ms` }}>
                  <span className="ic" aria-hidden="true">{c.i}</span>
                  <h3>{c.t}</h3>
                  <p>{c.d}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="np-faixa oliva np-fim">
          <div className="np-w">
            <div className="np-rev">
              <p className="np-eyebrow">Para as famílias</p>
              <h2 className="np-h2">Recebeu um convite da <em>sua nutricionista?</em></h2>
              <p>Abra o link do convite para criar o seu acesso. Se você já tem conta, é só entrar. Ainda não é paciente? Conheça o trabalho da Nutri Sabrine.</p>
              <div className="np-acoes">
                <Link className="np-btn claro" to={logado ? '/app' : '/entrar'}>{logado ? 'Abrir minha área' : 'Entrar'}</Link>
                <a className="np-btn contorno-claro" href="https://nutrisabrine.com.br" target="_blank" rel="noopener noreferrer">Conhecer a Nutri Sabrine</a>
              </div>
            </div>
            <NpPrato legenda={false} />
          </div>
        </section>
      </main>

      <footer className="np-rodape">
        <div className="np-w">
          <NpWordmark />
          <nav aria-label="Rodapé">
            <Link to="/privacidade">Privacidade</Link>
            <a href="https://nutrisabrine.com.br" target="_blank" rel="noopener noreferrer">nutrisabrine.com.br</a>
            <a href="https://vouti.com.br" target="_blank" rel="noopener noreferrer">Uma plataforma Vouti</a>
          </nav>
        </div>
      </footer>
    </NpPagina>
  );
};

export default NpLanding;
