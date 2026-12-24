/** Writes a page where someone else labels 100 held-back headlines without seeing ours. Usage: node tools/label-page.ts <file> */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { readSet } from './data.ts';

/** Every third plain headline and every third hard one, so each room and label is there. The numbers are places in plain.txt and then hard.txt. */
const all = [...readSet('plain'), ...readSet('hard')], picked = all.map((e, i) => ({ i, text: e.text })).filter(({ i }) => i % 3 === 1);
// Mixed up in a fixed way, so that ten good ones do not come in a row.
const order = picked.map((p, k) => ({ ...p, at: (k * 37) % 100 })).sort((a, b) => a.at - b.at).map(({ i, text }) => [i, text]);
const file = process.argv[2] ?? 'dist/labels.html';
mkdirSync(dirname(file), { recursive: true });
writeFileSync(file, `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Label 100 headlines</title>
<meta name="claude:search" content="A plain form with 100 short made-up headlines about six rooms. For each one a person taps good news, bad news or neither, then copies their answers. There is a box for headlines of their own.">
<style>
:root { color-scheme: light; font: 16px/1.45 system-ui, sans-serif; } body { margin: 0; background: #fff; color: #222; }
main { max-width: 720px; margin: 0 auto; padding: 16px 16px 96px; } h1 { font-size: 1.25rem; } ol { list-style: none; margin: 0; padding: 0; }
li { padding: 14px 0; border-bottom: 1px solid #ddd; } fieldset { border: 0; margin: 0; padding: 0; } legend { padding: 0; margin-bottom: 8px; }
.row { display: flex; gap: 8px; } label { flex: 1; } label span { display: block; text-align: center; padding: 10px 4px; border: 1px solid #777; border-radius: 4px; }
input { position: absolute; opacity: 0; } input:checked + span { background: #222; color: #fff; } input:focus-visible + span { outline: 3px solid #06c; }
textarea { width: 100%; box-sizing: border-box; font: inherit; min-height: 12em; } button { font: inherit; min-height: 44px; padding: 0 16px; }
footer { position: fixed; inset: auto 0 0; background: #fff; border-top: 1px solid #777; padding: 10px 16px; display: flex; gap: 12px; align-items: center; justify-content: center; }
</style></head><body><main>
<h1>Is it good news or bad news for the room?</h1>
<p>Go with your first thought. Some are sarcastic. Your answers are kept on this device, so you can stop and come back.</p>
<ol id="list"></ol>
<h2><label for="own">Headlines of your own, if you like</label></h2>
<p>One a line, starting with + for good news or - for bad. Try to fool the reader. Thirty would be plenty.</p>
<textarea id="own" placeholder="- Well done to the Club for flooding twice in one day"></textarea>
</main><footer><span id="count" aria-live="polite"></span><button id="copy">Copy my answers</button></footer>
<script>
const lines = ${JSON.stringify(order).replaceAll('<', '\\u003c')}, key = 'newsroom-labels', $ = (id) => document.getElementById(id);
let kept = { labels: {}, own: '' };
try { kept = JSON.parse(localStorage.getItem(key)) ?? kept; } catch {}
const count = () => { $('count').textContent = Object.keys(kept.labels).length + ' of ' + lines.length + ' done'; };
const save = () => { try { localStorage.setItem(key, JSON.stringify(kept)); } catch {} count(); };
for (const [i, text] of lines) {
  const li = document.createElement('li'), set = document.createElement('fieldset'), legend = document.createElement('legend'), row = document.createElement('div');
  legend.textContent = text; row.className = 'row'; set.append(legend, row); li.append(set); $('list').append(li);
  for (const [value, name] of [['g', 'Good'], ['b', 'Bad'], ['n', 'Neither']]) {
    const label = document.createElement('label'), input = document.createElement('input'), span = document.createElement('span');
    input.type = 'radio'; input.name = 'h' + i; input.checked = kept.labels[i] === value; span.textContent = name;
    input.onchange = () => { kept.labels[i] = value; save(); };
    label.append(input, span); row.append(label);
  }
}
$('own').value = kept.own; $('own').oninput = () => { kept.own = $('own').value; save(); };
$('copy').onclick = async () => {
  const text = 'Labels: ' + Object.entries(kept.labels).map(([i, v]) => i + v).join(' ') + (kept.own.trim() ? '\\nMy own:\\n' + kept.own.trim() : '');
  try { await navigator.clipboard.writeText(text); $('count').textContent = 'Copied. Paste it into the newsroom thread'; }
  catch { $('own').value = text; $('own').select(); $('count').textContent = 'Copy the text in the box above'; $('own').scrollIntoView(); }
};
count();
</script></body></html>
`);
console.log(`${order.length} headlines written to ${file}`);
