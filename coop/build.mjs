// Makes the co-op test page from the live game: node coop/build.mjs [out file]
// The game (web/index.html) is not changed. net.js and coop.js go in at the end of its script, and the copy keeps its saves apart from the real ones.
// config.json holds the Supabase project's URL and publishable key. Both are public by design; a secret key must never go in it.
import {readFileSync, writeFileSync, mkdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';

const here = dirname(fileURLToPath(import.meta.url)), read = f => readFileSync(join(here, f), 'utf8');
const out = process.argv[2] || join(here, '../web/coop/index.html');
const cfg = JSON.parse(process.env.COOP_CONFIG || read('config.json'));
if (/^sb_secret_/.test(cfg.key) || /service_role/.test(Buffer.from((cfg.key || '').split('.')[1] || '', 'base64').toString())) throw new Error('config.json holds a secret key: use the publishable key');

const once = (text, from, to) => {
  if (text.split(from).length !== 2) throw new Error(`expected exactly one ${JSON.stringify(from)} in the game`);
  return text.replace(from, () => to);
};
const game = read('../web/index.html'), net = read('net.js'), coop = read('coop.js');
// both phones must run the same code to build the same floor
const ver = createHash('sha256').update(game + net + coop).digest('hex').slice(0, 10);
const mod = net + once(once(coop, "/*COOP_CONFIG*/{url:'',key:''}", JSON.stringify({url: cfg.url, key: cfg.key})), "/*COOP_VERSION*/'dev'", JSON.stringify(ver));

let page = game;
for (const k of ['descent_save_v1', 'descent_run_v1', 'descent_crypt_v1']) page = page.replaceAll(`'${k}'`, `'coop_${k}'`);
page = once(page, 'settleRun();\nTITLESCR.start(showMenu);', mod + '\nsettleRun();\nTITLESCR.start(showMenu);');
mkdirSync(dirname(out), {recursive: true});
writeFileSync(out, page);
console.log(`co-op page ${ver} written to ${out}`);
