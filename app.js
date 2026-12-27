// Strat Act: scelta armata → bonus → stratagemmi usabili nella fase e nel turno scelti.
// I dati (window.DATI) arrivano da dati.js, generato da tools/aggiorna-dati.mjs.
(() => {
  const LIMITE_DP = 3;
  const CHIAVE = 'strat_act';
  const FASI = [
    { id: 'command', nome: 'Command' },
    { id: 'movement', nome: 'Move' },
    { id: 'shooting', nome: 'Shoot' },
    { id: 'charge', nome: 'Charge' },
    { id: 'fight', nome: 'Fight' },
  ];
  const TURNI = [
    { id: 'mio', nome: 'Turno mio' },
    { id: 'avv', nome: 'Turno avversario' },
  ];
  const LATI = [
    { id: 'io', nome: 'Io' },
    { id: 'avv', nome: 'Avversario' },
  ];
  const pagina = document.getElementById('pagina');
  const DATI = window.DATI;
  if (!DATI) {
    pagina.innerHTML = '<p class="vuoto">Dati non trovati: manca il file dati.js. Generalo con «node tools/aggiorna-dati.mjs».</p>';
    return;
  }

  // ---------------------------------------------------------------- stato

  // `lato` è l'esercito che si sta guardando; `turno` è sempre riferito a me, chiunque si guardi.
  const vuoto = () => ({ fazione: '', capitolo: '', distaccamenti: [] });
  const stato = { tab: 'armata', lato: 'io', fase: 'command', turno: 'mio', eserciti: { io: vuoto(), avv: vuoto() } };
  const copia = (da, a) => {
    for (const k of Object.keys(a)) if (k !== 'eserciti' && typeof da?.[k] === typeof a[k]) a[k] = da[k];
  };
  try {
    const salvato = JSON.parse(localStorage.getItem(CHIAVE)) ?? {};
    copia(salvato, stato);
    // Prima c'era un solo esercito, salvato direttamente nello stato: diventa il mio.
    copia(salvato.eserciti?.io ?? salvato, stato.eserciti.io);
    copia(salvato.eserciti?.avv, stato.eserciti.avv);
  } catch { /* niente di salvato o memoria non disponibile */ }

  const esercito = () => stato.eserciti[stato.lato];
  const fazione = (e = esercito()) => DATI.fazioni.find((f) => f.id === e.fazione);
  const scelti = (e = esercito()) => fazione(e)?.distaccamenti.filter((d) => e.distaccamenti.includes(d.id)) ?? [];
  const dpUsati = (e = esercito()) => scelti(e).reduce((n, d) => n + d.dp, 0);

  // Uno stato salvato può non valere più dopo un aggiornamento dei dati.
  for (const e of Object.values(stato.eserciti)) {
    if (!Array.isArray(e.distaccamenti)) e.distaccamenti = [];
    if (!fazione(e)) Object.assign(e, vuoto());
    e.distaccamenti = scelti(e).map((d) => d.id);
    if (dpUsati(e) > LIMITE_DP) e.distaccamenti = [];
  }
  if (!LATI.some((l) => l.id === stato.lato)) stato.lato = 'io';
  if (!FASI.some((f) => f.id === stato.fase)) stato.fase = 'command';
  if (!TURNI.some((t) => t.id === stato.turno)) stato.turno = 'mio';
  if (!['armata', 'bonus', 'fasi'].includes(stato.tab)) stato.tab = 'armata';

  function salva() {
    try {
      localStorage.setItem(CHIAVE, JSON.stringify(stato));
    } catch { /* la scelta vale fino alla chiusura della pagina */ }
  }

  // ---------------------------------------------------------------- pezzi di pagina

  // I `testo` dei dati sono HTML già ripulito dallo script (pochi tag, nessun attributo); il resto è testo.
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const plurale = (n, uno, tanti) => `${n} ${n === 1 ? uno : tanti}`;

  const regola = (r, { origine = '', aperta = false } = {}) => `
    <details class="voce"${aperta ? ' open' : ''}>
      <summary><span class="nome">${esc(r.nome)}</span>${origine ? `<span class="origine">${esc(origine)}</span>` : ''}</summary>
      <div class="testo">${r.testo}</div>
    </details>`;

  const quando = (s) => s.testo.match(/WHEN:(?:<\/b>)?\s*(.*?)(?:<br>|<ul>|$)/)?.[1].replace(/<[^>]+>/g, '') ?? '';

  const stratagemma = (s) => `
    <details class="voce strat">
      <summary>
        <span class="nome">${esc(s.nome)}</span><span class="cp">${esc(s.cp)} CP</span>
        <span class="quando">${quando(s)}</span>
      </summary>
      <div class="testo">${s.testo}</div>
    </details>`;

  // Alcune regole d'armata (i Ka’tah dei Custodes) contengono più abilità, ognuna col suo WHEN:
  // nel tab Stratagemmi si mostrano una per una, solo nel momento in cui si possono usare.
  const INTESTAZIONE_KATAH = /([A-Z]{4,})<br><br><b>KA’TAH ABILITY<\/b><br><br>/;

  const abilita = (r) => {
    const pezzi = r.testo.split(INTESTAZIONE_KATAH);
    const elenco = [];
    for (let i = 1; i < pezzi.length; i += 2) {
      const testo = pezzi[i + 1].replace(/(<br>)+$/, '');
      const inizio = testo.match(/WHEN:<\/b>\s*(.*?)<br>/)?.[1] ?? '';
      const fase = FASI.find((x) => new RegExp(`\\b${x.id} phase`, 'i').test(inizio))?.id;
      // Senza «Your» o «opponent’s» la fase vale in entrambi i turni.
      const turni = /^your /i.test(inizio) ? ['mio'] : /opponent/i.test(inizio) ? ['avv'] : ['mio', 'avv'];
      elenco.push({ nome: pezzi[i][0] + pezzi[i].slice(1).toLowerCase(), testo, momenti: turni.map((t) => `${fase}:${t}`) });
    }
    return elenco;
  };

  // I distaccamenti scelti possono aggiungere un effetto al loro Ka’tah preferito.
  const conPreferito = (k) => {
    let testo = k.testo;
    const da = [];
    for (const d of scelti()) {
      for (const r of d.regole) {
        const trovato = r.testo.match(/Favoured ka’tah:(?:<\/b>)?\s*(\w+)<br>(.*)$/i);
        if (trovato?.[1].toLowerCase() !== k.nome.toLowerCase()) continue;
        da.push(d.nome);
        testo += `<h4>Preferito: ${esc(d.nome)}</h4>${trovato[2]}`;
      }
    }
    return regola({ nome: k.nome, testo }, { origine: da.length ? `★ Preferito di ${da.join(', ')}` : '' });
  };

  const serveArmata = (testo) => `
    <div class="vuoto"><p>${testo}</p><button type="button" class="principale" data-vai="armata">Scegli l'armata</button></div>`;

  const mio = () => stato.lato === 'io';

  const sceltaLato = () => `
    <div class="scelta lato" role="group" aria-label="Esercito da vedere">
      ${LATI.map((l) => `
        <button type="button" data-lato="${l.id}" aria-pressed="${l.id === stato.lato}">
          <small>${l.nome}</small><span>${esc(fazione(stato.eserciti[l.id])?.nome ?? 'Da scegliere')}</span>
        </button>`).join('')}
    </div>`;

  // ---------------------------------------------------------------- tab 1: armata

  function vistaArmata() {
    const f = fazione();
    const usati = dpUsati();
    const mancano = LIMITE_DP - usati;
    let html = `
      <div class="comandi">${sceltaLato()}</div>
      <h1>${mio() ? 'La mia armata' : 'Armata avversaria'}</h1>
      <label class="campo">Fazione
        <select id="fazione">
          <option value="">Scegli la fazione…</option>
          ${DATI.fazioni.map((x) => `<option value="${x.id}"${x.id === esercito().fazione ? ' selected' : ''}>${esc(x.nome)}</option>`).join('')}
        </select>
      </label>`;
    if (f) {
      const capitoli = [...new Set(f.distaccamenti.map((d) => d.capitolo).filter(Boolean))].sort();
      if (capitoli.length) {
        html += `
          <label class="campo">Capitolo
            <select id="capitolo">
              <option value="">Tutti</option>
              ${capitoli.map((c) => `<option${c === esercito().capitolo ? ' selected' : ''}>${esc(c)}</option>`).join('')}
            </select>
          </label>`;
      }
      const capitoloScelto = scelti().find((d) => d.capitolo)?.capitolo;
      const visibili = f.distaccamenti.filter((d) => !esercito().capitolo || !d.capitolo || d.capitolo === esercito().capitolo);
      html += `
        <div class="dp" role="status">
          <span class="tacche" aria-hidden="true">${Array.from({ length: LIMITE_DP }, (_, i) => `<i class="${i < usati ? 'piena' : ''}"></i>`).join('')}</span>
          <span><b>${usati}/${LIMITE_DP} DP</b> ${mancano === 0 ? 'Distaccamenti completi' : mancano === 1 ? 'Ne manca 1' : `Ne mancano ${mancano}`}</span>
        </div>
        <h2>Distaccamenti</h2>
        <ul class="distaccamenti">
          ${visibili.map((d) => {
            const scelto = esercito().distaccamenti.includes(d.id);
            const altroCapitolo = !scelto && capitoloScelto && d.capitolo && d.capitolo !== capitoloScelto;
            const troppi = !scelto && d.dp > mancano;
            const note = [d.capitolo, d.disposizione].filter(Boolean).join(' · ');
            return `
              <li><label class="${altroCapitolo || troppi ? 'spento' : ''}">
                <input type="checkbox" data-distaccamento="${d.id}"${scelto ? ' checked' : ''}${altroCapitolo || troppi ? ' disabled' : ''}>
                <span class="nome">${esc(d.nome)}<small>${esc(note)}</small></span>
                <span class="cp">${d.dp} DP</span>
              </label></li>`;
          }).join('')}
        </ul>`;
    }
    return `${html}<p class="fonte">Regole da Wahapedia, aggiornate al ${esc(DATI.aggiornato.slice(0, 10).split('-').reverse().join('/'))}.</p>`;
  }

  // ---------------------------------------------------------------- tab 2: bonus

  function vistaBonus() {
    const f = fazione();
    const testata = `
      <div class="comandi">${sceltaLato()}</div>
      <h1>${mio() ? 'I miei bonus' : 'Bonus avversari'}</h1>`;
    if (!f) return `${testata}${serveArmata('Scegli una fazione per vedere i suoi bonus.')}`;
    const altre = f.regole.filter((r) => !r.principale);
    return `${testata}
      <h2>${esc(f.nome)}</h2>
      ${f.regole.filter((r) => r.principale).map((r) => regola(r, { aperta: true })).join('')}
      ${scelti().map((d) => `
        <h2>${esc(d.nome)} <span class="cp">${d.dp} DP</span></h2>
        ${d.regole.map((r) => regola(r, { aperta: true })).join('') || '<p class="vuoto">Nessuna regola nei dati di Wahapedia.</p>'}`).join('')}
      ${scelti().length ? '' : serveArmata('Nessun distaccamento scelto: mancano i suoi bonus.')}
      ${altre.length ? `<h2>Altre regole di fazione</h2>${altre.map((r) => regola(r)).join('')}` : ''}`;
  }

  // ---------------------------------------------------------------- tab 3: stratagemmi per fase e turno

  const gruppoScelta = (nome, voci, attiva, etichetta) => `
    <div class="scelta ${nome}" role="group" aria-label="${etichetta}">
      ${voci.map((v) => `<button type="button" data-${nome}="${v.id}" aria-pressed="${v.id === attiva}">${v.nome}</button>`).join('')}
    </div>`;

  function vistaFasi() {
    const f = fazione();
    // I momenti sono scritti dal punto di vista di chi usa la regola: per l'avversario il turno si inverte.
    const suoTurno = (stato.turno === 'mio') === mio();
    const momento = `${stato.fase}:${suoTurno ? 'mio' : 'avv'}`;
    const adesso = (x) => x.momenti.includes(momento);
    const gruppi = [
      ...scelti().map((d) => ({ nome: d.nome, voci: d.stratagemmi.filter(adesso), senza: !d.stratagemmi.length })),
      { nome: 'Comuni (Core)', voci: DATI.core.filter(adesso) },
    ];
    const katah = f?.regole.filter((r) => r.principale).flatMap(abilita) ?? [];
    const bonus = f
      ? [
          // La regola che contiene i Ka’tah resta intera solo nel tab Bonus.
          ...f.regole.filter((r) => r.principale && !abilita(r).length && adesso(r)).map((r) => regola(r, { origine: f.nome })),
          ...scelti().flatMap((d) => d.regole.filter(adesso).map((r) => regola(r, { origine: d.nome }))),
        ]
      : [];
    const totale = gruppi.reduce((n, g) => n + g.voci.length, 0);
    return `
      <h1 class="nascosto">Stratagemmi</h1>
      <div class="comandi">
        ${sceltaLato()}
        ${gruppoScelta('turno', TURNI, stato.turno, 'Di chi è il turno')}
        ${gruppoScelta('fase', FASI, stato.fase, 'Fase')}
      </div>
      <p class="riassunto" role="status">${plurale(totale, 'stratagemma', 'stratagemmi')} in ${FASI.find((x) => x.id === stato.fase).nome}, ${TURNI.find((x) => x.id === stato.turno).nome.toLowerCase()}</p>
      ${mio() ? '' : '<p class="fonte nota">Stai guardando l’avversario: nei testi «your» e «friendly» indicano lui, «opponent» e «enemy» indicano te.</p>'}
      ${scelti().length ? '' : serveArmata('Nessun distaccamento scelto: qui sotto ci sono solo gli stratagemmi comuni.')}
      ${katah.length ? `
        <h2>Ka’tah</h2>
        ${katah.filter(adesso).map(conPreferito).join('') || '<p class="vuoto">Nessuno in questa fase.</p>'}` : ''}
      ${gruppi.map((g) => `
        <h2>${esc(g.nome)}</h2>
        ${g.voci.map(stratagemma).join('') || `<p class="vuoto">${g.senza ? 'Wahapedia non riporta stratagemmi per questo distaccamento.' : 'Nessuno in questa fase.'}</p>`}`).join('')}
      ${bonus.length ? `
        <h2>Bonus da ricordare</h2>
        ${bonus.join('')}
        <p class="fonte">Scelti in automatico in base al testo delle regole. L'elenco completo è nel tab Bonus.</p>` : ''}`;
  }

  // ---------------------------------------------------------------- disegno ed eventi

  const VISTE = { armata: vistaArmata, bonus: vistaBonus, fasi: vistaFasi };

  function disegna({ inCima = false } = {}) {
    // Il pulsante premuto viene ridisegnato: si rimette il fuoco su quello equivalente.
    const attivo = document.activeElement;
    const chiave = attivo?.id ? `#${attivo.id}` : Object.entries(attivo?.dataset ?? {}).map(([k, v]) => `[data-${k}="${v}"]`)[0];
    document.body.dataset.turno = stato.tab === 'fasi' ? stato.turno : '';
    pagina.innerHTML = VISTE[stato.tab]();
    document.querySelectorAll('nav.tab button').forEach((b) => {
      if (b.dataset.tab === stato.tab) b.setAttribute('aria-current', 'page');
      else b.removeAttribute('aria-current');
    });
    if (chiave) pagina.querySelector(chiave)?.focus({ preventScroll: true });
    if (inCima) window.scrollTo(0, 0);
    salva();
  }

  document.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const { tab, vai, lato, fase, turno } = b.dataset;
    if (tab || vai) stato.tab = tab || vai;
    else if (lato) stato.lato = lato;
    else if (fase) stato.fase = fase;
    else if (turno) stato.turno = turno;
    else return;
    disegna({ inCima: true });
  });

  pagina.addEventListener('change', (e) => {
    const { id, value, checked, dataset } = e.target;
    const armata = esercito();
    if (id === 'fazione') Object.assign(armata, vuoto(), { fazione: value });
    else if (id === 'capitolo') {
      armata.capitolo = value;
      // Restano solo i distaccamenti compatibili col capitolo.
      armata.distaccamenti = scelti().filter((d) => !value || !d.capitolo || d.capitolo === value).map((d) => d.id);
    } else if (dataset.distaccamento) {
      armata.distaccamenti = armata.distaccamenti.filter((x) => x !== dataset.distaccamento);
      if (checked) armata.distaccamenti.push(dataset.distaccamento);
    } else return;
    disegna();
  });

  disegna();

  // Copia locale per usare il sito anche senza rete (solo su https o localhost).
  if ('serviceWorker' in navigator && window.isSecureContext && location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
})();
