#!/usr/bin/env node
// Genera dati.js (fazioni, distaccamenti, bonus e stratagemmi) dall'export dati di Wahapedia.
//
//   node tools/aggiorna-dati.mjs                 scarica da Wahapedia e riscrive dati.js
//   node tools/aggiorna-dati.mjs --cache         riusa i file già scaricati in tools/cache/
//   node tools/aggiorna-dati.mjs --sorgente URL  altra edizione (es. https://wahapedia.ru/wh40k12ed)
//
// Alla fine elenca gli stratagemmi in cui fase/turno ricavati dal testo WHEN sono diversi dalle colonne
// di Wahapedia: vale il testo WHEN.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CAPITOLI } from './capitoli.mjs';

const QUI = path.dirname(fileURLToPath(import.meta.url));
const CACHE = path.join(QUI, 'cache');
const TABELLE = ['Last_update', 'Factions', 'Detachments', 'Detachment_abilities', 'Stratagems', 'Abilities', 'Datasheets', 'Datasheets_abilities'];
const FASI = ['command', 'movement', 'shooting', 'charge', 'fight'];

const argomenti = process.argv.slice(2);
const usaCache = argomenti.includes('--cache');
const iSorgente = argomenti.indexOf('--sorgente');
const sorgente = (iSorgente >= 0 ? argomenti[iSorgente + 1] : 'https://wahapedia.ru/wh40k11ed').replace(/\/+$/, '');

// ---------------------------------------------------------------- download e lettura

async function leggi(nome) {
  const file = path.join(CACHE, `${nome}.csv`);
  if (!usaCache) {
    const r = await fetch(`${sorgente}/${nome}.csv`, { headers: { 'User-Agent': 'Mozilla/5.0 (aggiornamento dati personale)' } });
    const testo = await r.text();
    if (!r.ok || testo.trimStart().startsWith('<')) throw new Error(`${nome}.csv: risposta non valida (HTTP ${r.status})`);
    fs.mkdirSync(CACHE, { recursive: true });
    fs.writeFileSync(file, testo);
  }
  return tabella(fs.readFileSync(file, 'utf8'), nome);
}

// Ogni record finisce con "|" a fine riga; i campi possono contenere a capo e virgolette libere (12"),
// quindi si contano i separatori invece di fidarsi delle righe.
function tabella(testo, nome) {
  const righe = testo.replace(/^\uFEFF/, '').split(/\r?\n/);
  const colonne = righe.shift().split('|').slice(0, -1).map((c) => c.trim());
  const record = [];
  let aperto = '';
  for (const riga of righe) {
    if (!aperto && !riga.trim()) continue;
    aperto = aperto ? `${aperto}\n${riga}` : riga;
    const campi = aperto.split('|');
    if (campi.length <= colonne.length) continue;
    if (campi.length > colonne.length + 1) throw new Error(`${nome}.csv: record con troppi campi: ${aperto.slice(0, 100)}`);
    record.push(Object.fromEntries(colonne.map((c, i) => [c, campi[i].trim()])));
    aperto = '';
  }
  if (aperto) throw new Error(`${nome}.csv: ultimo record incompleto`);
  return record;
}

// ---------------------------------------------------------------- testi

