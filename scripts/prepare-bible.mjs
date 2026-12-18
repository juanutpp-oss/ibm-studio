// Prepara os arquivos de Bíblia servidos pelo app (pasta public/bible do app).
//
//   node scripts/prepare-bible.mjs --xrefs          baixa e converte as referências cruzadas do OpenBible.info
//                                                   para assets/bible/xrefs.json (feito no GitHub Actions)
//   node scripts/prepare-bible.mjs --app <pasta>    copia assets/bible/*.json para <pasta>/public/bible/
//
// As versões em assets/bible/ são só as de DOMÍNIO PÚBLICO (TB, BLIVRE, ALM1911), extraídas de
// github.com/damarals/biblias. As demais pertencem às editoras e são importadas no próprio app.
// Referências cruzadas: OpenBible.info (CC BY) — https://www.openbible.info/labs/cross-references/
import { copyFileSync, existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const assets = join(root, 'assets', 'bible');
const args = process.argv.slice(2);
const XREFS_URL = process.env.XREFS_URL || 'https://a.openbible.info/data/cross-references.zip';

const OSIS = ('Gen Exod Lev Num Deut Josh Judg Ruth 1Sam 2Sam 1Kgs 2Kgs 1Chr 2Chr Ezra Neh Esth Job Ps Prov Eccl Song Isa Jer Lam Ezek Dan Hos Joel Amos Obad Jonah Mic Nah Hab Zeph Hag Zech Mal ' +
  'Matt Mark Luke John Acts Rom 1Cor 2Cor Gal Eph Phil Col 1Thess 2Thess 1Tim 2Tim Titus Phlm Heb Jas 1Pet 2Pet 1John 2John 3John Jude Rev').split(' ');

/** Mesmo algoritmo de parseOpenBibleXrefs (packages/core/src/bible.ts). */
export function convertOpenBible(text, perVerse = 10) {
  const osis = new Map(OSIS.map((c, i) => [c, i + 1]));
  const one = (s) => { const [b, c, v] = s.split('.'); const n = osis.get(b); return n && +c > 0 && +v > 0 ? [n, +c, +v] : null; };
  const acc = new Map();
  for (const line of text.split(/\r?\n/)) {
    const [from, to, votesRaw] = line.split('\t');
    if (!from || !to) continue;
    const votes = parseInt(votesRaw, 10);
    if (!(votes > 0)) continue;
    const f = one(from.trim());
    const [a, z] = to.trim().split('-');
    const s = one(a), e = z ? one(z) : null;
    if (!f || !s || (z && (!e || e[0] !== s[0]))) continue;
    let t = `${s[0]}.${s[1]}.${s[2]}`;
    if (e && (e[1] !== s[1] || e[2] !== s[2])) t += e[1] === s[1] ? `-${e[2]}` : `-${e[1]}.${e[2]}`;
    const key = f.join('.');
    if (!acc.has(key)) acc.set(key, []);
    acc.get(key).push({ t, votes });
  }
  const refs = {};
  for (const [k, list] of acc) refs[k] = list.sort((x, y) => y.votes - x.votes).slice(0, perVerse).map((x) => x.t).join(';');
  return { source: 'OpenBible.info (CC BY)', refs };
}

async function fetchXrefs() {
  const out = join(assets, 'xrefs.json');
  try {
    const res = await fetch(XREFS_URL);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const { unzipSync, strFromU8 } = createRequire(join(root, 'packages', 'data', 'package.json'))('fflate');
    const files = unzipSync(new Uint8Array(await res.arrayBuffer()), { filter: (f) => f.name.endsWith('.txt') });
    const name = Object.keys(files)[0];
    if (!name) throw new Error('zip sem .txt');
    const idx = convertOpenBible(strFromU8(files[name]));
    const n = Object.keys(idx.refs).length;
    if (n < 1000) throw new Error(`só ${n} versículos convertidos — formato inesperado`);
    writeFileSync(out, JSON.stringify(idx));
    console.log(`[bible] referências cruzadas: ${n} versículos → ${out}`);
  } catch (e) {
    console.warn(`[bible] AVISO: não foi possível obter as referências cruzadas (${e.message}). O app funciona sem elas (dá para importar o arquivo manualmente).`);
  }
}

function copyTo(appDir) {
  const dest = join(resolve(appDir), 'public', 'bible');
  mkdirSync(dest, { recursive: true });
  const files = existsSync(assets) ? readdirSync(assets).filter((f) => f.endsWith('.json')) : [];
  for (const f of files) copyFileSync(join(assets, f), join(dest, f));
  console.log(`[bible] ${files.length} arquivo(s) → ${dest}`);
}

if (args.includes('--xrefs')) await fetchXrefs();
const ai = args.indexOf('--app');
if (ai >= 0) copyTo(args[ai + 1]);
