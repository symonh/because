/*
 * site/js/home.js — ties the landing page's passage, map and list of keys
 * together. Pointing at a claim, or choosing one, lights up the words that it
 * comes from; choosing a step shows the map as it stands after that key.
 */
import { init, select, showPart } from './argmap.js';

init();

const figure = document.querySelector('.example .fig'),
	map = figure.querySelector('.argmap'),
	words = [...document.querySelectorAll('.passage [data-claim]')],
	steps = [...document.querySelectorAll('.steps input')],
	claim = num => map.querySelector(`[data-num="${num}"]`);

/* ---- the passage and the map ---- */
let chosen = null, pointed = null;
const light = () => words.forEach(w =>
		w.classList.toggle('is-lit', [chosen, pointed].includes(w.dataset.claim))),
	point = num => {
		pointed = num;
		map.querySelectorAll('.is-pointed').forEach(c => c.classList.remove('is-pointed'));
		if (num) { claim(num).classList.add('is-pointed'); }
		light();
	};
map.addEventListener('claimselect', e => { chosen = e.detail; light(); });
[...words, ...map.querySelectorAll('.am-claim')].forEach(el => {
	const num = el.dataset.claim || el.dataset.num;
	el.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') { point(num); } });
	el.addEventListener('pointerleave', () => point(null));
});

/* ---- the keys ---- */
if (/mac|iphone|ipad/i.test(navigator.platform)) {
	document.querySelectorAll('kbd[data-mac]').forEach(k => { k.textContent = k.dataset.mac; });
}
const list = key => steps.map(s => s.dataset[key]),
	show = at => {
		const upTo = key => new Set(list(key).slice(0, at + 1).filter(Boolean));
		steps.forEach((s, i) => s.parentElement.classList.toggle('is-later', i > at));
		showPart(figure, upTo('adds'), upTo('dashes'));
		select(map, claim(steps[at].dataset.adds || steps[at].dataset.dashes));
	};
steps.forEach((input, i) => {
	input.hidden = false;
	input.className = 'visually-hidden';
	input.addEventListener('change', () => show(i));
});
document.querySelector('.steps').classList.add('is-live');
