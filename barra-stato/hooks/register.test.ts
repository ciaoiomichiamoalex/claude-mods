import { expect, test } from 'claude-code/testing'

import { attivitaFinite, cacheRimasta, durata, RISERVA } from './register'

const notifica = (id: string, stato: string) =>
  `<task-notification>\n<task-id>${id}</task-id>\n<tool-use-id>toolu_01</tool-use-id>\n<output-file>C:\\tmp\\${id}.output</output-file>\n<status>${stato}</status>\n<summary>Background command "sleep 30" ${stato}</summary>\n</task-notification>`

test('le notifiche di fine liberano le shell, quelle ancora in corso no', () => {
  expect(attivitaFinite(notifica('b1', 'completed'))).toEqual(['b1'])
  expect(attivitaFinite(`${notifica('b2', 'killed')}\n${notifica('b3', 'running')}\n${notifica('b4', 'failed')}`)).toEqual(['b2', 'b4'])
  expect(attivitaFinite('ricordami di guardare <status>completed</status>')).toEqual([])
})

test("un evento di monitor senza <status> non prende l'esito della notifica dopo", () => {
  const evento = '<task-notification>\n<task-id>m1</task-id>\n<event>riga</event>\n</task-notification>'
  expect(attivitaFinite(`${evento}\n${notifica('b5', 'completed')}`)).toEqual(['b5'])
})

test('i minuti di cache rimasti, per eccesso, poi niente a cache scaduta', () => {
  const minuto = 60_000
  expect(cacheRimasta(null, 0)).toBe(null)
  expect(cacheRimasta(0, 11 * minuto)).toBe('49m')
  expect(cacheRimasta(0, 59 * minuto + 1)).toBe('1m')
  expect(cacheRimasta(0, 60 * minuto)).toBe(null)
})

test('da quanto i job sono al lavoro, per difetto: minuti, poi solo ore, poi solo giorni', () => {
  const minuto = 60_000
  const ora = 60 * minuto
  expect(durata(0, 59_999)).toBe('0m')
  expect(durata(0, 27 * minuto + 30_000)).toBe('27m')
  expect(durata(0, 65 * minuto)).toBe('1h')
  expect(durata(0, 23 * ora + 59 * minuto)).toBe('23h')
  expect(durata(0, 37 * ora + 11 * minuto)).toBe('1d')
  expect(durata(0, 49 * ora)).toBe('2d')
})

const minuto = 60_000
const adesso = 100 * 24 * 60 * minuto
const stato = {
  modello: 'Opus 5.5',
  effort: 'xhigh',
  ultracode: false,
  contesto: 19,
  cacheDa: adesso - 7 * minuto,
  cinqueOre: 5,
  settimana: 47,
  job: 2,
  jobDa: adesso - (37 * 60 + 11) * minuto,
}
const riga = (colonne: number) =>
  ({
    plugin: 'barra-stato',
    component: 'PromptHint',
    surface: 'terminal',
    viewport: { columns: colonne, rows: 40 },
    props: { isDraft: false, isWorking: false, hint: '' },
  }) as const

// "Opus 5.5 | xhigh | " e " | job 2 (1d)" fanno 32 caratteri; l'uso ne fa 30 pieno, 28 con usg, 20 unito
test('con meno colonne la riga unisce i limiti in usg, poi contesto e limiti senza etichette', async ($, on) => {
  // l'atom dello stato ha lo shape "job-da": il valore salvato porta il suo tag
  on('state.get', (_, e) => ({ value: { value: e.key === 'stato' ? { shape: 'job-da', value: stato } : 0, version: 1 } }))
  on('clock.now', () => ({ value: adesso }))

  const testo = async (colonne: number) => {
    const ui = await $.ui.mount(riga(colonne))
    const tutti = await ui.findAll({ type: 'Text' })
    await ui.unmount()
    return tutti.map(t => t.children.filter(c => typeof c === 'string').join('')).join('')
  }

  expect(await testo(32 + 30 + RISERVA)).toBe('Opus 5.5 | xhigh | ctx 19% (53m) | 5h 5% | 7d 47% | job 2 (1d)')
  expect(await testo(32 + 30 + RISERVA - 1)).toBe('Opus 5.5 | xhigh | ctx 19% (53m) | usg 5% - 47% | job 2 (1d)')
  expect(await testo(32 + 28 + RISERVA - 1)).toBe('Opus 5.5 | xhigh | 19% (53m) - 5% - 47% | job 2 (1d)')
  expect(await testo(40)).toBe('Opus 5.5 | xhigh | 19% (53m) - 5% - 47% | job 2 (1d)')
})
