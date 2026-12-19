# GameHub — catalogo videogiochi auto-aggiornante

Sito statico con tutti i giochi PC e console: voti di critica e giocatori da più fonti, cosa è di tendenza adesso,
classifiche di sempre, date di uscita, stato crack, offerte e Game Pass. Si aggiorna da solo ogni giorno.
Costo: **0 €** (GitHub Actions + GitHub Pages, repository pubblico).

```text
 ┌──────────── GitHub Actions (cron giornaliero, gratis) ─────────────────────┐
 │  IGDB + popolarità IGDB ─┐                                                   │
 │  Steam (+ classifica più giocati) ─┤                                         │
 │  RAWG ─────────────────────┤                                                 │
 │  GameStatus ───────────────┼─► pipeline/run.js ─► merge ─► metrics ─► public/data/*.json ─► vite build ─► Pages
 │  Metacritic / OpenCritic ──┤        ▲                                        │
 │  Xbox Game Pass ───────────┘        └── data-store/catalog.json.gz ◄──► branch `data` (1 solo commit)
 └──────────────────────────────────────────────────────────────────────────────┘
   nel browser, al volo: CheapShark (prezzi attuali e minimo storico)
```

Nessun server, nessun database a pagamento: il "database" è un JSON compresso salvato sul branch `data`.
Il sito legge file JSON statici:

- `data/index-top.json`: i ~7.000 giochi più rilevanti, per mostrare subito la pagina;
- `data/index.json`: catalogo completo in formato compatto, scaricato in background;
- `data/games/<id>.json`: scheda completa di ogni gioco.

## Fonti

