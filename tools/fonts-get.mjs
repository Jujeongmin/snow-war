// Self-host Google Fonts (OFL): fetch the css2 sheet as a modern browser would (woff2 split by unicode-range), save
// every piece to public/fonts/f/<prefix>NNN.woff2 and write a sheet pointing at them.
//   node tools/fonts-get.mjs <out.css> <prefix> "<css2 family query>"
//   e.g. node tools/fonts-get.mjs public/fonts/read.css r "family=Jua&family=Fredoka:wght@600&family=Kiwi+Maru:wght@500"
import { writeFileSync, mkdirSync } from 'node:fs';

const [out, prefix, query] = process.argv.slice(2);
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36';
let css = await (await fetch(`https://fonts.googleapis.com/css2?${query}&display=swap`, { headers: { 'User-Agent': UA } })).text();
const urls = [...new Set([...css.matchAll(/url\((https:[^)]+\.woff2)\)/g)].map((m) => m[1]))];
mkdirSync('public/fonts/f', { recursive: true });
let i = 0;
for (const u of urls) {
  const name = `${prefix}${String(i++).padStart(3, '0')}.woff2`;
  writeFileSync(`public/fonts/f/${name}`, Buffer.from(await (await fetch(u)).arrayBuffer()));
  css = css.split(u).join(`/fonts/f/${name}`);
}
writeFileSync(out, `/* ${decodeURIComponent(query)}: SIL Open Font License 1.1, from Google Fonts, self-hosted */\n` + css);
console.log(out, urls.length, 'files');
