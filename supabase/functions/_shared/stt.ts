// Transcrição de áudio (mensagens de voz do WhatsApp). Usa o provedor escolhido em CRM › Configurações ›
// IA & Transcrição (Gemini, Deepgram ou OpenAI); se faltar a chave dele, tenta o Gemini.
import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { encode as paraBase64 } from 'https://deno.land/std@0.168.0/encoding/base64.ts'

export async function transcrever(db: SupabaseClient, bytes: Uint8Array, mime: string): Promise<string | null> {
  const { data: aj } = await db.from('crm_ajustes').select('stt_provedor, stt_modelo, stt_idioma').maybeSingle()
  const { data: ks } = await db.from('crm_chaves').select('nome, valor')
  const chave = (n: string) => (ks ?? []).find((k: any) => k.nome === n)?.valor as string | undefined
  let prov = (aj?.stt_provedor ?? 'gemini') as 'gemini' | 'deepgram' | 'openai'
  let modelo = aj?.stt_modelo || ''
  if (!chave(prov)) { if (!chave('gemini')) return null; prov = 'gemini'; modelo = '' }
  const base = (mime || 'audio/ogg').split(';')[0].trim()
  let texto = ''

  if (prov === 'gemini') {
    modelo = /^gemini/.test(modelo) ? modelo : 'gemini-2.5-flash'
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelo)}:generateContent?key=${encodeURIComponent(chave('gemini')!)}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [
          { inline_data: { mime_type: base, data: paraBase64(bytes) } },
          { text: 'Transcreva este áudio de WhatsApp em português do Brasil, palavra por palavra. Responda só com a transcrição, sem comentários. Se não houver fala, responda vazio.' },
        ] }],
        generationConfig: { temperature: 0, maxOutputTokens: 1500 },
      }),
    })
    const d = await r.json().catch(() => ({}))
    if (!r.ok) throw new Error(`Gemini (transcrição) respondeu ${r.status}`)
    texto = (d?.candidates?.[0]?.content?.parts ?? []).map((x: any) => x.text ?? '').join('').trim()
  } else if (prov === 'deepgram') {
    const r = await fetch(`https://api.deepgram.com/v1/listen?model=${encodeURIComponent(modelo || 'nova-3')}&language=${encodeURIComponent(aj?.stt_idioma || 'pt-BR')}&smart_format=true`, {
      method: 'POST', headers: { Authorization: `Token ${chave('deepgram')}`, 'Content-Type': base }, body: bytes,
    })
    const d = await r.json().catch(() => ({}))
    if (!r.ok) throw new Error(`Deepgram respondeu ${r.status}`)
    texto = String(d?.results?.channels?.[0]?.alternatives?.[0]?.transcript ?? '').trim()
  } else {
    const fd = new FormData()
    fd.append('file', new Blob([bytes], { type: base }), `audio.${base.includes('mpeg') ? 'mp3' : base.split('/')[1] || 'ogg'}`)
    fd.append('model', modelo || 'gpt-4o-transcribe')
    fd.append('language', 'pt')
    const r = await fetch('https://api.openai.com/v1/audio/transcriptions', { method: 'POST', headers: { Authorization: `Bearer ${chave('openai')}` }, body: fd })
    const d = await r.json().catch(() => ({}))
    if (!r.ok) throw new Error(`OpenAI (transcrição) respondeu ${r.status}`)
    texto = String(d?.text ?? '').trim()
  }
  await db.from('crm_ia_uso').insert({ provedor: prov, tipo: 'transcricao', modelo: modelo || null, user_id: null })
  return texto || null
}
