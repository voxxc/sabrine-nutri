// Menu do botão direito (conversa e mensagem), no estilo do menu de contexto do Vouti CRM / WhatsApp Web.
// Abre onde o mouse clicou, não sai da tela, fecha com Esc, clique fora ou rolagem. Itens podem ter submenu.
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';

export type ItemMenu =
  | 'sep'
  | { rotulo: string; icone?: ReactNode; acao?: () => void; perigo?: boolean; desabilitado?: boolean; nota?: string; sub?: ItemMenu[] };

export type MenuAberto = { x: number; y: number; itens: ItemMenu[] } | null;

export const MenuContexto = ({ menu, fechar }: { menu: MenuAberto; fechar: () => void }) => {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);

  useLayoutEffect(() => {
    if (!menu || !ref.current) { setPos(null); return; }
    const r = ref.current.getBoundingClientRect();
    setPos({ x: Math.max(4, Math.min(menu.x, window.innerWidth - r.width - 6)), y: Math.max(4, Math.min(menu.y, window.innerHeight - r.height - 6)) });
  }, [menu]);

  useEffect(() => {
    if (!menu) return;
    const fora = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) fechar(); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') fechar(); };
    const rolou = (e: Event) => { if (!ref.current?.contains(e.target as Node)) fechar(); };
    window.addEventListener('mousedown', fora);
    window.addEventListener('keydown', esc);
    window.addEventListener('scroll', rolou, true);
    window.addEventListener('resize', fechar);
    return () => {
      window.removeEventListener('mousedown', fora); window.removeEventListener('keydown', esc);
      window.removeEventListener('scroll', rolou, true); window.removeEventListener('resize', fechar);
    };
  }, [menu, fechar]);

  if (!menu) return null;
  return (
    <div ref={ref} className="cv-ctx" role="menu" style={{ left: pos?.x ?? menu.x, top: pos?.y ?? menu.y, visibility: pos ? 'visible' : 'hidden' }}
      onContextMenu={(e) => e.preventDefault()}>
      <Itens itens={menu.itens} fechar={fechar} />
    </div>
  );
};

const Itens = ({ itens, fechar }: { itens: ItemMenu[]; fechar: () => void }) => (
  <>
    {itens.map((it, i) => (it === 'sep' ? <hr key={`s${i}`} /> : <Item key={`${it.rotulo}${i}`} it={it} fechar={fechar} />))}
  </>
);

const Item = ({ it, fechar }: { it: Exclude<ItemMenu, 'sep'>; fechar: () => void }) => {
  const [sub, setSub] = useState(false);
  if (it.sub) {
    return (
      <div className="cv-ctx-sub" onMouseEnter={() => setSub(true)} onMouseLeave={() => setSub(false)}>
        <button type="button" role="menuitem" aria-haspopup="menu" aria-expanded={sub} onClick={() => setSub((v) => !v)}>
          {it.icone}<span>{it.rotulo}</span><ChevronRight className="cv-ctx-seta" />
        </button>
        {sub && <div className="cv-ctx cv-ctx-filho" role="menu"><Itens itens={it.sub} fechar={fechar} /></div>}
      </div>
    );
  }
  return (
    <>
      <button type="button" role="menuitem" className={it.perigo ? 'perigo' : ''} disabled={it.desabilitado}
        onClick={() => { fechar(); it.acao?.(); }}>
        {it.icone}<span>{it.rotulo}</span>
      </button>
      {it.nota && <p className="cv-ctx-nota">{it.nota}</p>}
    </>
  );
};
