# Lancio e guadagni — Rank by Dawn

Sito: <https://agil3b3ast.github.io/rankbydawn/> · repository: `agil3b3ast/rankbydawn` · costo: **0 €**

## 1. Pubblicazione (già fatta da Claude, qui per riferimento)

1. Repository **pubblico** `rankbydawn` (GitHub Pages è gratis solo per i repository pubblici).
2. Segreti in *Settings → Secrets and variables → Actions → Secrets*: `IGDB_CLIENT_ID`, `IGDB_CLIENT_SECRET`,
   `RAWG_API_KEY`, `RAWG_API_BASE`. Non stanno mai nel codice.
3. *Settings → Pages → Source: GitHub Actions*.
4. Branch `data`: il database iniziale (senza i dati Metacritic/OpenCritic), così il primo giro non riparte da zero.
5. Il workflow *Update catalog & deploy* gira ogni giorno alle 04:23 UTC e ripubblica il sito.

Indirizzo più corto, facoltativo e gratis: crea l'organizzazione `rankbydawn` su GitHub
(<https://github.com/account/organizations/new>, piano Free), trasferisci il repository e rinominalo
`rankbydawn.github.io`. Il sito diventa `https://rankbydawn.github.io/`. Va aggiornato `BRAND.url` in
`src/brand.js`, `og:image` in `index.html` e lo User-Agent in `pipeline/lib/http.js`.

## 2. Prima di guadagnare: due email

| A chi | Perché | Cosa scrivere |
| --- | --- | --- |
| IGDB / Twitch (`partner@igdb.com`) | i termini IGDB permettono l'uso commerciale solo con il loro consenso | vedi il testo inglese pronto qui sotto |
| RAWG (`api@rawg.io`) | il piano gratuito vale fino a 20.000 richieste/mese con link a RAWG; l'uso commerciale va confermato | stessa domanda, indicando circa 600 richieste al giorno |

Testo per IGDB (da mandare dalla mail del progetto a `partner@igdb.com`):

> Subject: Commercial use request – Rank by Dawn (IGDB API)
>
> Hello, I run Rank by Dawn (https://agil3b3ast.github.io/rankbydawn/), a free video game catalogue (no paywall, no accounts) that uses the IGDB API with attribution on every page. The site is static, refreshed once a day (about 850 requests per run, well under the rate limit), and sets no cookies. I would like to cover costs with: affiliate links to key-price comparison sites, a donation link, and one clearly labelled direct sponsor slot (no ad networks, no tracking). Is this allowed under the IGDB/Twitch terms, or do we need a separate agreement? Thank you, [nome], Beastware

Per RAWG (`api@rawg.io`) lo stesso testo, sostituendo "IGDB API" con "RAWG API" e "about 850 requests per run" con "about 600 requests per day".

Finché IGDB non risponde di sì, lascia le variabili del punto 3 vuote: il sito resta senza pubblicità né affiliazioni.

## 3. Attivare i guadagni (nessuna modifica al codice)

Tutto si accende da *Settings → Secrets and variables → Actions → **Variables*** (sono valori pubblici, non segreti).
Poi *Actions → Update catalog & deploy → Run workflow* (togli la spunta "fetch" per fare solo il rebuild).

| Ordine | Programma | Variabile | Cosa compare sul sito |
| --- | --- | --- | --- |
| 1 | **Ko-fi** (gratis; ko-fi.com → Sign up, collega PayPal o Stripe. **Importante:** i nuovi account partono in modalità "Standard", che trattiene il 5% anche sulle donazioni: nelle impostazioni del piano scegli "Ko-fi Free" (0% sulle donazioni singole). Restano le commissioni PayPal/Stripe, circa 3% + 0,30 €) | `DONATE_URL` = `https://ko-fi.com/<tuo-nome>` | link "Support Rank by Dawn" nel footer |
| 2 | **Allkeyshop affiliate** (iscrizione su affiliate.allkeyshop.com; accettano blog e siti specializzati, l'approvazione non è garantita. Usa solo il **link** di tracciamento, mai il widget: è uno script di terzi) | `ALLKEYSHOP_TEMPLATE` = il tuo link affiliato con `{q}` al posto del nome del gioco, es. `https://www.allkeyshop.com/blog/products/?search_name={q}&…`. Deve iniziare con `https://www.allkeyshop.com/` e contenere `{q}`, altrimenti il sito lo ignora senza avvisare | il link "Compare key prices" nelle schede dei giochi a pagamento diventa affiliato, con l'etichetta "ADV" |
| 3 | **Instant Gaming** (referral dal tuo account: prima verifica percentuale e modalità di pagamento, credito sul sito o prelievo) | `INSTANT_GAMING_IGR` = solo il codice dopo `igr=` (lettere, numeri, `-`, `_`), non il link intero | un link "Key price · Instant Gaming" con etichetta "ADV" |
| 4 | **Sponsor diretto** (lo vendi tu, via email, a editori indie; prezzo fisso al mese, si incassa con fattura o ricevuta) | `SPONSOR` = `Nome|https://link|immagine|Una riga di testo`. L'immagine è l'header Steam del gioco (`https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/<id>/header.jpg`) oppure un file in `public/sponsor/` | un riquadro "Sponsored" in Home e in fondo alla scheda di ogni gioco; la pagina *Affiliate disclosure* lo indica |

La pagina *Affiliate disclosure* si aggiorna da sola: elenca i programmi e il link donazioni davvero attivi.
**Dopo** il rebuild apri un gioco a pagamento: accanto a "Compare key prices · Allkeyshop" deve comparire "ADV";
nel footer deve comparire "Support Rank by Dawn". Se non compare, il valore è stato rifiutato: ricontrollane il formato.

Regole già rispettate dal codice e da non cambiare:

- **niente** codice affiliato proprio su Steam, GOG, Epic, Fanatical, Green Man Gaming, Gamesplanet, IndieGala:
  i termini di CheapShark lo vietano per i negozi che traccia;
- i link affiliati hanno `rel="sponsored"`, l'etichetta "ADV" e la pagina *Affiliate disclosure*;
- i partner non influenzano punteggi né classifiche;
- nessun cookie, nessuno script di terzi, nessun link a pagamento sui giochi gratuiti.

Aspettative realistiche: con pochi visitatori i guadagni sono vicini a zero (circa 0–2 €/mese a 1.000 visite,
3–25 € a 10.000, 20–100 € a 50.000). Le donazioni sono irregolari.

Rimandati (più complicati o rischiosi per un sito appena nato): banner pubblicitari (AdSense o network gaming:
sensati da ~50.000 visite/mese; richiedono banner cookie, consenso e una nuova privacy policy), Amazon,
programmi diretti dei negozi, sponsorizzazioni etichettate "Sponsored" (da ~100.000 visite/mese).

## 4. Fisco e obblighi (Italia)

- I guadagni (donazioni e commissioni) vanno dichiarati. Con piccole somme occasionali di solito sono "redditi
  diversi" nella dichiarazione dei redditi; se diventano continuativi serve la partita IVA. **Chiedi a un
  commercialista** prima di superare qualche centinaio di euro.
- Nome ed email del gestore (Privacy e Terms; per la privacy serve un contatto privato, e appena il sito guadagna
  è anche un obbligo informativo, art. 7 D.Lgs. 70/2003): variabili `OPERATOR_NAME` (es. `Mario Rossi`) e
  `CONTACT_EMAIL` (meglio un indirizzo dedicato, es. un Gmail creato apposta). Finché sono vuote le pagine indicano
  il profilo GitHub e la pagina issues.

## 5. Rischi aperti

- **Marchio**: il nome è "Rank by Dawn" (prima "The Rank of Us", cambiato anche per allontanarsi da "The Last of Us").
  Prima di investire nel marchio, cerca "Rank by Dawn" su tmdn.org/tmview. Per un nuovo cambio di nome bastano
  `src/brand.js`, `index.html` e il logo.
- **Fonti**: se una fonte cambia i termini, il workflow continua con le altre. Metacritic e OpenCritic restano spenti.

## 6. Ripristino del vecchio stile

Lo stile cyberpunk precedente è salvato nel tag git `style-cyberpunk-v1`, nel branch `backup/cyberpunk-style` e
nell'archivio `../backups/gamehub-cyberpunk-style-2026-12-19.tar.gz`.
