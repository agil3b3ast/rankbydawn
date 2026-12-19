# GameHub — catalogo videogiochi auto-aggiornante

Sito statico con calendario dei giochi in uscita e usciti, aggiornato ogni giorno in automatico da 5 fonti (più Metacritic/OpenCritic tramite queste),
con punteggio incrociato, classifiche e stato crack di ogni gioco.
Costo: **0 €** (GitHub Actions + GitHub Pages, repository pubblico).

```text
 ┌──────────── GitHub Actions (cron giornaliero, gratis) ────────────┐
 │  IGDB ─┐                                                           │
 │  RAWG ─┤                                                           │
 │  Steam ┼─► pipeline/run.js ─► merge ─► public/data/*.json ─► vite build ─► GitHub Pages
 │  GameStatus ─┤        ▲                                            │
 │  Game Pass ──┘        └── data-store/catalog.json.gz  ◄──► branch `data` (1 solo commit)
 └────────────────────────────────────────────────────────────────────┘
```

Nessun server, nessun database a pagamento: il "database" è un JSON compresso salvato sul branch `data`,
il sito legge file JSON statici (`data/index.json` per liste e filtri, `data/games/<id>.json` per il dettaglio).

## Fonti

| Fonte | Accesso | Cosa fornisce | Limiti rispettati |
| --- | --- | --- | --- |
| **IGDB** (spina dorsale) | API ufficiale, gratis (app Twitch) | ~26k giochi: date per piattaforma, generi, studi, cover, artwork, screenshot, trailer YouTube, voti, hype, ID Steam/Microsoft | 4 req/s; tutto il catalogo riscaricato ogni giorno (~60 richieste) |
| **Steam** | API pubbliche dello store | recensioni, prezzi e sconti per *tutti* i giochi ogni giorno (in blocco, 100 per chiamata); descrizione, screenshot, video per ~450 giochi/giorno a priorità | ~1 richiesta / 1,6 s |
| **RAWG** | API con chiave (`RAWG_API_KEY`, `RAWG_API_BASE`) | ~900k giochi: voti e distribuzione voti, Metascore per piattaforma, stati dei giocatori (finito/abbandonato/in corso), tempo di gioco, descrizioni | 600 richieste/giorno, 3 in parallelo; l'archivio "più giocati" viene percorso a rotazione |
| **GameStatus** | feed JSON pubblici + scheda per gioco | stato crack (data, giorni dall'uscita), protezioni (Denuvo, hypervisor, attivazione offline), voto utenti, Metascore, OpenCritic (% consigliato), follower | ~1 req/s, 400 schede/giorno; ogni gioco ricontrollato ogni 7–90 giorni |
| **Metacritic / OpenCritic** | indiretto, via RAWG, Steam e GameStatus | Metascore (anche per piattaforma), % OpenCritic consigliato, link alle pagine | nessuno scraping diretto dei due siti |
| **Xbox Game Pass** | cataloghi pubblici xbox.com | badge Game Pass console/PC/EA Play, "in arrivo", "in uscita" | ~6 + poche richieste/giorno |

Da GameStatus si pubblica **solo lo stato** del crack (sì/no, data, giorni) e il DRM: nomi dei gruppi e link
torrent vengono scartati già in fase di download e non finiscono mai nel database né sul sito.

## Metriche

Ogni gioco ha un blocco `signals` (numeri grezzi di ogni fonte) da cui `pipeline/metrics.js` calcola:

| Metrica | Come |
| --- | --- |
| **GameHub Score** | 50% critica (Metacritic ×3, OpenCritic, critici IGDB pesati per numero di recensioni) + 50% giocatori (Steam, IGDB, RAWG, GameStatus pesati per numero di voti) |
| **Calibrazione** | ogni fonte ha la sua scala (il "% positivo" di Steam è molto più alto dei Metascore): ogni voto viene convertito nel suo percentile dentro la fonte e riportato sulla distribuzione dei Metascore |
| **Confidenza** | `1 − e^(−evidenza/700)`, evidenza = voti + 250 per fonte critica; ×0,85 se manca la critica o il pubblico |
| **Classifica** | punteggio bayesiano `conf × score + (1 − conf) × 68`: pochi voti perfetti non battono un classico; posizione assoluta, per anno e per genere |
| **Popolarità, Hype, Trend** | percentili di recensioni+follower+aggiunte in libreria; hype solo tra i giochi non usciti; trend = crescita negli ultimi 7 giorni (serve una settimana di storico) |
| **Critica vs pubblico** | differenza critica − giocatori (es. giochi "divisivi") |
| **Completamento / abbandono** | % di giocatori RAWG che l'hanno finito o lasciato |
| **Rapporto qualità/prezzo, Affare** | punteggio per prezzo (percentile) e sconto × qualità |

## Stato crack

Per ogni gioco il sito dice esplicitamente:

| Stato | Quando |
| --- | --- |
| 🔓 Craccato | GameStatus riporta una data di crack (con i giorni dall'uscita) |
| 🔒 Non craccato | GameStatus segue il gioco e non c'è crack (con da quanti giorni resiste) |
| 🕊 DRM-free | in vendita su GOG senza DRM: non serve un crack |
| ⏳ Non uscito | data di uscita futura |
| ❔ Sconosciuto | PC, ma GameStatus non lo segue (ancora): la copertura cresce ogni giorno |
| 🎮 n/d | nessuna versione PC |

## Messa online (una volta sola)

1. Crea un repository **pubblico** su GitHub (es. `gamehub`) e fai push di questa cartella sul branch `main`.
2. *Settings → Secrets and variables → Actions → New repository secret*:
   - `IGDB_CLIENT_ID`, `IGDB_CLIENT_SECRET` (obbligatori — da <https://dev.twitch.tv/console>)
   - `RAWG_API_KEY` e `RAWG_API_BASE` (gli stessi valori del file `.env` locale)
3. *Settings → Pages → Build and deployment → Source: **GitHub Actions***.
4. *Actions → Update catalog & deploy → Run workflow*. Il primo giro crea il database e pubblica il sito su
   `https://<utente>.github.io/<repo>/`.

Da quel momento il workflow gira ogni giorno alle 04:23 UTC. Ogni push su `main` ricostruisce il sito
senza riscaricare i dati.

Variabili facoltative (*Settings → Variables*): `STEAM_MAX_APPS` (450), `RAWG_MAX_REQUESTS` (600),
`GAMESTATUS_MAX_LOOKUPS` (400), `TIME_BUDGET_MIN` (40).

## Sviluppo locale

```bash
npm install
cp .env.example .env          # inserisci le chiavi
npm run update                # scarica i dati → data-store/ e public/data/
npm run update -- --igdb-max=2000 --steam-max=30   # giro veloce di prova
npm run update:offline        # rigenera public/data dal database locale, senza rete
npm run dev                   # http://localhost:5173
npm test                      # test della pipeline
npm run deploy:local          # build + server locale identico a GitHub Pages
```

`npm run deploy:local` serve `dist/` su `http://localhost:8080/gamehub/` (gzip, cache come su Pages) e stampa
anche l'indirizzo per aprire il sito dal telefono sulla stessa rete Wi-Fi.

## Struttura

```text
pipeline/
  run.js              orchestratore (CLI)
  merge.js            unione delle fonti in un record per gioco + stato crack
  metrics.js          punteggi, calibrazione, confidenza, classifiche, trend
  sources/*.js        un modulo per fonte
  lib/                http con retry/rate-limit, normalizzazione titoli, archivio
src/                  app React (Vite + Bulma): In evidenza, In uscita, Usciti, Classifiche
scripts/serve.js      deploy locale di prova (zero dipendenze)
.github/workflows/    aggiornamento giornaliero + deploy
```

## Note

- GitHub disattiva i workflow pianificati dopo 60 giorni senza commit: il workflow fa da solo un commit vuoto
  ogni 45 giorni per restare attivo.
- RAWG richiede un link a rawg.io nelle pagine che mostrano i suoi dati; IGDB chiede attribuzione: entrambi sono
  nel footer del sito.
- Repository privato: GitHub Actions resta gratuito (2.000 minuti/mese, un giro giornaliero ne usa al massimo ~40),
  ma GitHub Pages da repo privato è a pagamento. In quel caso si pubblica `dist/` su Cloudflare Pages (gratis)
  sostituendo gli step di deploy con `wrangler pages deploy`.
