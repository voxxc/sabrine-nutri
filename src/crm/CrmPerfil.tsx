// CRM · Meu perfil — igual ao do CRM Solvenza: dados pessoais (foto, nome, nascimento, contato de
// emergência), combinações e camadas (sidebar / fundo / personalizado / minhas combinações),
// visual da plataforma (tema de cores + destaque do Preto) e estilo da interface.
import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Bookmark, Camera, Check, LayoutPanelLeft, Palette, Plus, Save, Shapes, Trash2, UserRound } from 'lucide-react';
import { useNpAuth } from '@/terapia/NpAuthContext';
import { crm } from './crmClient';
import { useAparencia } from './tema/aparencia';
import { CONTENT_TONES, customWarnings, isHex, PRESETS, previewOf, sameLayers, SIDEBAR_TONES, type Layers, type SavedCombo } from './tema/theme-layers';
import { THEMES } from './tema/themes';
import { ACCENTS } from './tema/accents';
import { STYLES } from './tema/ui-styles';
import { UI_MODES } from './tema/ui-mode';
import { confirmar } from '@/lib/dialogo';

type Msg = { tipo: 'ok' | 'erro'; texto: string } | null;

// Botão de tom (sidebar / fundo): bolinha da cor + nome.
const ToneChip = ({ label, swatch, active, onClick }: { label: string; swatch: string; active: boolean; onClick: () => void }) => (
  <button type="button" onClick={onClick} className={`cx-tom ${active ? 'ativo' : ''}`}>
    <span className="cx-tom-bola" style={{ background: swatch }} />
    {label}
    {active && <Check className="cx-ico cx-tom-ok" />}
  </button>
);

// Seletor de cor do Personalizado: bolinha (input color nativo) + hex editável + "usar/limpar".
const ColorField = ({ label, hint, value, fallback, active, onChange, onClear }: {
  label: string; hint: string; value?: string; fallback: string; active: boolean; onChange: (hex: string) => void; onClear: () => void;
}) => {
  const [text, setText] = useState(value ?? fallback);
  useEffect(() => { setText(value ?? fallback); }, [value, fallback]);
  const cur = value ?? fallback;
  return (
    <div className={`cx-cor-campo ${active ? 'ativo' : ''}`}>
      <div className="cx-cor-topo">
        <p>{label}</p>
        {active
          ? <button type="button" onClick={onClear} className="cx-mini-link">voltar ao padrão</button>
          : <button type="button" onClick={() => onChange(cur)} className="cx-mini-link forte">usar</button>}
      </div>
      <p className="cx-cor-dica">{hint}</p>
      <div className="cx-cor-linha">
        <label className="cx-cor-bola" style={{ background: cur }} title="Escolher cor">
          <input type="color" value={cur} onChange={(e) => onChange(e.target.value)} />
        </label>
        <input className="cx-input cx-cor-hex" value={text} maxLength={7} placeholder="#rrggbb"
          onChange={(e) => { const v = e.target.value.trim(); setText(v); if (isHex(v)) onChange(v.toLowerCase()); }} />
      </div>
    </div>
  );
};

// Miniatura do app (sidebar | conteúdo com card e botão) para qualquer combinação.
const Miniatura = ({ cores, sbClara }: { cores: [string, string, string, string]; sbClara: boolean }) => {
  const line = sbClara ? 'oklch(0.3 0.02 260 / 0.35)' : 'oklch(1 0 0 / 0.35)';
  return (
    <div className="cx-mini">
      <div className="cx-mini-sb" style={{ background: cores[0] }}>
        {[70, 55, 62, 48].map((w) => <span key={w} style={{ width: `${w}%`, background: line }} />)}
      </div>
      <div className="cx-mini-ct" style={{ background: cores[1] }}>
        <div className="cx-mini-card" style={{ background: cores[2] }} />
        <span className="cx-mini-btn" style={{ background: cores[3] }} />
      </div>
    </div>
  );
};
const sbEhClara = (l: Layers) => l.sidebar === 'integrada' || l.sidebar === 'vidro' || (l.sidebarLight ?? SIDEBAR_TONES.find((t) => t.id === l.sidebar)?.light ?? false);

