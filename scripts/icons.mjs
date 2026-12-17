// Icone dell'app da un'unica immagine sorgente (task 009): `pnpm icons`.
//
// Convenzione: la sorgente è docs/brand/app-icon.png (quadrata, almeno 512×512,
// meglio 1024×1024, sfondo pieno o trasparente). Lo script genera nella
// cartella dell'app (src/app, convenzione dei file-icona di Next):
//   favicon.ico     16, 32 e 48 px (PNG dentro l'ICO)
//   icon.png        512×512
//   apple-icon.png  180×180
// e toglie le vecchie icone di quella cartella (icon.*, apple-icon.*,
// favicon.ico). Task 010: genera anche il logo dell'header
// (public/brand/logo.png, 96×96, mostrato a 28 px) e, se c'è
// docs/brand/loader.svg, il loader: public/brand/loader.svg (animato, SMIL) e
// public/brand/loader-static.svg (stesso disegno senza animazioni, per
// prefers-reduced-motion). Se la sorgente non c'è, non tocca nulla e lo dice.
//
// Opzioni: --src <png> e --out <cartella> (per provarlo altrove).
// Usa sharp, già installato con Next: nessuna dipendenza nuova.
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 && process.argv[i + 1] ? path.resolve(process.argv[i + 1]) : fallback;
};
const src = arg("src", path.join(root, "docs", "brand", "app-icon.png"));
const out = arg("out", path.join(root, "src", "app"));
const publicBrand = arg("public", path.join(root, "public", "brand"));
const loaderSrc = arg("loader", path.join(root, "docs", "brand", "loader.svg"));

if (!fs.existsSync(src)) {
  process.stdout.write(
    `Sorgente non trovata: ${path.relative(root, src) || src}\n` +
      "Metti l'icona (PNG quadrato, almeno 512×512) in docs/brand/app-icon.png e rilancia `pnpm icons`.\n" +
      "Nessun file cambiato: restano le icone attuali.\n",
  );
  process.exit(0);
}

// sharp arriva con Next: lo si carica dalla sua posizione.
const requireFromNext = createRequire(createRequire(import.meta.url).resolve("next/package.json"));
const sharp = requireFromNext("sharp");

const meta = await sharp(src).metadata();
if (!meta.width || !meta.height) throw new Error(`Immagine non leggibile: ${src}`);
if (meta.width !== meta.height) process.stdout.write(`Attenzione: la sorgente non è quadrata (${meta.width}×${meta.height}), la ritaglio al centro.\n`);
if (Math.min(meta.width, meta.height) < 512) process.stdout.write(`Attenzione: la sorgente è più piccola di 512 px (${meta.width}×${meta.height}): icon.png verrà ingrandita.\n`);

const png = (size) =>
  sharp(src)
    .resize(size, size, { fit: "cover", position: "centre" })
    .png({ compressionLevel: 9 })
    .toBuffer();

/** ICO con immagini PNG (Windows Vista+ e tutti i browser): intestazione, indice, dati. */
function ico(images) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // riservato
  header.writeUInt16LE(1, 2); // tipo: icona
  header.writeUInt16LE(images.length, 4);
  const entries = [];
  let offset = 6 + 16 * images.length;
  for (const { size, data } of images) {
    const e = Buffer.alloc(16);
    e.writeUInt8(size >= 256 ? 0 : size, 0);
    e.writeUInt8(size >= 256 ? 0 : size, 1);
    e.writeUInt8(0, 2); // colori in palette
    e.writeUInt8(0, 3); // riservato
    e.writeUInt16LE(1, 4); // piani
    e.writeUInt16LE(32, 6); // bit per pixel
    e.writeUInt32LE(data.length, 8);
    e.writeUInt32LE(offset, 12);
    offset += data.length;
    entries.push(e);
  }
  return Buffer.concat([header, ...entries, ...images.map((i) => i.data)]);
}

fs.mkdirSync(out, { recursive: true });
// Vecchie icone (anche in altri formati) della cartella dell'app.
const OLD = /^(icon|apple-icon)\d*\.(png|jpe?g|svg|ico|webp|gif)$|^favicon\.ico$/i;
for (const name of fs.readdirSync(out)) {
  if (OLD.test(name)) fs.rmSync(path.join(out, name));
}

const favicon = ico(await Promise.all([16, 32, 48].map(async (size) => ({ size, data: await png(size) }))));
fs.writeFileSync(path.join(out, "favicon.ico"), favicon);
fs.writeFileSync(path.join(out, "icon.png"), await png(512));
fs.writeFileSync(path.join(out, "apple-icon.png"), await png(180));
process.stdout.write(`Icone generate in ${path.relative(root, out) || out}: favicon.ico (16/32/48), icon.png (512), apple-icon.png (180).\n`);

// Logo dell'header (task 010): piccolo e nitido anche sugli schermi 2-3x.
fs.mkdirSync(publicBrand, { recursive: true });
fs.writeFileSync(path.join(publicBrand, "logo.png"), await png(96));
process.stdout.write(`Logo dell'header: ${path.relative(root, path.join(publicBrand, "logo.png")) || "logo.png"} (96).\n`);

// Loader (task 010): copia dell'SVG animato e versione ferma senza <animate*>/<set>.
if (fs.existsSync(loaderSrc)) {
  const svg = fs.readFileSync(loaderSrc, "utf8");
  if (/<script|<foreignObject|\bon[a-z]+\s*=|(?:href|src)\s*=\s*"(?!#)/i.test(svg)) {
    throw new Error("loader.svg non deve avere script, gestori di eventi o risorse esterne");
  }
  const still = svg.replace(/<(animate|animateTransform|animateMotion|set)\b[^>]*\/>/g, "").replace(/<(animate|animateTransform|animateMotion|set)\b[^>]*>[\s\S]*?<\/\1>/g, "");
  fs.writeFileSync(path.join(publicBrand, "loader.svg"), svg);
  fs.writeFileSync(path.join(publicBrand, "loader-static.svg"), still);
  process.stdout.write("Loader: public/brand/loader.svg e loader-static.svg.\n");
}
