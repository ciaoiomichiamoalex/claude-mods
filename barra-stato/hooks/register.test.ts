import { expect, test } from 'claude-code/testing'

import type { Stato } from '../types'
import { attivitaFinite, cacheRimasta, durata, RISERVA, STACCO } from './register'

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
const stato: Stato = {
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

// la riga intera fa 62 caratteri piena, 60 con usg, 52 unita, 44 corta; la riserva resta al modo dei permessi
test('con meno colonne la riga si compatta forma dopo forma, poi si taglia con …', async ($, on) => {
  let corrente = stato
  // l'atom dello stato ha lo shape "job-da": il valore salvato porta il suo tag
  on('state.get', (_, e) => ({ value: { value: e.key === 'stato' ? { shape: 'job-da', value: corrente } : 0, version: 1 } }))
  on('clock.now', () => ({ value: adesso }))

  const testo = async (spazio: number) => {
    const ui = await $.ui.mount(riga(spazio + RISERVA))
    const tutti = await ui.findAll({ type: 'Text' })
    await ui.unmount()
    return tutti.map(t => t.children.filter(c => typeof c === 'string').join('')).join('')
  }

  expect(await testo(62)).toBe('Opus 5.5 | xhigh | ctx 19% (53m) | 5h 5% | 7d 47% | job 2 (1d)')
  expect(await testo(61)).toBe('Opus 5.5 | xhigh | ctx 19% (53m) | usg 5% - 47% | job 2 (1d)')
  expect(await testo(59)).toBe('Opus 5.5 | xhigh | 19% (53m) - 5% - 47% | job 2 (1d)')
  expect(await testo(51)).toBe('Opus | xhigh | 19% (53m) 5% 47% | job 2 (1d)')
  expect(await testo(30)).toBe('Opus | xhigh | 19% (53m) 5% 4…')

  // senza job la forma corta li nasconde, e ci sta in 31 colonne
  corrente = { ...stato, job: 0, jobDa: null }
  expect(await testo(31)).toBe('Opus | xhigh | 19% (53m) 5% 47%')
})

// la riga piena fa 62 caratteri, data e ora 18, l'ora da sola 5
test("nell'angolo destro data e ora, poi solo l'ora, poi niente", async ($, on) => {
  const istante = new Date(2026, 11, 7, 9, 4).getTime()
  const valore = { ...stato, cacheDa: istante - 7 * minuto, jobDa: istante - (37 * 60 + 11) * minuto }
  on('state.get', (_, e) => ({ value: { value: e.key === 'stato' ? { shape: 'job-da', value: valore } : 0, version: 1 } }))
  on('clock.now', () => ({ value: istante }))
  // al posto del motore: le etichette come le unisce lui
  on('ui.render', { component: 'SessionMode' }, ($, e) => $.ui.resolve(e).Text({ children: e.props.modes.join(' & ') }))

  const testo = async (spazio: number, modes: string[] = []) => {
    const ui = await $.ui.mount({
      plugin: 'barra-stato',
      component: 'SessionMode',
      surface: 'terminal',
      viewport: { columns: RISERVA + 62 + STACCO + spazio, rows: 40 },
      props: { modes },
    })
    const tutti = await ui.findAll({ type: 'Text' })
    await ui.unmount()
    return tutti.map(t => t.children.filter(c => typeof c === 'string').join('')).join('')
  }

  expect(await testo(18)).toBe('07/12/2026 · 09:04')
  expect(await testo(17)).toBe('09:04')
  expect(await testo(5)).toBe('09:04')
  expect(await testo(4)).toBe('')
  // le etichette del terminale restano, e tolgono spazio all'orologio
  expect(await testo(26, ['focus'])).toBe('focus & 07/12/2026 · 09:04')
  expect(await testo(25, ['focus'])).toBe('focus & 09:04')
  expect(await testo(12, ['focus'])).toBe('focus')
})
