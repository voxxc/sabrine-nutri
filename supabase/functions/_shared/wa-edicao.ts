// Edição de mensagem do WhatsApp novo (secretEncryptedMessage, secretEncType 2 = MESSAGE_EDIT).
// O WhatsApp manda a edição cifrada com o messageSecret da mensagem ORIGINAL; a Evolution não abre.
// Chave = HMAC(HMAC(zeros32, segredo), id + remetenteOriginal + quemEditou + "Message Edit" + 0x01),
// AES-256-GCM sem AAD. Remetente/editor costumam vir como LID (…@lid): testamos os candidatos.
// Tudo pelo WebCrypto (ele confere a etiqueta do GCM; chave errada = erro, não lixo).
// Mesma lógica do Vouti CRM (31/12/2026).

const enc = new TextEncoder()

/** messageSecret/encPayload/encIv chegam como base64, lista de bytes ou {0: x, 1: y, …}. */
export const bytesDe = (o: unknown): Uint8Array | null => {
  if (!o) return null
  if (typeof o === 'string') {
    try {
      const bin = atob(o)
      const out = new Uint8Array(bin.length)
      for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
      return out
    } catch { return null }
  }
  if (Array.isArray(o)) return new Uint8Array(o as number[])
  if (typeof o === 'object') {
    const x = o as Record<string, unknown>
    if (Array.isArray(x.data)) return new Uint8Array(x.data as number[])
    const ks = Object.keys(x).filter((k) => /^\d+$/.test(k)).sort((a, b) => Number(a) - Number(b))
    return ks.length ? new Uint8Array(ks.map((k) => Number(x[k]))) : null
  }
  return null
}

export const paraBase64 = (b: Uint8Array) => {
  let s = ''
  for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i])
  return btoa(s)
}

const juntar = (...partes: Uint8Array[]) => {
  const out = new Uint8Array(partes.reduce((s, p) => s + p.length, 0))
  let i = 0
  for (const p of partes) { out.set(p, i); i += p.length }
  return out
}

const hmac = async (chave: Uint8Array, dado: Uint8Array) => {
  const k = await crypto.subtle.importKey('raw', chave, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, dado))
}

/** Tenta abrir a edição com cada par (remetente, editor). soMesmo: só pares iguais (lista grande). */
export async function decifrarEdicao(segredo: Uint8Array, id: string, candidatos: string[], dado: Uint8Array, iv: Uint8Array, soMesmo = false): Promise<Uint8Array | null> {
  const k0 = await hmac(new Uint8Array(32), segredo)
  for (const a of candidatos) for (const b of (soMesmo ? [a] : candidatos)) {
    const chave = await hmac(k0, juntar(enc.encode(id), enc.encode(a), enc.encode(b), enc.encode('Message Edit'), new Uint8Array([1])))
    try {
      const ck = await crypto.subtle.importKey('raw', chave, 'AES-GCM', false, ['decrypt'])
      return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, ck, dado))
    } catch { /* candidato errado */ }
  }
  return null
}

/** Protobuf mínimo: campos de 1 nível (varint e length-delimited). */
const pbCampos = (b: Uint8Array): Map<number, Uint8Array[]> => {
  const m = new Map<number, Uint8Array[]>()
  let i = 0
  const varint = () => { let r = 0, sh = 0, x; do { x = b[i++]; r += (x & 0x7f) * 2 ** sh; sh += 7 } while (x & 0x80 && i < b.length); return r }
  while (i < b.length) {
    const tag = varint(); const campo = Math.floor(tag / 8); const tipo = tag & 7
    if (tipo === 0) varint()
    else if (tipo === 2) { const n = varint(); (m.get(campo) ?? m.set(campo, []).get(campo)!).push(b.subarray(i, i + n)); i += n }
    else if (tipo === 5) i += 4
    else if (tipo === 1) i += 8
    else break
  }
  return m
}

/** Mensagem decifrada → texto novo (protocolMessage.editedMessage: conversa, texto longo ou legenda). */
export const textoDaEdicao = (msg: Uint8Array): string | null => {
  const td = new TextDecoder()
  const doMessage = (m: Uint8Array): string | null => {
    const f = pbCampos(m)
    if (f.get(1)?.[0]) return td.decode(f.get(1)![0])                        // conversation
    for (const [campo, sub] of [[6, 1], [3, 3], [9, 3], [7, 3]] as const) {   // extendedText.text / imagem, vídeo, documento (legenda)
      const x = f.get(campo)?.[0]
      if (x) { const t = pbCampos(x).get(sub)?.[0]; if (t) return td.decode(t) }
    }
    const proto = f.get(12)?.[0]                                              // protocolMessage
    if (proto) { const ed = pbCampos(proto).get(14)?.[0]; if (ed) return doMessage(ed) }
    return null
  }
  try { return doMessage(msg) } catch { return null }
}

/** Texto novo de uma edição que chega aberta (conversa, texto longo ou legenda). */
export const textoEditado = (m: any): string | null => {
  if (!m) return null
  const t = m.conversation ?? m.extendedTextMessage?.text ?? m.imageMessage?.caption ?? m.videoMessage?.caption
    ?? m.documentMessage?.caption ?? m.message?.conversation ?? m.message?.extendedTextMessage?.text
  return typeof t === 'string' ? t : null
}
