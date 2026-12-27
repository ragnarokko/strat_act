# Strat Act

Sito per telefono: scegli la tua armata di Warhammer 40.000 (11ª edizione) e quella avversaria, e vedi gli stratagemmi usabili nella fase in corso.

1. **Armata**: fazione (e capitolo per gli Space Marines) e distaccamenti, fino a 3 DP.
2. **Bonus**: regole d'armata e regole dei distaccamenti scelti.
3. **Stratagemmi**: turno (mio / avversario) e fase (Command, Move, Shoot, Charge, Fight). Mostra gli stratagemmi dei distaccamenti e quelli Core usabili in quel momento, più i bonus da ricordare.

In cima a ogni tab due tasti scelgono quale esercito vedere, il mio o quello avversario. «Turno mio» è sempre il mio turno reale: guardando l'avversario, il sito mostra ciò che lui può usare in quel turno.

Le scelte restano salvate nel browser. Nessuna installazione né build: sono file statici.

## Avvio

    python -m http.server 8080

Sul PC: http://localhost:8080. Dal telefono, sulla stessa rete Wi-Fi: `http://<IP del PC>:8080`.
Pubblicato in https (es. GitHub Pages) funziona anche senza rete dopo la prima apertura.

## Aggiornare i dati

    node tools/aggiorna-dati.mjs

Scarica l'export di Wahapedia e riscrive `dati.js`. Con `--cache` riusa l'ultimo download, con `--dettagli` elenca gli stratagemmi in cui fase e turno sono presi dal testo WHEN perché diversi dalle colonne di Wahapedia.

I capitoli dei distaccamenti Space Marines sono scritti a mano in `tools/capitoli.mjs`: vanno aggiunti lì se ne escono di nuovi.