// cores de partida do Personalizado (marinho / creme / cobre da marca)
const CUSTOM_START = { sidebar: '#1f2a44', fundo: '#faf7f0', destaque: '#c2672f' };

const CrmPerfil = () => {
  const { user, perfil, recarregar } = useNpAuth();
  const { tema, setTema, destaque, setDestaque, camadas, setCamadas, estilo, setEstilo, modo, setModo, combos, setCombos, prefs, salvarPrefs } = useAparencia();
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [name, setName] = useState('');
  const [birth, setBirth] = useState('');
  const [emergency, setEmergency] = useState('');
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [msg, setMsg] = useState<Msg>(null);
  const [naming, setNaming] = useState(false);
  const [comboName, setComboName] = useState('');

  useEffect(() => { setName(perfil?.nome ?? ''); }, [perfil]);
  useEffect(() => { setBirth(prefs.nascimento ?? ''); setEmergency(prefs.contato_emergencia ?? ''); }, [prefs.nascimento, prefs.contato_emergencia]);
  const aviso = (m: Msg) => { setMsg(m); if (m?.tipo === 'ok') setTimeout(() => setMsg(null), 2500); };

  const uploadPhoto = async (file: File) => {
    if (!user?.id) return;
    if (file.size > 5 * 1024 * 1024) { aviso({ tipo: 'erro', texto: 'A foto passa de 5 MB.' }); return; }
    setUploading(true);
    const ext = (file.name.split('.').pop() || 'jpg').toLowerCase();
    const path = `${user.id}/${Date.now()}.${ext}`;
    const { error } = await crm.storage.from('avatars').upload(path, file, { contentType: file.type || 'image/jpeg', upsert: true });
    if (error) { setUploading(false); aviso({ tipo: 'erro', texto: 'Erro no envio da foto. Use JPG, PNG ou WebP até 5 MB.' }); return; }
    const { data: pub } = crm.storage.from('avatars').getPublicUrl(path);
    await salvarPrefs({ avatar_url: pub.publicUrl });
    setUploading(false);
    aviso({ tipo: 'ok', texto: 'Foto atualizada.' });
  };

  const save = async () => {
    setSaving(true);
    const nomeOk = name.trim() && name.trim() !== perfil?.nome ? !(await crm.rpc('crm_meu_nome', { _nome: name.trim() })).error : true;
    const ok = await salvarPrefs({ nascimento: birth || null, contato_emergencia: emergency.trim() || null });
    setSaving(false);
    if (!nomeOk || !ok) { aviso({ tipo: 'erro', texto: 'Erro ao salvar. Tente de novo.' }); return; }
    await recarregar();
    aviso({ tipo: 'ok', texto: 'Perfil salvo.' });
  };

  const saveCombo = async () => {
    const nm = comboName.trim();
    if (!nm) return;
    const c: SavedCombo = { id: crypto.randomUUID(), name: nm.slice(0, 40), layers: { sidebar: camadas.sidebar, fundo: camadas.fundo, custom: camadas.custom }, theme: tema, mode: modo };
    await setCombos([...combos, c]);
    setComboName(''); setNaming(false);
    aviso({ tipo: 'ok', texto: `Combinação "${c.name}" salva.` });
  };
  const applyCombo = (c: SavedCombo) => { setCamadas(c.layers); if (c.theme) setTema(c.theme); if (c.mode) setModo(c.mode); };
  const deleteCombo = async (c: SavedCombo) => {
    if (!await confirmar(`Excluir a combinação "${c.name}"?`)) return;
    await setCombos(combos.filter((x) => x.id !== c.id));
  };

  const custom = camadas.custom ?? {};
  const setCustom = (patch: Partial<Layers>, colors: Partial<typeof custom>) => setCamadas({ ...camadas, ...patch, custom: { ...custom, ...colors } });
  const warnings = customWarnings(camadas);
  const initials = (name || user?.email || 'U').slice(0, 2).toUpperCase();

  return (
    <div className="cx-perfil">
      <div>
        <h1 className="cx-perfil-titulo"><UserRound className="cx-ico" /> Meu perfil</h1>
        <p className="cx-sub">Seus dados pessoais e o visual da plataforma.</p>
      </div>
      {msg && <p className={msg.tipo === 'erro' ? 'cx-erro' : 'crm-ok'} role={msg.tipo === 'erro' ? 'alert' : 'status'}>{msg.texto}</p>}

      {/* Dados pessoais */}
      <section className="cx-card cx-perfil-card">
        <h3>Dados pessoais</h3>
        <div className="cx-perfil-foto">
          <div className="cx-perfil-avatar-wrap">
            <span className="cx-perfil-avatar">{prefs.avatar_url ? <img src={prefs.avatar_url} alt={name} /> : initials}</span>
            <button type="button" className="cx-perfil-camera" onClick={() => fileRef.current?.click()} title="Trocar foto"><Camera className="cx-ico" /></button>
            <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" hidden
              onChange={(e) => { const f = e.target.files?.[0]; if (f) void uploadPhoto(f); e.target.value = ''; }} />
          </div>
          <div>
            <p className="cx-perfil-email">{user?.email}</p>
            <p className="cx-dica-esq">{uploading ? 'Enviando foto…' : 'JPG ou PNG, até 5 MB.'}</p>
          </div>
        </div>
        <div className="cx-form-grade">
          <label className="cx-campo"><span>Nome completo</span><input className="cx-input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Seu nome completo" maxLength={120} /></label>
          <label className="cx-campo"><span>Data de nascimento</span><input className="cx-input" type="date" value={birth} onChange={(e) => setBirth(e.target.value)} /></label>
          <label className="cx-campo cx-col-toda"><span>Contato de emergência</span><input className="cx-input" value={emergency} onChange={(e) => setEmergency(e.target.value)} placeholder="Nome e telefone de quem acionar em emergência" maxLength={200} /></label>
        </div>
        <div><button type="button" className="cx-btn cheio" onClick={() => void save()} disabled={saving}><Save className="cx-ico" /> {saving ? 'Salvando…' : 'Salvar dados'}</button></div>
      </section>

      {/* Combinações prontas + camadas */}
      <section className="cx-card cx-perfil-card">
        <h3 className="cx-com-ico"><LayoutPanelLeft className="cx-ico" /> Combinações e camadas</h3>
        <p className="cx-sub">Escolha uma combinação pronta ou monte a sua: a sidebar e o fundo do conteúdo têm cores independentes. Aplicado na hora e salvo no seu perfil.</p>
        <div className="cx-grade-temas">
          {PRESETS.map((p) => {
            const active = sameLayers(camadas, p.layers) && (!p.theme || tema === p.theme) && (!p.mode || modo === p.mode);
            return (
              <button key={p.id} type="button" className={`cx-tema-opcao ${active ? 'ativo' : ''}`}
                onClick={() => { setCamadas(p.layers); if (p.theme) setTema(p.theme); if (p.mode) setModo(p.mode); }}>
                <Miniatura cores={p.preview} sbClara={sbEhClara(p.layers)} />
                <span className="cx-tema-nome"><span>{p.name}</span>{active && <Check className="cx-ico" />}</span>
                <small>{p.desc}</small>
              </button>
            );
          })}
        </div>

        <div className="cx-perfil-duas">
          <div>
            <p className="cx-rotulo">Sidebar</p>
            <p className="cx-dica-esq">Cor do menu lateral. "Do tema" usa a do tema de cores abaixo.</p>
            <div className="cx-tons">
              {SIDEBAR_TONES.map((t) => <ToneChip key={t.id} label={t.name} swatch={t.swatch} active={camadas.sidebar === t.id} onClick={() => setCamadas({ ...camadas, sidebar: t.id })} />)}
            </div>
          </div>
          <div>
            <p className="cx-rotulo">Fundo do conteúdo</p>
            <p className="cx-dica-esq">Área de trabalho (fundo, cards, bordas) — também define se o app fica claro ou escuro. "Do tema" usa o fundo do tema de cores.</p>
            <div className="cx-tons">
              {UI_MODES.map((m) => (
                <ToneChip key={`auto-${m.id}`} label={`Do tema · ${m.id === 'dark' ? 'escuro' : 'claro'}`}
                  swatch={m.id === 'dark' ? 'oklch(0.129 0.042 264.695)' : 'oklch(0.98 0.008 80)'}
                  active={camadas.fundo === 'auto' && modo === m.id}
                  onClick={() => { setCamadas({ ...camadas, fundo: 'auto' }); setModo(m.id); }} />
              ))}
              {CONTENT_TONES.filter((t) => t.id !== 'auto').map((t) => <ToneChip key={t.id} label={t.name} swatch={t.swatch} active={camadas.fundo === t.id} onClick={() => setCamadas({ ...camadas, fundo: t.id })} />)}
            </div>
          </div>
        </div>

        {/* Personalizado */}
        <div className="cx-perfil-bloco">
          <div className="cx-perfil-bloco-cab">
            <div>
              <p className="cx-rotulo cx-com-ico"><Palette className="cx-ico" /> Personalizado</p>
              <p className="cx-dica-esq">Escolha as cores que quiser. Texto, bordas, hover e cards o CRM deriva sozinho. A tela toda é a prévia: muda enquanto você escolhe.</p>
            </div>
            {(camadas.sidebar === 'custom' || camadas.fundo === 'custom' || custom.destaque) && (
              <button type="button" className="cx-btn" onClick={() => setCamadas({ sidebar: camadas.sidebar === 'custom' ? 'tema' : camadas.sidebar, fundo: camadas.fundo === 'custom' ? 'auto' : camadas.fundo })}>Limpar personalizado</button>
            )}
          </div>
          <div className="cx-grade-tres">
            <ColorField label="Sidebar" hint="Cor do menu lateral." value={custom.sidebar} fallback={CUSTOM_START.sidebar} active={camadas.sidebar === 'custom'}
              onChange={(h) => setCustom({ sidebar: 'custom' }, { sidebar: h })} onClear={() => setCamadas({ ...camadas, sidebar: 'tema', custom: { ...custom, sidebar: undefined } })} />
            <ColorField label="Fundo do conteúdo" hint="Área de trabalho. Cor escura deixa o app no escuro." value={custom.fundo} fallback={CUSTOM_START.fundo} active={camadas.fundo === 'custom'}
              onChange={(h) => setCustom({ fundo: 'custom' }, { fundo: h })} onClear={() => setCamadas({ ...camadas, fundo: 'auto', custom: { ...custom, fundo: undefined } })} />
            <ColorField label="Destaque" hint="Botões, links, foco e item ativo do menu." value={custom.destaque} fallback={CUSTOM_START.destaque} active={!!custom.destaque}
              onChange={(h) => setCustom({}, { destaque: h })} onClear={() => setCamadas({ ...camadas, custom: { ...custom, destaque: undefined } })} />
          </div>
          {warnings.length > 0 && (
            <div className="cx-avisos-cor">{warnings.map((w) => <p key={w}><AlertTriangle className="cx-ico" /> {w}</p>)}</div>
          )}
        </div>

        {/* Minhas combinações */}
        <div className="cx-perfil-bloco">
          <div className="cx-perfil-bloco-cab">
            <div>
              <p className="cx-rotulo cx-com-ico"><Bookmark className="cx-ico" /> Minhas combinações</p>
              <p className="cx-dica-esq">Guarde a combinação atual (camadas, personalizado, tema e modo) com um nome para voltar a ela com um clique.</p>
            </div>
            {!naming && <button type="button" className="cx-btn" onClick={() => setNaming(true)}><Plus className="cx-ico" /> Salvar a atual</button>}
          </div>
          {naming && (
            <div className="cx-chave-linha">
              <input autoFocus className="cx-input cx-curto" value={comboName} onChange={(e) => setComboName(e.target.value)} placeholder="Nome (ex.: Noturno, Consultório…)" maxLength={40}
                onKeyDown={(e) => { if (e.key === 'Enter') void saveCombo(); if (e.key === 'Escape') { setNaming(false); setComboName(''); } }} />
              <button type="button" className="cx-btn cheio" onClick={() => void saveCombo()} disabled={!comboName.trim()}>Salvar</button>
              <button type="button" className="cx-btn" onClick={() => { setNaming(false); setComboName(''); }}>Cancelar</button>
            </div>
          )}
          {combos.length === 0 ? (
            <p className="cx-vazio-tracejado">Nenhuma salva ainda. Monte a sua acima e clique em "Salvar a atual".</p>
          ) : (
            <div className="cx-grade-temas">
              {combos.map((c) => {
                const active = sameLayers(camadas, c.layers) && (!c.theme || tema === c.theme) && (!c.mode || modo === c.mode);
                return (
                  <div key={c.id} className={`cx-tema-opcao cx-combo ${active ? 'ativo' : ''}`}>
                    <button type="button" onClick={() => applyCombo(c)}>
                      <Miniatura cores={previewOf(c.layers)} sbClara={sbEhClara(c.layers)} />
                      <span className="cx-tema-nome"><span>{c.name}</span>{active && <Check className="cx-ico" />}</span>
                    </button>
                    <button type="button" className="cx-combo-x" onClick={() => void deleteCombo(c)} title="Excluir"><Trash2 className="cx-ico" /></button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* Visual / tema */}
      <section className="cx-card cx-perfil-card">
        <h3 className="cx-com-ico"><Palette className="cx-ico" /> Visual da plataforma</h3>
        <p className="cx-sub">Escolha um tema de cores. É aplicado na hora e fica salvo no seu perfil.</p>
        <div className="cx-grade-temas quatro">
          {THEMES.map((t) => {
            const active = tema === t.id;
            return (
              <button key={t.id} type="button" className={`cx-tema-opcao ${active ? 'ativo' : ''}`} onClick={() => { setTema(t.id); if (t.id === 'preto') setModo('dark'); }}>
                <div className="cx-tema-faixa">
                  <span style={{ background: t.swatch[0] }} />
                  <span style={{ background: t.id === 'preto' ? (ACCENTS.find((a) => a.id === destaque)?.color ?? t.swatch[1]) : t.swatch[1] }} />
                </div>
                <span className="cx-tema-nome"><span>{t.name}</span>{active && <Check className="cx-ico" />}</span>
              </button>
            );
          })}
        </div>
        {tema === 'preto' && (
          <div className="cx-perfil-bloco">
            <p className="cx-rotulo">Cor de destaque</p>
            <p className="cx-dica-esq">Combine o preto OLED com um realce. Muda só botões, foco e o item ativo — o fundo continua preto.</p>
            <div className="cx-destaques">
              {ACCENTS.map((a) => {
                const on = destaque === a.id;
                return (
                  <button key={a.id} type="button" onClick={() => setDestaque(a.id)} title={a.name} aria-label={a.name} className="cx-destaque"
                    style={{ background: a.color, boxShadow: on ? `0 0 0 2px var(--card), 0 0 0 4px ${a.color}` : 'none' }}>
                    {on && <Check className="cx-ico" style={{ color: a.fg }} />}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* Estilo da interface */}
      <section className="cx-card cx-perfil-card">
        <h3 className="cx-com-ico"><Shapes className="cx-ico" /> Estilo da interface</h3>
        <p className="cx-sub">Muda só o "acabamento" (cantos, sombras) — os botões e funções continuam iguais. Aplicado na hora e salvo no seu perfil.</p>
        <div className="cx-grade-temas seis">
          {STYLES.map((s) => {
            const active = estilo === s.id;
            return (
              <button key={s.id} type="button" className={`cx-tema-opcao ${active ? 'ativo' : ''}`} onClick={() => setEstilo(s.id)}>
                <div className="cx-estilo-previa">
                  <div style={{ borderRadius: s.preview.radius, boxShadow: s.preview.shadow, border: s.preview.border ?? '1px solid var(--border)' }}>
                    <span style={{ borderRadius: `calc(${s.preview.radius} * 0.6)` }} />
                  </div>
                </div>
                <span className="cx-tema-nome"><span>{s.name}</span>{active && <Check className="cx-ico" />}</span>
                <small className="cx-uma-linha">{s.desc}</small>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
};

export default CrmPerfil;
