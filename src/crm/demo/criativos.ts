// Artes dos anúncios de exemplo: desenhos simples de comida (sem pessoas), feitos em SVG na hora.
type Arte = { fundo: string; tinta: string; linhas: string[]; figura: 'prato' | 'cenoura' | 'tigela' | 'lancheira' | 'frutas' };
const FIG: Record<Arte['figura'], string> = {
  prato: '<circle cx="300" cy="395" r="150" fill="#fffdf8"/><circle cx="300" cy="395" r="112" fill="#f1ebdf"/><path d="M215 395a85 85 0 0 1 85-85v85z" fill="#7d9464"/><path d="M300 310a85 85 0 0 1 85 85h-85z" fill="#dd9450"/><path d="M215 395a85 85 0 0 0 170 0z" fill="#efe0b9"/><circle cx="262" cy="428" r="7" fill="#c9b483"/><circle cx="300" cy="446" r="7" fill="#c9b483"/><circle cx="338" cy="426" r="7" fill="#c9b483"/>',
  cenoura: '<g transform="rotate(24 300 400)"><path d="M250 320q50-30 100 0l-38 210q-12 26-24 0z" fill="#e2873f"/><path d="M262 380h40M298 430h38M276 470h26" stroke="#c46d2b" stroke-width="7" stroke-linecap="round"/><path d="M300 310q-54-34-50-86 46 10 50 60 4-64 40-78 18 58-22 104z" fill="#6f8a57"/></g>',
  tigela: '<path d="M150 380h300q-10 140-150 140T150 380z" fill="#fffdf8"/><ellipse cx="300" cy="380" rx="150" ry="36" fill="#eec07a"/><circle cx="248" cy="374" r="13" fill="#d98d3f"/><circle cx="300" cy="386" r="13" fill="#8aa06e"/><circle cx="350" cy="372" r="13" fill="#d98d3f"/><path d="M400 360l78-104" stroke="#b98d57" stroke-width="16" stroke-linecap="round"/>',
  lancheira: '<rect x="150" y="300" width="300" height="210" rx="30" fill="#fffdf8"/><path d="M240 300v-26q0-26 26-26h68q26 0 26 26v26" fill="none" stroke="#fffdf8" stroke-width="18"/><rect x="174" y="326" width="120" height="158" rx="16" fill="#efe0b9"/><rect x="310" y="326" width="116" height="72" rx="16" fill="#8aa06e"/><rect x="310" y="412" width="116" height="72" rx="16" fill="#e2a062"/><path d="M194 452l80-90v90z" fill="#d8b878"/>',
  frutas: '<circle cx="230" cy="420" r="82" fill="#c8584a"/><path d="M230 342q0-34 30-46" stroke="#6b4a2f" stroke-width="10" fill="none" stroke-linecap="round"/><path d="M262 306q40-14 56 18-40 14-56-18z" fill="#7d9464"/><circle cx="380" cy="438" r="66" fill="#e9a23f"/><path d="M380 372v132M314 438h132M334 392l92 92M426 392l-92 92" stroke="#f6c878" stroke-width="5"/>',
};
const svg = (a: Arte) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600"><rect width="600" height="600" fill="${a.fundo}"/><g transform="translate(48 62) scale(.84)">${FIG[a.figura]}</g>${a.linhas.map((l, i) => `<text x="300" y="${136 + i * 50}" text-anchor="middle" font-family="Georgia,serif" font-size="40" font-weight="600" fill="${a.tinta}">${l}</text>`).join('')}<text x="300" y="556" text-anchor="middle" font-family="Arial,sans-serif" font-size="16" letter-spacing="3" fill="${a.tinta}" opacity=".75">ARTE DE EXEMPLO</text></svg>`;
export const arte = (a: Arte) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg(a))}`;

const limpo = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;');
/** Prévia no jeito do feed do Instagram (com conta de verdade, quem manda esta prévia é a própria Meta). */
export const previaFeed = (imagem: string, texto: string, video: boolean) => `data:text/html;charset=utf-8,${encodeURIComponent(`<!doctype html><meta charset="utf-8"><style>
body{margin:0;display:grid;justify-items:center;background:#fafafa;font:14px/1.45 system-ui,sans-serif;color:#262626}
article{width:min(100%,360px);background:#fff;border:1px solid #dbdbdb}header{display:flex;gap:10px;align-items:center;padding:10px 12px}
header i{width:32px;height:32px;border-radius:50%;background:#7d8a63;color:#fff;display:grid;place-items:center;font:600 14px Georgia}
header small{display:block;color:#737373;font-size:12px}figure{margin:0;position:relative}img{display:block;width:100%}
figure b{position:absolute;inset:0;margin:auto;width:62px;height:62px;border-radius:50%;background:#0008;display:grid;place-items:center}
figure b:after{content:"";border-left:20px solid #fff;border-block:12px solid #0000;margin-left:5px}
.bt{display:flex;justify-content:space-between;padding:11px 12px;background:#eef1e8;font-weight:600;font-size:13px}p{margin:0;padding:10px 12px 14px}
</style><article><header><i>S</i><div><b>Sabrine Nutri</b><small>Patrocinado · exemplo</small></div></header><figure><img src="${imagem}" alt="">${video ? '<b></b>' : ''}</figure><div class="bt"><span>Saiba mais</span><span>&rsaquo;</span></div><p><b>Sabrine Nutri</b> ${limpo(texto)}</p></article>`)}`;
