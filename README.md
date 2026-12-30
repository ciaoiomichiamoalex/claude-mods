# claude-mods

Mod e skill personali per Claude Code, raccolte nel marketplace `mods-locali`.

- **barra-stato**: riga sotto l'input con modello, effort, contesto e minuti di cache rimasti (`ctx 14% (49m)`), limiti 5 ore e 7 giorni, e i job al lavoro (agenti, shell e monitor) con da quanto tempo sono attivi (`job 3 (27m)`). Se avanza spazio, nell'angolo destro ci sono data e ora (`27/12/2026 · 20:04`), o solo l'ora. Se il terminale si stringe unisce i limiti (`usg 5% - 48%`), poi contesto e limiti senza etichette (`13% (60m) - 5% - 48%`), poi la forma corta (`Opus | xhigh | 13% (60m) 5% 48%`, senza job quando sono 0); se non basta resta comunque su una riga, tagliata con `…`.
- **clean-view**: vista calma che nasconde le righe dei tool e mostra sopra il prompt una checklist del piano; senza cornice, per lasciare più spazio agli step; con poco spazio (per esempio con molti agenti al lavoro) mostra solo titolo, avanzamento e step attivo.
- **git**: `/commit` (anche `/git:commit`) raggruppa i file modificati per lavoro e fa un commit per gruppo in stile Conventional Commits (commitizen), seguendo la configurazione commitizen o commitlint, il `git log` e il `CLAUDE.md` del progetto. Mostra un'anteprima e aspetta l'ok, fa il push se c'è un remoto e ricapitola i commit in tabella. Argomenti liberi: `su <branch>`, `senza push`, `subito` (niente anteprima), `con lo stage` o `senza lo stage`, percorsi. Non usa mai `--force` né `--no-verify`; se il push è rifiutato e il working tree è pulito fa `git pull --rebase` e riprova.
- **codex-advisor**: `/codex-advisor [domanda]` chiede a Codex un secondo parere sulla conversazione in corso. Gli passa messaggi, tool e report dei subagent (non il thinking) e lo fa lavorare in sola lettura; poi Claude verifica le obiezioni e dice dove è d'accordo e dove no. Parte a mano o da solo: Claude lo lancia prima di piani e scelte non banali, su bug che resistono e prima di chiudere lavori rischiosi, al massimo due volte per lavoro. Per averlo solo a mano aggiungi `disable-model-invocation: true` in `SKILL.md`. Di base usa il modello più alto dell'account e l'effort della sessione; per una volta sola si cambiano nel comando (`con sol 6.2 effort high`), per sempre con `CODEX_ADVISOR_MODEL` e `CODEX_ADVISOR_EFFORT` nel blocco `env` di `~/.claude/settings.json`. Il modello più alto è il primo del catalogo che Codex tiene in `~/.codex/models_cache.json`. Servono Node 22 o successivo, Bash e Codex CLI con il login fatto (su Windows installato con winget, non con npm). Test: `node --test` nella cartella della skill.

## Solo per la VM della postazione

Questa mod non è per un computer qualsiasi: serve solo sulla VM di Microduck, che fornisce il comando a cui passa i dati (`~/microduck/bin/microduck misura`). Altrove non fa niente, quindi non va installata.

- **misure-vm**: a ogni misura della sessione passa a `~/microduck/bin/microduck misura` il contesto usato e i limiti del conto (5 ore e 7 giorni). Il comando li scrive per `microduck contesto` e per `microduck consumi`, che così funzionano anche senza la statusline di Claude Code (al suo posto c'è barra-stato). Se una misura non riporta una finestra tiene l'ultimo valore, e lo scarta dopo il reset; se lo script manca o fallisce, la mod non fa niente.

Sulla VM: `claude plugin install misure-vm@mods-locali`, e dopo un push `claude plugin update misure-vm@mods-locali`.

## Installazione

Le istruzioni qui sotto valgono per le mod di uso generale (barra-stato, clean-view, git, codex-advisor).

Al prompt di una sessione di Claude Code nel terminale:

```
/plugin install barra-stato --marketplace ciaoiomichiamoalex/claude-mods
/plugin install clean-view --marketplace ciaoiomichiamoalex/claude-mods
/plugin install git --marketplace ciaoiomichiamoalex/claude-mods
/plugin install codex-advisor --marketplace ciaoiomichiamoalex/claude-mods
```

Alla prima riga rispondi `y` per aggiungere il marketplace, poi scegli lo scope.

Da una shell:

```
claude plugin install barra-stato --marketplace ciaoiomichiamoalex/claude-mods
claude plugin install clean-view --marketplace ciaoiomichiamoalex/claude-mods
claude plugin install git --marketplace ciaoiomichiamoalex/claude-mods
claude plugin install codex-advisor --marketplace ciaoiomichiamoalex/claude-mods
```

Riavvia Claude Code dopo l'installazione.

## Aggiornamenti

Dopo un push su questo repository, sul computer che le usa:

```
claude plugin marketplace update mods-locali
claude plugin update barra-stato@mods-locali
claude plugin update clean-view@mods-locali
claude plugin update git@mods-locali
claude plugin update codex-advisor@mods-locali
```

A ogni modifica alza la `version` nel `plugin.json` della mod, così l'aggiornamento la riconosce come nuova.
