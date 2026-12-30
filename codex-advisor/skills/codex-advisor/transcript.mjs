// Il formato del transcript non è documentato: se cambia, meglio un errore che un parere su una conversazione monca.

// Caratteri. Lascia a Codex più di metà dei 272k token di Astra, per leggere i file.
export const BUDGET = 400_000

const taglia = (s, max) =>
  s.length <= max ? s : `${s.slice(0, max * 0.7)}\n[... ${s.length - max} caratteri omessi ...]\n${s.slice(-max * 0.3)}`

const testo = c => (typeof c === 'string' ? c : (c ?? []).map(b => b.text ?? `[${b.type}]`).join('\n'))

const blocchi = r => (Array.isArray(r.message?.content) ? r.message.content : [])

function voci(r) {
  if (r.attachment?.type === 'queued_command') {
    const umano = r.attachment.origin?.kind === 'human'
    return [{ chi: umano ? 'UTENTE' : 'NOTIFICA', testo: testo(r.attachment.prompt), lungo: !umano }]
  }
  if (r.type !== 'user' && r.type !== 'assistant') return []
  const origine = r.origin?.kind
  if (r.isMeta && !origine) return []
  if (typeof r.message.content === 'string') {
    const notifica = origine && origine !== 'human'
    const chi = r.isCompactSummary ? 'RIASSUNTO DELLA PARTE PRECEDENTE' : notifica ? 'NOTIFICA' : 'UTENTE'
    return [{ chi, testo: r.message.content, lungo: notifica }]
  }
  return blocchi(r).flatMap(b => {
    if (b.type === 'text') return [{ chi: r.type === 'user' ? 'UTENTE' : 'CLAUDE', testo: b.text }]
    if (b.type === 'image') return [{ chi: 'UTENTE', testo: '[immagine non inclusa]' }]
    if (b.type === 'tool_use') return [{ chi: `TOOL ${b.name}`, testo: JSON.stringify(b.input), lungo: true }]
    if (b.type === 'tool_result') return [{ chi: 'RISULTATO', testo: testo(b.content), lungo: true }]
    // Il thinking resta fuori, così Codex giudica il lavoro e non segue il ragionamento di Claude.
    if (b.type === 'thinking' || b.type === 'redacted_thinking') return []
    return [{ chi: r.type === 'user' ? 'UTENTE' : 'CLAUDE', testo: `[blocco ${b.type} non incluso]` }]
  })
}

export function conversazione(jsonl, budget = BUDGET) {
  const grezze = jsonl.trim().split('\n')
  const righe = grezze
    .flatMap((s, i) => {
      try {
        return [JSON.parse(s)]
      } catch (e) {
        if (i === grezze.length - 1) return [] // Claude Code può star scrivendo l'ultima riga
        throw e
      }
    })
    .filter(r => r.uuid && !r.isSidechain)

  // Il transcript è un albero: la catena dall'ultima riga alla radice è la conversazione viva.
  const perId = new Map(righe.map(r => [r.uuid, r]))
  const viva = new Set()
  let radice
  for (let r = righe.at(-1); r && !viva.has(r.uuid); r = perId.get(r.parentUuid)) {
    viva.add(r.uuid)
    radice = r
  }
  if (radice?.parentUuid) throw new Error('catena dei messaggi interrotta nel transcript: formato cambiato?')

  // I tool paralleli stanno fuori catena: si recuperano dal messaggio o dalla chiamata a cui appartengono.
  // Il resto fuori catena è stato annullato o già riassunto.
  const messaggi = new Set(righe.filter(r => viva.has(r.uuid) && r.type === 'assistant').map(r => r.message.id))
  const chiamate = new Set()
  const tenute = righe.filter(r => {
    const tieni =
      viva.has(r.uuid) ||
      (r.type === 'assistant' && messaggi.has(r.message.id)) ||
      blocchi(r).some(b => b.type === 'tool_result' && chiamate.has(b.tool_use_id))
    if (tieni) for (const b of blocchi(r)) if (b.type === 'tool_use') chiamate.add(b.id)
    return tieni
  })

  const tutte = tenute.flatMap(voci)
  if (!tutte.some(v => v.chi === 'UTENTE')) throw new Error('nessun messaggio utente nel transcript: formato cambiato?')

  // Se non ci sta, accorcia dal più vecchio: prima i tool, poi i testi di Claude, per ultimi quelli dell'utente.
  const scrivi = () => tutte.map(v => `### ${v.chi}\n${v.testo}`).join('\n\n')
  let eccesso = scrivi().length - budget
  for (const tocca of [v => v.lungo, v => v.chi !== 'UTENTE', () => true])
    for (const v of tutte) {
      if (eccesso <= 0) return scrivi()
      if (!tocca(v)) continue
      const corto = taglia(v.testo, Math.max(300, v.testo.length - eccesso - 100))
      if (corto.length >= v.testo.length) continue
      eccesso -= v.testo.length - corto.length
      v.testo = corto
    }
  return taglia(scrivi(), budget - 100) // 100 per la nota di omissione
}
