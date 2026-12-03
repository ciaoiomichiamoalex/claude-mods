import type { Register, SessionMeasureInput } from 'claude-code'

// percorso da $HOME e non dal PATH: le sessioni partite prima del 27/11 (il custode) non hanno ~/bin nel PATH
export const ARGV = ['/bin/sh', '-c', 'exec "$HOME/microduck/bin/microduck" misura'] as const

type Finestra = { used_percentage: number; resets_at?: string }
export type Ultime = { five_hour?: Finestra; seven_day?: Finestra }

const scaduta = (f: Finestra | undefined, adesso: number): boolean =>
  f?.resets_at !== undefined && Date.parse(f.resets_at) < adesso

// il JSON della statusline di Claude Code che `microduck misura` sa leggere; null se non c'è niente da passare
export const misure = (sessionId: string, e: SessionMeasureInput, ultime: Ultime, adesso: number): { json: object | null; ultime: Ultime } => {
  // una finestra tenuta da una misura vecchia e già passata dal reset non vale più
  const nuove: Ultime = {
    ...(scaduta(ultime.five_hour, adesso) ? {} : { five_hour: ultime.five_hour }),
    ...(scaduta(ultime.seven_day, adesso) ? {} : { seven_day: ultime.seven_day }),
  }
  for (const f of e.rateLimits) {
    // una finestra che la misura non riporta resta all'ultimo valore, se no limiti.tsv riceve una riga a metà
    if (f.kind === 'five_hour' || f.kind === 'seven_day') {
      nuove[f.kind] = { ...nuove[f.kind], used_percentage: f.percentUsed, ...(f.resetsAt ? { resets_at: f.resetsAt } : {}) }
    }
  }
  if (nuove.five_hour === undefined) delete nuove.five_hour
  if (nuove.seven_day === undefined) delete nuove.seven_day
  const contesto = e.context.percent
  // senza la settimana la riga di limiti.tsv nascerebbe a metà: i limiti partono solo quando la settimana c'è
  const haLimiti = nuove.seven_day !== undefined
  if (contesto === undefined && !haLimiti) return { json: null, ultime: nuove }
  return {
    json: {
      session_id: sessionId,
      ...(contesto !== undefined ? { context_window: { remaining_percentage: 100 - contesto } } : {}),
      ...(haLimiti ? { rate_limits: nuove } : {}),
    },
    ultime: nuove,
  }
}

export const register: Register = on => {
  let ultime: Ultime = {}

  on('session.measure', async ($, e, next) => {
    // prima la catena (la barra di barra-stato), poi lo script: così la barra non aspetta python
    const esito = await next(e)
    try {
      const r = misure(await $.session.id(), e, ultime, await $.clock.now())
      ultime = r.ultime
      if (r.json) await $.process.run(ARGV, { stdin: JSON.stringify(r.json), timeoutMs: 5000 })
    } catch {
      // script assente, lento o in errore: la misura prosegue come se la mod non ci fosse
    }
    return esito
  })
}
