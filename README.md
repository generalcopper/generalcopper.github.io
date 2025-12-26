# General Copper Hub (GitHub Pages)

Struttura consigliata:

- `index.html` → Home / Hub General Copper
- `hub_linea_polveri.html` → Hub Linea Polveri (pagina completa)
- `hub_linea_liquidi.html`, `hub_linea_granulari.html`, `hub_gestione_magazzino.html`, `hub_buste_paga.html` → placeholder (reindirizzamenti futuri)

Asset condivisi:
- `assets/css/theme.css` → tema Apple (unico)
- `assets/js/core/` → logiche comuni (helpers, auth, firebase)
- `assets/js/features/` → logiche per singolo hub (home + linea polveri)

Note:
- Carica tutto così com'è nella root della repository GitHub Pages.
- In futuro, quando aggiungi un nuovo hub, ti basta:
  1) aggiungere un nuovo `hub_xxx.html`
  2) mettere la sua logica in `assets/js/features/xxx.js`
  3) aggiornare solo il bottone in `index.html` (se cambia URL)
