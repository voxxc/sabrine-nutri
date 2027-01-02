import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Navigate } from 'react-router-dom';
import { gerarSenha, np, npContas, PAPEL_ROTULO, type NpPapel, type NpPerfil } from './npClient';
import { useNpAuth } from './NpAuthContext';
import { confirmar } from '@/lib/dialogo';

const URL_ENTRAR = `${window.location.origin}/entrar`;

type Acesso = { nome: string; email: string; senha: string | null };

const mensagemAcesso = (a: Acesso) =>
  a.senha
    ? `Olá, ${a.nome.split(' ')[0]}! Seu acesso ao NeuroPaladar está pronto.\n${URL_ENTRAR}\nE-mail: ${a.email}\nSenha: ${a.senha}`
    : `Olá, ${a.nome.split(' ')[0]}! Seu acesso ao NeuroPaladar está pronto.\n${URL_ENTRAR}\nE-mail: ${a.email}\nUse a senha que você já tem.`;

const NpProfissionais = () => {
  const { ehAdmin, user } = useNpAuth();
  const [lista, setLista] = useState<NpPerfil[] | null>(null);
  const [form, setForm] = useState({ nome: '', email: '', papel: 'profissional' as Exclude<NpPapel, 'familia'>, registro: '', telefone: '', senha: gerarSenha() });
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [acesso, setAcesso] = useState<Acesso | null>(null);
  const [copiado, setCopiado] = useState(false);
  const [ocupado, setOcupado] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    const { data } = await np.from('np_perfis').select('*').neq('papel', 'familia').order('created_at', { ascending: true });
    setLista((data as NpPerfil[] | null) ?? []);
  }, []);

  useEffect(() => { if (ehAdmin) void carregar(); }, [ehAdmin, carregar]);

  if (!ehAdmin) return <Navigate to="/app" replace />;

  const campo = (k: keyof typeof form) => ({
    value: form[k],
    onChange: (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value })),
  });

  const criar = async (e: FormEvent) => {
    e.preventDefault();
    setErro('');
    setAcesso(null);
    setEnviando(true);
    try {
      const r = await npContas<{ reaproveitada?: boolean }>({
        action: 'criar_conta', papel: form.papel, nome: form.nome.trim(), email: form.email.trim(), senha: form.senha,
        registro_profissional: form.registro, telefone: form.telefone,
      });
      setAcesso({ nome: form.nome.trim(), email: form.email.trim().toLowerCase(), senha: r.reaproveitada ? null : form.senha });
      setCopiado(false);
      setForm({ nome: '', email: '', papel: 'profissional', registro: '', telefone: '', senha: gerarSenha() });
      await carregar();
    } catch (err) {
      setErro((err as Error).message);
    } finally {
      setEnviando(false);
    }
  };

  const copiar = async () => {
    if (!acesso) return;
    try {
      await navigator.clipboard.writeText(mensagemAcesso(acesso));
      setCopiado(true);
    } catch {
      setCopiado(false);
    }
  };

  const redefinir = async (p: NpPerfil) => {
    if (!await confirmar(`Gerar uma senha nova para ${p.nome}? A senha atual deixa de funcionar.`)) return;
    setOcupado(p.user_id);
    setErro('');
    try {
      const senha = gerarSenha();
      await npContas({ action: 'redefinir_senha', user_id: p.user_id, senha });
      setAcesso({ nome: p.nome, email: p.email ?? '', senha });
      setCopiado(false);
    } catch (err) {
      setErro((err as Error).message);
    } finally {
      setOcupado(null);
    }
  };

  const alternarStatus = async (p: NpPerfil) => {
    const novo = p.status === 'ativo' ? 'bloqueado' : 'ativo';
    if (novo === 'bloqueado' && !await confirmar(`Bloquear o acesso de ${p.nome}?`)) return;
    setOcupado(p.user_id);
    setErro('');
    try {
      await npContas({ action: 'status', user_id: p.user_id, status: novo });
      await carregar();
    } catch (err) {
      setErro((err as Error).message);
    } finally {
      setOcupado(null);
    }
  };

  return (
    <>
      <div className="np-titulo">
        <div>
          <p className="np-eyebrow">Administração</p>
          <h1>Profissionais <em>e equipe.</em></h1>
        </div>
      </div>

      <div className="np-duas">
        <section aria-label="Contas">
          {lista === null ? (
            <p className="np-lead">Carregando…</p>
          ) : (
            <div className="np-tabela-wrap">
              <table className="np-tabela">
                <thead>
                  <tr><th>Nome</th><th>Papel</th><th>Situação</th><th><span className="sr-only">Ações</span></th></tr>
                </thead>
                <tbody>
                  {lista.map((p) => (
                    <tr key={p.user_id}>
                      <td className="nome">{p.nome}<small>{p.email}{p.registro_profissional ? ` · ${p.registro_profissional}` : ''}</small></td>
                      <td>{PAPEL_ROTULO[p.papel]}</td>
                      <td><span className={`np-chip ${p.status === 'ativo' ? 'ok' : 'vermelho'}`}>{p.status === 'ativo' ? 'Ativo' : 'Bloqueado'}</span></td>
                      <td style={{ textAlign: 'right' }}>
                        {p.user_id !== user?.id && (
                          <span style={{ display: 'inline-flex', gap: 6 }}>
                            <button type="button" className="np-acao" disabled={ocupado === p.user_id} onClick={() => redefinir(p)}>Nova senha</button>
                            <button type="button" className={`np-acao ${p.status === 'ativo' ? 'perigo' : ''}`} disabled={ocupado === p.user_id} onClick={() => alternarStatus(p)}>
                              {p.status === 'ativo' ? 'Bloquear' : 'Reativar'}
                            </button>
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {erro && <p className="np-erro" role="alert" style={{ marginTop: 16 }}>{erro}</p>}
        </section>

        <section className="np-card" aria-labelledby="np-novo-t">
          <h3 id="np-novo-t">Nova conta</h3>
          <p>Para nutricionistas e para a equipe que cadastra conteúdo. Famílias entram pelo convite.</p>
          <form className="np-form" onSubmit={criar}>
            <label className="np-campo" htmlFor="np-p-nome"><span>Nome</span><input id="np-p-nome" className="np-input" required minLength={2} {...campo('nome')} /></label>
            <label className="np-campo" htmlFor="np-p-email"><span>E-mail</span><input id="np-p-email" className="np-input" type="email" required autoComplete="off" {...campo('email')} /></label>
            <label className="np-campo" htmlFor="np-p-papel">
              <span>Papel</span>
              <select id="np-p-papel" className="np-select" {...campo('papel')}>
                <option value="profissional">Nutricionista</option>
                <option value="equipe">Equipe de conteúdo</option>
                <option value="admin">Administração</option>
              </select>
            </label>
            {form.papel === 'profissional' && (
              <label className="np-campo" htmlFor="np-p-crn"><span>CRN</span><input id="np-p-crn" className="np-input" placeholder="Ex.: CRN-8 12345" {...campo('registro')} /></label>
            )}
            <label className="np-campo" htmlFor="np-p-tel"><span>Telefone</span><input id="np-p-tel" className="np-input" type="tel" {...campo('telefone')} /></label>
            <div className="np-campo">
              <span><label htmlFor="np-p-senha">Senha inicial</label></span>
              <div className="np-senha">
                <input id="np-p-senha" className="np-input" required minLength={8} autoComplete="new-password" {...campo('senha')} />
                <button type="button" onClick={() => setForm((f) => ({ ...f, senha: gerarSenha() }))}>Gerar</button>
              </div>
            </div>
            <button className="np-btn cheio bloco" type="submit" disabled={enviando}>{enviando ? 'Criando…' : 'Criar conta'}</button>
          </form>
        </section>
      </div>

      {acesso && (
        <div className="np-acesso" role="status" style={{ marginTop: 22 }}>
          <b>Acesso pronto para {acesso.nome}.</b>
          <span>Envie a mensagem abaixo pelo WhatsApp. {acesso.senha ? 'Esta senha não aparece de novo.' : 'O e-mail já tinha conta no Vouti: a senha não foi trocada.'}</span>
          <code style={{ whiteSpace: 'pre-wrap' }}>{mensagemAcesso(acesso)}</code>
          <span><button type="button" className="np-acao" onClick={copiar}>{copiado ? 'Copiado' : 'Copiar mensagem'}</button></span>
        </div>
      )}
    </>
  );
};

export default NpProfissionais;
