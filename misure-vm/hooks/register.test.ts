import { expect, test } from 'claude-code/testing'

import { ARGV, misure } from './register'

const RESET_5H = '2026-11-28T15:00:00Z'
const RESET_7G = '2026-11-29T00:00:00Z'
const ORA = Date.parse('2026-11-28T14:00:00Z')
const PIENA = {
  context: { window: 200_000, percent: 30 },
  rateLimits: [
    { kind: 'five_hour', percentUsed: 12.5, resetsAt: RESET_5H },
    { kind: 'seven_day', percentUsed: 40, resetsAt: RESET_7G },
  ],
  changed: ['context', 'rateLimits'],
} as const
const ATTESO = {
  session_id: 's1',
  context_window: { remaining_percentage: 70 },
  rate_limits: {
    five_hour: { used_percentage: 12.5, resets_at: RESET_5H },
    seven_day: { used_percentage: 40, resets_at: RESET_7G },
  },
}

test('contesto e due finestre diventano il JSON della statusline', () => {
  expect(misure('s1', PIENA, {}, ORA).json).toEqual(ATTESO)
})

test("una misura con una sola finestra tiene l'altra all'ultimo valore", () => {
  const prima = misure('s1', PIENA, {}, ORA)
  const seconda = misure('s1', {
    context: { window: 200_000, percent: 31 },
    rateLimits: [{ kind: 'five_hour', percentUsed: 13, resetsAt: RESET_5H }],
    changed: ['rateLimits'],
  }, prima.ultime, ORA)
  expect(seconda.json).toEqual({
    session_id: 's1',
    context_window: { remaining_percentage: 69 },
    rate_limits: {
      five_hour: { used_percentage: 13, resets_at: RESET_5H },
      seven_day: { used_percentage: 40, resets_at: RESET_7G },
    },
  })
})

test('senza contesto né limiti non c\'è niente da passare', () => {
  expect(misure('s1', { context: { window: 200_000 }, rateLimits: [], changed: ['cost'] }, {}, ORA).json).toBe(null)
})

test('il hook passa il JSON allo script e la misura prosegue', async ($, on) => {
  const lanci: { argv: readonly string[]; init?: { stdin?: string; timeoutMs?: number } }[] = []
  on('session.id', () => ({ value: 's1' }))
  on('clock.now', () => ({ value: ORA }))
  on('process.run', (_, e) => {
    lanci.push(e)
    return { value: { exitCode: 0, stdout: 'riga', stderr: '' } }
  })
  on('session.measure', (_, e) => ({ changed: e.changed }))

  const esito = await $.session.measure(PIENA)

  expect(esito).toEqual({ changed: ['context', 'rateLimits'] })
  expect(lanci.length).toBe(1)
  expect(lanci[0]?.argv).toEqual(ARGV)
  expect(ARGV).toEqual(['/bin/sh', '-c', 'exec "$HOME/microduck/bin/microduck" misura'])
  expect(lanci[0]?.init?.timeoutMs).toBe(5000)
  expect(JSON.parse(lanci[0]?.init?.stdin ?? '')).toEqual(ATTESO)
})

test('se lo script fallisce la misura prosegue lo stesso', async ($, on) => {
  on('session.id', () => ({ value: 's1' }))
  on('clock.now', () => ({ value: ORA }))
  on('process.run', () => {
    throw new Error('ENOENT')
  })
  on('session.measure', (_, e) => ({ changed: e.changed }))

  expect(await $.session.measure(PIENA)).toEqual({ changed: ['context', 'rateLimits'] })
})

test('una misura vuota non lancia lo script', async ($, on) => {
  let lanci = 0
  on('session.id', () => ({ value: 's1' }))
  on('clock.now', () => ({ value: ORA }))
  on('process.run', () => {
    lanci++
    return { value: { exitCode: 0, stdout: '', stderr: '' } }
  })
  on('session.measure', (_, e) => ({ changed: e.changed }))

  await $.session.measure({ context: { window: 200_000 }, rateLimits: [], changed: ['cost'] })

  expect(lanci).toBe(0)
})

test('a freddo, con la sola finestra delle 5 ore, i limiti non partono', () => {
  const r = misure('s1', {
    context: { window: 200_000, percent: 30 },
    rateLimits: [{ kind: 'five_hour', percentUsed: 12.5, resetsAt: RESET_5H }],
    changed: ['context', 'rateLimits'],
  }, {}, ORA)
  expect(r.json).toEqual({ session_id: 's1', context_window: { remaining_percentage: 70 } })
  expect(r.ultime.five_hour).toEqual({ used_percentage: 12.5, resets_at: RESET_5H })
})

test('una finestra tenuta da prima e ormai scaduta si butta via', () => {
  const r = misure('s1', {
    context: { window: 200_000, percent: 30 },
    rateLimits: [{ kind: 'five_hour', percentUsed: 1, resetsAt: '2026-11-30T05:00:00Z' }],
    changed: ['rateLimits'],
  }, { seven_day: { used_percentage: 99, resets_at: RESET_7G } }, Date.parse('2026-11-29T00:00:01Z'))
  expect(r.ultime.seven_day).toBe(undefined)
  expect(r.json).toEqual({ session_id: 's1', context_window: { remaining_percentage: 70 } })
})

test('una lettura senza resetsAt tiene la data di reset che si conosceva', () => {
  const r = misure('s1', {
    context: { window: 200_000 },
    rateLimits: [{ kind: 'seven_day', percentUsed: 41 }],
    changed: ['rateLimits'],
  }, { seven_day: { used_percentage: 40, resets_at: RESET_7G } }, ORA)
  expect(r.ultime.seven_day).toEqual({ used_percentage: 41, resets_at: RESET_7G })
})

test('lo script parte dopo la catena, così la barra non lo aspetta', async ($, on) => {
  const ordine: string[] = []
  on('session.id', () => ({ value: 's1' }))
  on('clock.now', () => ({ value: ORA }))
  on('process.run', () => {
    ordine.push('script')
    return { value: { exitCode: 0, stdout: '', stderr: '' } }
  })
  on('session.measure', (_, e) => {
    ordine.push('catena')
    return { changed: e.changed }
  })

  await $.session.measure(PIENA)

  expect(ordine).toEqual(['catena', 'script'])
})