const testoPiano = (html) =>
  String(html ?? '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();

const AMMESSI = new Set(['b', 'i', 'u', 'ul', 'ol', 'li', 'table', 'tr', 'td', 'h4']);

// HTML di Wahapedia → HTML minimo: solo i tag AMMESSI, senza attributi e sempre bilanciati.
function pulisciHtml(html) {
  const sorgenteHtml = String(html ?? '')
    .replace(/<!--.*?-->/gs, '')
    .replace(/<p class="ShowFluff.*?<\/p>/gs, '')
    // Requisiti in dadi (Blessings of Khorne): sul sito sono icone disegnate in CSS.
    .replace(/<div class="cruD(\d)w?"><\/div>/g, '[$1]')
    .replace(/<div class="cruPlusw?"><\/div>/g, '+ ')
    .replace(/<div class="cruORw?"><\/div>/g, ' or ');
  let out = '';
  const pila = []; // { tag, emesso }
  for (const pezzo of sorgenteHtml.split(/(<\/?[a-zA-Z][^>]*>)/)) {
    const m = pezzo.match(/^<(\/?)([a-zA-Z]\w*)([^>]*)>$/);
    if (!m) {
      out += pezzo.replace(/</g, '&lt;').replace(/\s+/g, ' ');
      continue;
    }
    const [, chiude, grezzo, attributi] = m;
    let tag = grezzo.toLowerCase();
    if (tag === 'br' || tag === 'div') {
      out += '<br>';
      continue;
    }
    if (tag === 'p') tag = 'p';
    else if (tag === 'th') tag = 'td';
    else if (!AMMESSI.has(tag)) continue;
    if (!chiude) {
      let emesso = tag;
      if (tag === 'p') emesso = /impact18/.test(attributi) ? 'h4' : '';
      // Tabelle usate solo per impaginare: resta il contenuto, spariscono righe e celle.
      if (tag === 'table') emesso = /customTable/.test(attributi) ? 'table' : '';
      if (tag === 'tr' || tag === 'td') emesso = pila.findLast((x) => x.tag === 'table')?.emesso ? tag : '';
      pila.push({ tag, emesso });
      out += emesso ? `<${emesso}>` : tag === 'p' || tag === 'td' ? '<br>' : '';
    } else {
      const i = pila.findLastIndex((x) => x.tag === tag);
      if (i < 0) continue;
      while (pila.length > i) {
        const { emesso } = pila.pop();
        out += emesso ? `</${emesso}>` : '<br>';
      }
    }
  }
  while (pila.length) {
    const { emesso } = pila.pop();
    if (emesso) out += `</${emesso}>`;
  }
  const blocco = '(?:ul|ol|li|table|tr|td|h4)';
  let prima;
  do {
    prima = out;
    out = out
      .replace(/<(b|i|u|h4|li|ul|td)>(\s|<br>)*<\/\1>/g, (t, nomeTag) => (nomeTag === 'td' ? t : ''))
      .replace(/\s*<br>\s*/g, '<br>')
      .replace(new RegExp(`(<br>)+(</?${blocco}>)`, 'g'), '$2')
      .replace(new RegExp(`(</?${blocco}>)(<br>)+`, 'g'), '$1')
      .replace(/(<br>){3,}/g, '<br><br>')
      .replace(/^(<br>|\s)+|(<br>|\s)+$/g, '');
  } while (out !== prima);
  return out;
}

// ---------------------------------------------------------------- fase e turno

// Un "momento" è `${fase}:${turno}`, con turno 'mio' o 'avv'.
const RE_FASE = /(your opponent[’']s|opponent[’']s|either player[’']s|your|any|the)?\s*(?:next\s+)?\b(command|movement|shooting|charge|fight)(?:(?:\/|\s+or\s+)(?:(?:the|your)\s+)?(command|movement|shooting|charge|fight))?\s+phase/gi;

const turniColonna = (t) => (/^your/i.test(t) ? ['mio'] : /^opponent/i.test(t) ? ['avv'] : ['mio', 'avv']);
const fasiColonna = (f) => (/any/i.test(f) ? FASI : FASI.filter((x) => f.toLowerCase().includes(x)));

function turniTesto(soggetto, predefiniti) {
  const s = (soggetto ?? '').toLowerCase();
  if (s.includes('opponent')) return ['avv'];
  if (s === 'your') return ['mio'];
  if (s.startsWith('either')) return ['mio', 'avv'];
  return predefiniti;
}

function momentiStratagemma(s) {
  const turni = turniColonna(s.turn);
  const colonna = fasiColonna(s.phase).flatMap((f) => turni.map((t) => `${f}:${t}`));
  const quando = testoPiano(s.description).match(/WHEN:\s*(.*?)\s*(?=TARGET:|EFFECT:|$)/)?.[1] ?? '';
  const escluse = new Set();
  const utile = quando.replace(/\(?\bexcluding\b[^).]*\)?/gi, (t) => {
    FASI.forEach((f) => new RegExp(`${f}\\s+phase`, 'i').test(t) && escluse.add(f));
    return '';
  });
  // "the Fight phase" senza dire di chi vale in entrambi i turni, qualunque sia la colonna.
  let testo = [];
  if (/\bany phase\b/i.test(utile)) testo = colonna;
  else if (/\bany of your phases\b/i.test(utile)) testo = FASI.map((f) => `${f}:mio`);
  else if (/\bend of (your opponent[’']s|your|the|either player[’']s|any)\s+turn\b/i.test(utile)) testo = turni.map((t) => `fight:${t}`);
  else {
    for (const m of utile.matchAll(RE_FASE)) {
      for (const f of [m[2], m[3]].filter(Boolean)) turniTesto(m[1], /fight/i.test(f) ? ['mio', 'avv'] : turni).forEach((t) => testo.push(`${f.toLowerCase()}:${t}`));
    }
  }
  const momenti = [...new Set(testo.length ? testo : colonna)].filter((m) => !escluse.has(m.split(':')[0]));
  return { momenti, diverso: [...momenti].sort().join() !== [...colonna].sort().join(), quando };
}

// Momenti in cui conviene ricordarsi di un bonus: le fasi citate nel testo più quelle dei suoi effetti.
// È un promemoria, non una regola: l'elenco completo dei bonus sta nel secondo tab.
function momentiBonus(html) {
  const t = testoPiano(html).replace(/until\b[^.;]*?\bphase\b/gi, '');
  const m = new Set();
  const metti = (fasi, turni) => fasi.forEach((f) => turni.forEach((x) => m.add(`${f}:${x}`)));
  for (const x of t.matchAll(RE_FASE)) metti([x[2], x[3]].filter(Boolean).map((f) => f.toLowerCase()), turniTesto(x[1], ['mio', 'avv']));
  if (/start of (the|each|every) battle round/i.test(t)) metti(['command'], ['mio', 'avv']);
  if (/battle-?shock (roll|test)/i.test(t)) metti(['command'], ['mio']);
  if (/move characteristic|\+\d+" M\b|advance (roll|move)|fall-?back move|normal move|ingress move/i.test(t)) metti(['movement'], ['mio']);
  if (/ranged (attack|weapon)|selected to shoot|eligible to shoot/i.test(t)) metti(['shooting'], ['mio']);
  if (/charge (roll|move)|declare a charge/i.test(t)) metti(['charge'], ['mio']);
  if (/melee (attack|weapon)|selected to (?:shoot or )?fight|pile-?in|consolidation/i.test(t)) metti(['fight'], ['mio', 'avv']);
  if (/attacks? (that )?targets?\b|feel no pain|invulnerable save/i.test(t)) {
    if (!/melee attacks? that target/i.test(t)) metti(['shooting'], ['avv']);
    metti(['fight'], ['mio', 'avv']);
  }
  // Attacchi generici ("attacks have +1 to hit"): sia tiro sia mischia.
  const generico = /(?<!melee |ranged )\battacks? (have|has|can|made)\b|makes? an attack|weapons equipped by/i.test(t);
  if (generico || (/(hit|wound) rolls?/i.test(t) && !/melee|ranged/i.test(t))) metti(['shooting'], ['mio']), metti(['fight'], ['mio', 'avv']);
  return [...m];
}

// ---------------------------------------------------------------- regole d'armata

// Nome usato nei testi ("If your Army Faction is …") quando è diverso da quello della fazione.
const ALIAS = { AoI: ['agents of the imperium'], AE: ['aeldari', 'asuryani'], CD: ['legiones daemonica'], CSM: ['heretic astartes'], SM: ['adeptus astartes'] };
const minuscolo = (s) => s.toLowerCase().replace(/’/g, "'");

function regoleArmata(fazione, tab, usi, totale) {
  const nomi = [minuscolo(fazione.name), ...(ALIAS[fazione.id] ?? [])];
  const viste = new Set();
  const regole = [];
  for (const a of tab.Abilities) {
    if (a.faction_id !== fazione.id || viste.has(a.name)) continue;
    const testo = testoPiano(a.description);
    const richiesta = minuscolo(testo).match(/if your army faction is ([a-z' -]+)/)?.[1];
    const propria = richiesta && nomi.some((n) => richiesta.startsWith(n));
    if (richiesta && !propria) continue; // regola di un'altra fazione portata da unità alleate
    if (a.name === 'Special Move Types') continue; // nell'export c'è solo il titolo, senza contenuto
    const n = usi.get(`${a.id}|${fazione.id}`) ?? 0;
    const diffusa = n / totale >= 0.3;
    // Le regole di sola composizione della lista ("you can include…") restano tra le secondarie.
    const composizione = /you can include .* in your army/i.test(testo.slice(0, 260));
    if (richiesta && !n && !composizione) continue; // residuo di edizioni precedenti (es. Strands of Fate)
    viste.add(a.name);
    regole.push({ nome: a.name, testo: pulisciHtml(a.description), momenti: momentiBonus(a.description), principale: Boolean((propria || diffusa) && !composizione) });
  }
  // Via le secondarie già contenute per intero in una principale (es. Assault Doctrine in Combat Doctrines).
  const principali = regole.filter((r) => r.principale);
  return regole.filter((r) => r.principale || !principali.some((p) => p.testo.includes(r.nome.toUpperCase())));
}

// ---------------------------------------------------------------- costruzione

const tab = {};
for (const nome of TABELLE) tab[nome] = await leggi(nome);
// Qualche etichetta ha i due punti fuori dal grassetto: "<b>WHEN</b>:".
tab.Stratagems.forEach((s) => (s.description = s.description.replace(/<b>(WHEN|TARGET|EFFECT|RESTRICTIONS?)<\/b>:/g, '<b>$1:</b>')));

const fazioneScheda = new Map(tab.Datasheets.map((d) => [d.id, d.faction_id]));
const schedePerFazione = new Map();
tab.Datasheets.forEach((d) => schedePerFazione.set(d.faction_id, (schedePerFazione.get(d.faction_id) ?? 0) + 1));
const usi = new Map();
for (const a of tab.Datasheets_abilities) {
  if (!a.ability_id || a.type !== 'Faction') continue;
  const k = `${a.ability_id}|${fazioneScheda.get(a.datasheet_id)}`;
  usi.set(k, (usi.get(k) ?? 0) + 1);
}

const differenze = [];
const stratagemma = (s) => {
  const { momenti, diverso, quando } = momentiStratagemma(s);
  if (diverso) differenze.push(`${s.name} [${s.detachment || 'Core'}] ${s.turn} / ${s.phase} → ${momenti.join(', ')}  «${quando.slice(0, 110)}»`);
  return { id: s.id, nome: s.name, cp: s.cp_cost, momenti, testo: pulisciHtml(s.description) };
};
const perNome = (a, b) => a.nome.localeCompare(b.nome);
const raggruppa = (righe) => Map.groupBy(righe, (r) => r.detachment_id);
const strat = raggruppa(tab.Stratagems);
const regole = raggruppa(tab.Detachment_abilities);

const fazioni = tab.Factions.map((f) => ({
  id: f.id,
  nome: f.name,
  regole: regoleArmata(f, tab, usi, schedePerFazione.get(f.id) ?? 1),
  distaccamenti: tab.Detachments.filter((d) => d.faction_id === f.id && d.type !== 'Boarding Actions' && Number(d.dp) > 0)
    .map((d) => ({
      id: d.id,
      nome: d.name,
      dp: Number(d.dp),
      disposizione: d.force_disposition,
      ...(CAPITOLI[d.id] && { capitolo: CAPITOLI[d.id] }),
      regole: (regole.get(d.id) ?? []).map((r) => ({ nome: r.name, testo: pulisciHtml(r.description), momenti: momentiBonus(r.description) })),
      stratagemmi: (strat.get(d.id) ?? []).map(stratagemma).sort(perNome),
    }))
    .sort(perNome),
}))
  .filter((f) => f.distaccamenti.length)
  .sort(perNome);

const dati = {
  aggiornato: tab.Last_update[0]?.last_update ?? '',
  sorgente,
  core: tab.Stratagems.filter((s) => !s.detachment_id && s.type === 'Core Stratagem').map(stratagemma).sort(perNome),
  fazioni,
};

const tutti = fazioni.flatMap((f) => f.distaccamenti);
if (!dati.core.length || !tutti.length) throw new Error('Dati incompleti: dati.js non è stato toccato.');
fs.writeFileSync(path.join(QUI, '..', 'dati.js'), `// Generato da tools/aggiorna-dati.mjs: non modificare a mano.\nwindow.DATI = ${JSON.stringify(dati)};\n`);

console.log(`Wahapedia del ${dati.aggiornato}: ${fazioni.length} fazioni, ${tutti.length} distaccamenti, ${tutti.reduce((n, d) => n + d.stratagemmi.length, 0)} stratagemmi + ${dati.core.length} Core.`);
const vuoti = tutti.filter((d) => !d.regole.length || !d.stratagemmi.length);
if (vuoti.length) console.log(`Distaccamenti senza regola o senza stratagemmi: ${vuoti.map((d) => d.nome).join(', ')}`);
console.log(`\nFase/turno presi dal testo WHEN perché diversi dalle colonne (${differenze.length}):`);
if (argomenti.includes('--dettagli')) differenze.forEach((d) => console.log(`  ${d}`));
else console.log('  aggiungi --dettagli per l\'elenco');
