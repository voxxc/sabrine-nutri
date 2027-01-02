// Campo de senha com o olhinho de mostrar / esconder. Começa escondida.
import { useState, type InputHTMLAttributes } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import './campo-senha.css';

export const CampoSenha = (props: Omit<InputHTMLAttributes<HTMLInputElement>, 'type'>) => {
  const [ver, setVer] = useState(false);
  const rotulo = ver ? 'Esconder a senha' : 'Mostrar a senha';
  return (
    <span className="csenha">
      <input {...props} type={ver ? 'text' : 'password'} spellCheck={false} autoCapitalize="none" />
      <button type="button" onClick={() => setVer((v) => !v)} onMouseDown={(e) => e.preventDefault()} aria-label={rotulo} title={rotulo} aria-pressed={ver}>
        {ver ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
      </button>
    </span>
  );
};
