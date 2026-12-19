# GameHub — catalogo videogiochi auto-aggiornante

Sito statico con calendario dei giochi in uscita e usciti, aggiornato ogni giorno in automatico da 5 fonti.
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
| **RAWG** (opzionale) | API ufficiale con chiave personale gratuita | voti community, metacritic, tag, store, descrizioni; giochi che IGDB non ha | max 150 richieste/giorno (piano free: 20k/mese) |
| **GameStatus** | feed JSON pubblici | calendario uscite PC, flag AAA, DRM (Denuvo) | 2 richieste/giorno |
| **Xbox Game Pass** | cataloghi pubblici xbox.com | badge Game Pass console/PC/EA Play, "in arrivo", "in uscita" | ~6 + poche richieste/giorno |

Da GameStatus vengono tenuti solo campi del calendario: stato dei crack, gruppi e link torrent sono scartati.

## Messa online (una volta sola)

1. Crea un repository **pubblico** su GitHub (es. `gamehub`) e fai push di questa cartella sul branch `main`.
2. *Settings → Secrets and variables → Actions → New repository secret*:
   - `IGDB_CLIENT_ID`, `IGDB_CLIENT_SECRET` (obbligatori — da <https://dev.twitch.tv/console>)
   - `RAWG_API_KEY` (facoltativo — chiave personale gratuita da <https://rawg.io/apidocs>)
3. *Settings → Pages → Build and deployment → Source: **GitHub Actions***.
4. *Actions → Update catalog & deploy → Run workflow*. Il primo giro crea il database e pubblica il sito su
   `https://<utente>.github.io/<repo>/`.

Da quel momento il workflow gira ogni giorno alle 04:23 UTC. Ogni push su `main` ricostruisce il sito
senza riscaricare i dati.

Variabili facoltative (*Settings → Variables*): `STEAM_MAX_APPS` (default 450), `RAWG_MAX_REQUESTS` (default 150).

## Sviluppo locale

```bash
npm install
cp .env.example .env          # inserisci le chiavi
npm run update                # scarica i dati → data-store/ e public/data/
npm run update -- --igdb-max=2000 --steam-max=30   # giro veloce di prova
npm run update:offline        # rigenera public/data dal database locale, senza rete
npm run dev                   # http://localhost:5173
npm test                      # test della pipeline
```

## Struttura

```text
pipeline/
  run.js              orchestratore (CLI)
  merge.js            unione delle fonti in un record per gioco
  sources/*.js        un modulo per fonte
  lib/                http con retry/rate-limit, normalizzazione titoli, archivio
src/                  app React (Vite + Bulma)
.github/workflows/    aggiornamento giornaliero + deploy
```

## Note

- GitHub disattiva i workflow pianificati dopo 60 giorni senza commit: il workflow fa da solo un commit vuoto
  ogni 45 giorni per restare attivo.
- RAWG richiede un link a rawg.io nelle pagine che mostrano i suoi dati; IGDB chiede attribuzione: entrambi sono
  nel footer del sito.
- Repository privato: GitHub Actions resta gratuito (2.000 minuti/mese, un giro giornaliero ne usa ~15),
  ma GitHub Pages da repo privato è a pagamento. In quel caso si pubblica `dist/` su Cloudflare Pages (gratis)
  sostituendo gli step di deploy con `wrangler pages deploy`.