| Fonte | Accesso | Cosa fornisce | Limiti rispettati |
| --- | --- | --- | --- |
| **IGDB** (spina dorsale) | API ufficiale, gratis (app Twitch) | ~29k giochi: date per piattaforma (early access e uscita completa separate), generi, studi, cover, screenshot, trailer, voti, PEGI/ESRB, DLC, giochi simili, ID Steam/Microsoft | 4 req/s; tutto il catalogo riscaricato ogni giorno (~60 richieste) |
| **IGDB popolarità** | API ufficiale (`popularity_primitives`) | posizioni di oggi: visite, "vuole giocarlo", "sta giocando", picco Steam 24h, più venduti, wishlist, spettatori Twitch | ~64 richieste/giorno |
| **Steam** | API pubbliche dello store | recensioni, prezzi e sconti per *tutti* i giochi ogni giorno (in blocco); classifica "più giocati" con picco giocatori; descrizione, screenshot, video, requisiti, avvisi DRM (Denuvo) per ~450 giochi/giorno | ~1 richiesta / 1,6 s |
| **RAWG** | API con chiave (`RAWG_API_KEY`, `RAWG_API_BASE`) | voti e distribuzione, Metascore per piattaforma, stati dei giocatori (finito/abbandonato), tempo di gioco, tag | 600 richieste/giorno, 6 in parallelo (oltre, RAWG risponde 503); l'archivio viene percorso a rotazione |
| **GameStatus** | feed JSON pubblici + scheda per gioco | stato crack (data, giorni dall'uscita), protezioni (Denuvo, hypervisor, attivazione offline), follower | ~1 req/s, 400 schede/giorno; ogni gioco ricontrollato ogni 7–90 giorni |
| **Metacritic** | pagine pubbliche del gioco | Metascore con numero di recensioni, voto utenti con numero di voti | 1 pagina / 1,5 s, max 400/giorno; usciti di recente ricontrollati ogni 7 giorni, gli altri ogni 60 |
| **OpenCritic** | pagine pubbliche di elenco | Top Critic Average, % critici che lo consigliano, tier, numero recensioni | 1 pagina / 2 s, novità ogni giorno + archivio a rotazione |
| **Xbox Game Pass** | cataloghi pubblici xbox.com | badge Game Pass console/PC/EA Play, "in arrivo", "in uscita" | ~6 + poche richieste/giorno |
| **CheapShark** | API pubblica, chiamata dal browser | offerte attuali nei negozi PC e prezzo minimo storico (USD) | solo quando si apre la scheda di un gioco PC |
| **GamerPower** | API pubblica (CORS), dal browser + copia giornaliera | giochi regalati a tempo (Steam, Epic, GOG, console…) con scadenza e valore; obbligo di citare la fonte (fatto nel footer e nella pagina Free) | 1 richiesta/giorno + 1 per visita alla pagina Free |
| **Epic Games Store** | feed pubblico delle promozioni | giochi gratis di questa settimana e della prossima | 1 richiesta/giorno (niente CORS: solo pipeline) |
| **Allkeyshop** | solo link alla ricerca | confronto prezzi delle chiavi (negozi ufficiali e rivenditori) | nessuna richiesta automatica: il sito non risponde bene ai bot, quindi solo un link per l'utente |

Le pagine Metacritic/OpenCritic vengono lette con uno User-Agent onesto, senza aggirare protezioni; se un sito
risponde 403/429 la fonte si ferma per quel giorno. Da GameStatus si pubblica **solo lo stato** del crack (sì/no,
data, giorni) e il DRM: nomi dei gruppi e link torrent vengono scartati già in fase di download.

## Metriche

Ogni gioco ha un blocco `signals` (numeri grezzi di ogni fonte) da cui `pipeline/metrics.js` calcola valori
**verificabili**: ogni voto resta nella sua scala originale e la scheda mostra il numero di recensioni/voti di ogni fonte.

| Metrica | Come |
| --- | --- |
| **Critica** | media pesata per numero di recensioni: Metacritic, OpenCritic (Top Critic Average), % consigliato OpenCritic (solo se manca il voto), critici IGDB (peso dimezzato). Serve almeno 5 recensioni |
| **Giocatori** | Steam corretto con la formula SteamDB `p − (p − 0,5)·2^(−log10(voti+1))` (pochi voti positivi non bastano), voto utenti Metacritic, IGDB, RAWG, GameStatus, pesati per numero di voti |
| **GameHub Score** | 50% critica + 50% giocatori (o solo quella disponibile) |
| **Confidenza** | `1 − e^(−(voti + recensioni·25)/700)` (recensioni fino a 150: un'esclusiva console con 190 recensioni non viene penalizzata per i pochi voti); ×0,85 se c'è solo la critica o solo il pubblico. Nessun voto prima dell'uscita o con meno di ~30 voti equivalenti |
| **Classifica** | punteggio bayesiano `conf × score + (1 − conf) × 68`; entrano solo giochi conosciuti (≥300 voti o ≥8 recensioni) con confidenza ≥50: posizione assoluta, per anno e per genere |
| **Di tendenza (subito, dal primo giorno)** | "caldo adesso" = posizioni IGDB di oggi (sta giocando, picco Steam, Twitch, più venduti) + classifica Steam più giocati; "trend" = attenzione × novità + scalata in classifica + crescita rispetto al giorno prima (non serve più una settimana di storico) |
| **Più atteso** | wishlist, "vuole giocarlo" e follower, solo tra i giochi non ancora usciti |
| **Critica vs pubblico** | differenza critica − giocatori (giochi "divisivi") |
| **Completamento / abbandono, tempo di gioco** | da RAWG |

## Stato crack

Per ogni gioco PC il sito dice esplicitamente cosa si sa, incrociando GameStatus, Steam, GOG e IGDB:

| Stato | Quando |
| --- | --- |
| 🔓 Craccato | GameStatus riporta una data di crack (con i giorni dall'uscita) |
| 🔒 Non craccato | GameStatus segue il gioco e non c'è crack (con da quanti giorni resiste) |
| 🛡 Denuvo | non seguito da GameStatus, ma Steam dichiara Denuvo: probabilmente non craccato |
| 🔑 Solo DRM Steam | nessuna protezione aggiuntiva dichiarata, uscito da almeno 7 giorni: di solito craccato in fretta |
| 🕊 DRM-free | in vendita su GOG senza DRM: non serve un crack |
| 🌐 Online / F2P | free-to-play o solo online: il crack non ha senso |
| ⏳ Non uscito | data di uscita PC futura |
| ❔ Sconosciuto | PC, ma nessuna fonte dà indizi |
| 🎮 n/d | nessuna versione PC |

Gli stati 🛡 e 🔑 sono *dedotti* e la scheda lo dice chiaramente.

## Ricerca e liste

- Ricerca tollerante: abbreviazioni (`gta 6`, `bg3`, `tlou`, `cs2`), numeri romani, accenti, errori di battitura.
- "Le mie piattaforme" (PC, PlayStation, Xbox, Switch, Mobile, Game Pass) salvate nel browser e applicate a tutte le pagine.
- "Solo giochi conosciuti" attivo di default in In uscita/Usciti; giochi solo per adulti (tema IGDB "Erotic", ESRB AO, tag espliciti) nascosti di default.
- Piattaforme da IGDB quando c'è (RAWG non distingue Switch da Switch 2); DLC ed espansioni elencati da RAWG come giochi vengono scartati.

## Giochi gratis (#/free)

- **Gratis da tenere, a tempo**: elenco live di GamerPower (copia del giorno se non risponde) + "prossimi su Epic". Collegati ai giochi del catalogo per titolo, così si vede subito il voto; ordinati per interesse (voto + popolarità), poi per valore.
- **Free-to-play migliori adesso**: `0,3·caldo + 0,35·diffusione + 0,35·voto + bonus classifica Steam`. La diffusione è il numero di voti in scala logaritmica; per i giochi non venduti su Steam (Fortnite, LoL…) si usa il percentile di popolarità cross-piattaforma, perché i voti Steam non li vedono. Free-to-play = Steam `is_free`, oppure tag RAWG, oppure una breve lista curata (`KNOWN_F2P` in `pipeline/merge.js`) di grandi F2P non su Steam.
- **Diventati gratis di recente**: il passaggio da prezzo a F2P viene rilevato confrontando ogni giorno il prezzo Steam con quello del giorno prima (Steam non espone uno storico): la lista si riempie da sola nel tempo. Nel frattempo mostra anche le nuove uscite F2P con un pubblico reale (≥1000 voti, o molto seguite).
- **Filtro prezzo** nelle liste (Altri filtri): Gratis, < $5, $5–15, $15–30, $30–60, $60+, e ordinamento "Prezzo (dal più basso)". Prezzi Steam USA in USD; i giochi senza prezzo Steam sono esclusi quando si sceglie una fascia (tranne i F2P).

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
`GAMESTATUS_MAX_LOOKUPS` (400), `METACRITIC_MAX` (400), `OPENCRITIC_PAGES` (60), `RAWG_CONCURRENCY` (6), `TIME_BUDGET_MIN` (40).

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
  metrics.js          punteggi, confidenza, classifiche, caldo/trend/attesa
  sources/*.js        un modulo per fonte
  lib/                http con retry/rate-limit, normalizzazione titoli, archivio
src/                  app React (Vite + Bulma): Home, In uscita, Usciti, Classifiche, Ricerca, scheda gioco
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
