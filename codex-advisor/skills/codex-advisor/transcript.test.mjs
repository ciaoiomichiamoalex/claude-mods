// node --test
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { conversazione } from './transcript.mjs'

const riga = (uuid, parentUuid, type, content, { id = uuid, ...altro } = {}) => JSON.stringify({ uuid, parentUuid, type, message: { id, content }, ...altro })
const jsonl = (...righe) => righe.join('\n')

test('tiene i tool paralleli fuori dalla catena, scarta thinking e messaggi meta', () => {
  const t = conversazione(jsonl(
    riga('u1', null, 'user', 'domanda'),
    riga('m1', 'u1', 'user', 'testo della skill', { isMeta: true }),
    riga('a1', 'm1', 'assistant', [{ type: 'thinking', thinking: 'segreto' }, { type: 'tool_use', id: 't1', name: 'Bash', input: { command: 'ls' } }]),
    riga('a2', 'a1', 'assistant', [{ type: 'tool_use', id: 't2', name: 'Read', input: {} }]),
    riga('r1', 'a1', 'user', [{ type: 'tool_result', tool_use_id: 't1', content: 'primo' }]),
    riga('a3', 'a1', 'assistant', [{ type: 'tool_use', id: 't3', name: 'Grep', input: {} }], { id: 'a2' }),
    riga('r3', 'a3', 'user', [{ type: 'tool_result', tool_use_id: 't3', content: 'terzo' }]),
    riga('r2', 'a2', 'user', [{ type: 'tool_result', tool_use_id: 't2', content: [{ type: 'text', text: 'secondo' }] }]),
  ))
  for (const s of ['domanda', 'TOOL Bash', 'TOOL Grep', 'primo', 'secondo', 'terzo']) assert.ok(t.includes(s), s)
  for (const s of ['segreto', 'testo della skill']) assert.ok(!t.includes(s), s)
})

test('scarta una risposta alternativa con lo stesso genitore', () => {
  const t = conversazione(jsonl(
    riga('u1', null, 'user', 'inizio'),
    riga('a1', 'u1', 'assistant', [{ type: 'text', text: 'scartata' }]),
    riga('a2', 'u1', 'assistant', [{ type: 'text', text: 'buona' }]),
  ))
  assert.ok(t.includes('buona') && !t.includes('scartata'))
})

test('scarta il ramo annullato con un rewind', () => {
  const t = conversazione(jsonl(
    riga('u1', null, 'user', 'inizio'),
    riga('u2', 'u1', 'user', 'annullato'),
    riga('a2', 'u2', 'assistant', [{ type: 'text', text: 'risposta annullata' }]),
    riga('u3', 'u1', 'user', 'rifatto'),
  ))
  assert.ok(t.includes('inizio') && t.includes('rifatto'))
  assert.ok(!t.includes('annullat'))
})

test('dopo una compattazione tiene solo il riassunto e il seguito', () => {
  const t = conversazione(jsonl(
    riga('u1', null, 'user', 'vecchio'),
    JSON.stringify({ uuid: 'c1', parentUuid: null, type: 'system', subtype: 'compact_boundary' }),
    riga('s1', 'c1', 'user', 'sintesi', { isCompactSummary: true }),
    riga('u2', 's1', 'user', 'nuovo'),
  ))
  assert.ok(!t.includes('vecchio'))
  assert.match(t, /RIASSUNTO[^]*sintesi[^]*nuovo/)
})

test('include i messaggi in coda e i report dei subagent', () => {
  const coda = (uuid, parentUuid, kind, prompt) => JSON.stringify({ uuid, parentUuid, type: 'attachment', attachment: { type: 'queued_command', origin: { kind }, prompt } })
  const t = conversazione(jsonl(riga('u1', null, 'user', 'x'), coda('q1', 'u1', 'peer', 'report'), coda('q2', 'q1', 'human', 'aggiunta')))
  assert.match(t, /NOTIFICA\nreport/)
  assert.match(t, /UTENTE\naggiunta/)
})

test('taglia solo se serve, dal più vecchio, e salva i messaggi dell\'utente', () => {
  const righe = [riga('u0', null, 'user', 'vincolo ' + 'v'.repeat(2000))]
  for (let i = 1; i <= 50; i++) righe.push(riga(`u${i}`, `u${i - 1}`, 'user', [{ type: 'tool_result', content: `<${i}>` + 'x'.repeat(9000) + `</${i}>` }]))
  assert.ok(!conversazione(jsonl(...righe), 500_000).includes('omessi'))
  const t = conversazione(jsonl(...righe), 50_000)
  assert.ok(t.length <= 50_000)
  assert.ok(t.includes('v'.repeat(2000)))
  assert.ok(t.includes('<50>' + 'x'.repeat(9000) + '</50>') && !t.includes('<1>' + 'x'.repeat(9000)))
  assert.ok(conversazione(jsonl(...righe), 5_000).length <= 5_000)
  const unico = conversazione(jsonl(riga('u0', null, 'user', 'y'.repeat(50_000))), 50_000)
  assert.ok(unico.length <= 50_000 && unico.length > 49_000)
})

test('segnala i blocchi sconosciuti', () => {
  const t = conversazione(jsonl(riga('u1', null, 'user', 'x'), riga('a1', 'u1', 'assistant', [{ type: 'novita' }])))
  assert.ok(t.includes('[blocco novita non incluso]'))
})

test('tollera solo l\'ultima riga incompleta e si ferma se il formato cambia', () => {
  assert.ok(conversazione(jsonl(riga('u1', null, 'user', 'ok'), '{"uuid":')).includes('ok'))
  assert.throws(() => conversazione(jsonl('{"uuid":', riga('u1', null, 'user', 'ok'))))
  assert.throws(() => conversazione('{"uuid":"a","tipo":"nuovo"}'), /formato cambiato/)
  assert.throws(() => conversazione(riga('u2', 'sparito', 'user', 'x')), /catena/)
})
