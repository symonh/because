// E2e for the landing page (site/, docs/figures.md): its argument map is in the
// HTML, hydrates to the authentic MindMup geometry in both engines, keeps every
// level's boxes even at every width without stacking or scrolling, and stays
// correct with JavaScript off; the passage, the map and the list of keys work
// together; the site's pages are WCAG 2.2 AA-clean in light and dark; the .mup
// opens in the editor, and the keys that the page lists really draw it there.
// Run through `npm test`, which serves the repo root, or set BASE.
const { webkit, chromium } = require('playwright-core');
const { execFileSync } = require('node:child_process');
const fs = require('fs');
const path = require('path');

const { chromePath } = require('./chrome-path');
const CHROME = chromePath();
const BASE = process.env.BASE || 'http://127.0.0.1:8871';
const SITE = BASE + '/site/index.html';
const ROOT = path.join(__dirname, '..');
const axeSource = fs.readFileSync(path.join(__dirname, 'node_modules', 'axe-core', 'axe.min.js'), 'utf8');
const AXE_OPTS = {
	runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] }
};

let failures = 0;
const ok = (cond, name) => { console.log((cond ? 'PASS ' : 'FAIL ') + name); if (!cond) { failures += 1; } };

/* Every word in every claim on the page, checked for being rendered in one
 * piece. A wrap cap too narrow for a long word used to split it down the middle
 * ("manipulativ / e."); .am-abs .am-claim's min-width: min-content is what stops
 * that, and a word broken across two lines shows up here as two client rects.
 * A hyphen is a legitimate break point, so "ticking-bomb" counts as two words. */
const brokenWords = () => {
	const bad = [];
	document.querySelectorAll('.argmap .am-text').forEach(text => {
		const node = text.firstChild;
		if (!node || node.nodeType !== 3) { return; }
		const re = /[^\s\-‐-―/]+/g;
		let m;
		while ((m = re.exec(node.textContent)) !== null) {
			const range = document.createRange();
			range.setStart(node, m.index);
			range.setEnd(node, m.index + m[0].length);
			if (range.getClientRects().length > 1) { bad.push(m[0]); }
		}
	});
	return bad;
};

/* What the page looks like, in the terms the figure is specified in. */
const probe = () => {
	const fig = document.querySelector('.fig');
	const map = fig.querySelector('.argmap');
	const claim = n => fig.querySelector('.am-claim[data-num="' + n + '"]');
	const box = el => {
		const r = el.getBoundingClientRect();
		return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) };
	};
	const bracket = fig.querySelector('.am-bracket');
	return {
		hydrated: map.hasAttribute('data-hydrated'),
		abs: map.classList.contains('am-abs'),
		nums: [...fig.querySelectorAll('.am-claim')].map(c => c.dataset.num),
		badges: [...fig.querySelectorAll('.am-badge')].map(b => b.textContent),
		root: box(claim('1.1')),
		left: box(claim('2.1')),
		right: box(claim('2.2')),
		bracket: box(bracket),
		// A reason's bracket is rounded either way, but by different means: the
		// single hydrated element carries the radius, while the flow fallback
		// draws it on the first claim's corner-cap pseudo-element.
		bracketRadius: parseFloat(getComputedStyle(bracket).borderTopLeftRadius),
		capRadius: parseFloat(getComputedStyle(claim('2.1'), '::before').borderTopLeftRadius),
		stemShown: getComputedStyle(fig.querySelector('.am-stem')).display !== 'none',
		paths: [...fig.querySelectorAll('.am-links path')].map(p => p.getAttribute('d')),
		canvasH: Math.round(document.querySelector('.fig-canvas').getBoundingClientRect().height),
		desc: document.getElementById(map.getAttribute('aria-describedby')).textContent,
		mupHref: fig.querySelector('a[download]').getAttribute('href'),
		appHref: fig.querySelector('figcaption a:not([download])').getAttribute('href'),
		tabStops: fig.querySelectorAll('[tabindex="0"]').length,
		pageOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
		scroller: (() => {
			const s = fig.querySelector('.fig-scroller');
			return { scrollW: s.scrollWidth, clientW: s.clientWidth, mapW: map.offsetWidth };
		})()
	};
};

/* The bracket hugs exactly its row of claims, which hydration packs side by
 * side whatever hangs beneath them; the flow fallback cannot, so a claim there
 * stands over its own objection. */
function checksGeometry(label, g, packed) {
	const gap = g.right.x - (g.left.x + g.left.w);
	ok(g.nums.join() === '1.1,2.1,3.1,3.2,2.2', label + ': claims numbered by depth, left to right');
	ok(g.badges.join() === g.nums.join(), label + ': every claim carries its number badge');
	ok(!packed || (gap >= 10 && gap <= 30), label + `: co-premises are adjacent (${gap}px apart, one claim gap)`);
	// the fallback's bracket is drawn by the claims themselves, so only the
	// hydrated element can be measured
	ok(!packed || (Math.abs(g.bracket.x - g.left.x) <= 2 &&
		Math.abs((g.bracket.x + g.bracket.w) - (g.right.x + g.right.w)) <= 2),
		label + ': the bracket hugs the claims row, not the subtree');
	ok(g.bracket.y > g.root.y + g.root.h && g.bracket.y < g.left.y,
		label + ': the bracket sits between the conclusion and its claims');
	const rootCx = g.root.x + g.root.w / 2;
	ok(Math.abs(rootCx - (g.bracket.x + g.bracket.w / 2)) <= 2,
		label + ': the conclusion is centred over the bracket');
	ok(g.pageOverflow <= 0, label + ': the page never scrolls horizontally');
	ok(/should not pursue enhancement/.test(g.desc) && /objects to claim 2\.1/.test(g.desc),
		label + ': the hidden description states the argument');
}

(async () => {
	// ---- the committed render matches the map JSON ----
	try {
		execFileSync(process.execPath, ['figures/build.mjs', '--check'], { cwd: ROOT, stdio: 'pipe' });
		ok(true, 'site/index.html + site/maps/*.mup are up to date with figures/maps/');
	} catch (err) {
		ok(false, 'figures/build.mjs --check: ' + String(err.stdout || '') + String(err.stderr || ''));
	}

	for (const [name, launcher, opts] of [
		['chrome', chromium, { executablePath: CHROME }],
		['webkit', webkit, {}]
	]) {
		const browser = await launcher.launch(opts);

		// ---- no JS: the figure is already right ----
		const plain = await browser.newContext({ viewport: { width: 1440, height: 950 }, javaScriptEnabled: false });
		const bare = await plain.newPage();
		await bare.goto(SITE, { waitUntil: 'load' });
		const before = await bare.evaluate(probe);
		ok(!before.hydrated && !before.abs, name + ' no-JS: the map is the flow render');
		ok(before.stemShown, name + ' no-JS: the CSS fallback stem stands in for the curve');
		ok(before.paths.length === 0, name + ' no-JS: no SVG connectors are drawn');
		ok(before.capRadius > 3, name + ' no-JS: the bracket\'s corner cap is rounded');
		const bareBroken = await bare.evaluate(brokenWords);
		ok(bareBroken.length === 0, name + ' no-JS: no claim breaks a word across lines' +
			(bareBroken.length ? ' — ' + bareBroken.join(', ') : ''));
		checksGeometry(name + ' no-JS', before, false);
		await plain.close();

		// ---- hydrated ----
		const page = await browser.newPage({ viewport: { width: 1440, height: 950 } });
		const errors = [];
		page.on('pageerror', e => errors.push('pageerror: ' + e.message));
		page.on('console', m => { if (m.type() === 'error') { errors.push('console: ' + m.text()); } });
		await page.goto(SITE, { waitUntil: 'load' });
		await page.waitForFunction(() => document.querySelector('.argmap[data-hydrated]'), { timeout: 8000 });
		await page.waitForTimeout(600);
		const g = await page.evaluate(probe);
		ok(g.hydrated && g.abs, name + ': hydration flips the map to the measured layout');
		ok(!g.stemShown, name + ': the fallback stem hides once the curve is drawn');
		ok(g.paths.length === 2, name + ': a connector for the reason and one for the objection');
		ok(/^M[\d.]+,[\d.]+ L[\d.]+,[\d.]+$/.test(g.paths[0]),
			name + ': a plumb drop is drawn as a straight line, not a vestigial S — ' + g.paths[0]);
		ok(g.bracketRadius > 3, name + ': a reason\'s bracket is rounded');
		checksGeometry(name, g, true);
		ok(g.scroller.mapW >= 0.97 * g.scroller.clientW, `${name}: the map fills its column as the page opens (${g.scroller.mapW} of ${g.scroller.clientW}px)`);
		ok(g.mupHref === '/maps/enhancement-technology.mup',
			name + ': Download it points at the deployed file — ' + g.mupHref);
		ok(g.appHref === '/app/?src=%2Fmaps%2Fenhancement-technology.mup',
			name + ': Open this map in the editor hands the map to the app — ' + g.appHref);

		// ---- keyboard: one tab stop, arrows move selection ----
		ok(g.tabStops === 1, name + ': the whole figure is a single tab stop');
		await page.evaluate(() => document.querySelector('.am-claim[data-num="1.1"]').focus());
		await page.keyboard.press('ArrowDown');
		let sel = await page.evaluate(() => ({
			focus: document.activeElement.dataset.num,
			active: document.querySelector('.argmap').getAttribute('aria-activedescendant'),
			selected: [...document.querySelectorAll('.am-claim')]
				.filter(c => c.getAttribute('aria-selected') === 'true').map(c => c.dataset.num)
		}));
		ok(sel.focus === '2.1' && sel.selected.join() === '2.1' && /2\.1$/.test(sel.active),
			name + ': Down enters the reason and moves selection with focus');
		await page.keyboard.press('ArrowRight');
		ok(await page.evaluate(() => document.activeElement.dataset.num) === '2.2',
			name + ': Right moves to the co-premise');
		await page.keyboard.press('ArrowUp');
		ok(await page.evaluate(() => document.activeElement.dataset.num) === '1.1',
			name + ': Up returns to the conclusion');
		await page.keyboard.press('Escape');
		sel = await page.evaluate(() => ({
			selected: document.querySelectorAll('.am-claim.is-selected').length,
			active: document.querySelector('.argmap').getAttribute('aria-activedescendant')
		}));
		ok(sel.selected === 0 && sel.active === null, name + ': Escape clears the selection');

		// ---- every bracket kind, told apart by shape alone ----
		// (docs/accessibility.md exception 1: rounded reason, square objection,
		// flat neutral bar — so colour is never the only cue)
		const { render } = await import('../figures/lib/render.js');
		const kinds = render({
			id: 'kinds',
			root: {
				text: 'Torture is always wrong.',
				groups: [
					{ type: 'supporting',
						claims: [{ text: 'It treats a person as a mere means.' },
							{ text: 'Treating a person as a mere means is wrong.', implicit: true }],
						inferenceObjections: [{ claims: [{ text: 'Some means-treatment is consented to.' }] }] },
					{ type: 'opposing', claims: [{ text: 'A ticking-bomb case could justify it.' }] },
					{ type: 'neutral', claims: [{ text: 'Is torture ever justified?' }] }
				]
			},
			options: { claimMaxCh: 20 }
		}, {});
		const shapes = await page.evaluate(async html => {
			const fig = document.createElement('figure');
			fig.className = 'fig';
			fig.id = 'fig-kinds';
			fig.innerHTML = '<div class="fig-canvas"><div class="fig-scroller">' + html + '</div></div>';
			document.querySelector('main').appendChild(fig);
			const mod = await import('/site/js/argmap.js');
			mod.init(fig);
			await new Promise(r => requestAnimationFrame(r));
			const read = b => {
				const cs = getComputedStyle(b);
				return {
					kind: b.parentElement.getAttribute('data-group-type'),
					radius: Math.round(parseFloat(cs.borderTopLeftRadius)),
					arms: parseFloat(cs.borderLeftWidth),
					h: Math.round(b.getBoundingClientRect().height),
					colour: cs.borderTopColor
				};
			};
			const brackets = [...fig.querySelectorAll('.am-bracket')]
				.map(read).filter(b => b.h > 0);
			return {
				brackets: brackets,
				ioBars: fig.querySelectorAll('.am-io-bar').length,
				implicit: getComputedStyle(fig.querySelector('.am-implicit')).borderTopStyle,
				paths: fig.querySelectorAll('.am-links path').length,
				nums: [...fig.querySelectorAll('.am-claim')].map(c => c.dataset.num).join()
			};
		}, kinds);
		const kind = k => shapes.brackets.filter(b => b.kind === k)[0];
		ok(kind('supporting') && kind('supporting').radius > 3 && kind('supporting').arms > 0,
			name + ' kinds: a reason\'s bracket is rounded with descending arms');
		ok(kind('opposing') && kind('opposing').radius === 0 && kind('opposing').arms > 0,
			name + ' kinds: an objection\'s bracket is square');
		ok(kind('neutral') && kind('neutral').radius === 0 && kind('neutral').arms === 0 &&
			kind('neutral').h <= 4,
			name + ' kinds: the neutral connector\'s bracket is a bare flat bar');
		ok(new Set(shapes.brackets.map(b => b.colour)).size === 3,
			name + ' kinds: and the three still differ in colour too');
		ok(shapes.ioBars === 1, name + ' kinds: the objection to the inference draws its own bar');
		ok(shapes.implicit === 'dashed', name + ' kinds: an implicit claim is dashed');
		ok(shapes.nums === '1.1,2.1,2.2,2.3,2.4,2.5',
			name + ' kinds: inference-objection claims number beside the bracket\'s own — ' + shapes.nums);
		ok(shapes.paths === 3, name + ' kinds: one connector per top-level group');

		// ---- the passage and the map point at each other ----
		const lit = () => page.evaluate(() => ({
			words: [...document.querySelectorAll('.passage .is-lit')].map(w => w.dataset.claim).join(),
			claims: [...document.querySelectorAll('.am-claim.is-pointed')].map(c => c.dataset.num).join()
		}));
		await page.hover('.passage [data-claim="2.1"]');
		let both = await lit();
		ok(both.words === '2.1' && both.claims === '2.1',
			name + ' passage: pointing at the words outlines their claim — ' + JSON.stringify(both));
		await page.hover('.am-claim[data-num="3.1"]');
		both = await lit();
		ok(both.words === '3.1' && both.claims === '3.1',
			name + ' passage: pointing at a claim lights up its words — ' + JSON.stringify(both));
		await page.mouse.move(2, 2);
		both = await lit();
		ok(both.words === '' && both.claims === '', name + ' passage: and both go out again');
		ok(await page.evaluate(() => [...document.querySelectorAll('#fig-enhancement .am-claim')]
			.every(c => document.querySelectorAll(`.passage [data-claim="${c.dataset.num}"]`).length === 1 &&
				!!c.dataset.implicit === document.querySelector(`.passage [data-claim="${c.dataset.num}"]`).classList.contains('unsaid'))),
			name + ' passage: every claim has its place in the words, and only the implicit ones have no words');

		// ---- the steps: the map as it stands after each key ----
		const stage = () => page.evaluate(() => {
			const map = document.querySelector('.argmap'), box = map.getBoundingClientRect();
			const shown = [...map.querySelectorAll('.am-claim')].filter(c => c.offsetWidth);
			return {
				shown: shown.map(c => c.dataset.num).join(),
				dashed: shown.filter(c => getComputedStyle(c).borderTopStyle === 'dashed').map(c => c.dataset.num).join(),
				selected: [...map.querySelectorAll('.is-selected')].map(c => c.dataset.num).join(),
				paths: map.querySelectorAll('.am-links path').length,
				inside: shown.every(c => {
					const b = c.getBoundingClientRect();
					return b.left >= box.left && b.right <= box.right;
				}),
				root: Math.round(map.querySelector('.am-claim').getBoundingClientRect().left - box.left),
				h: Math.round(box.height)
			};
		});
		const whole = await stage();
		const want = [
			['1.1', '', '1.1', 0], ['1.1,2.1', '', '2.1', 1], ['1.1,2.1,2.2', '', '2.2', 1],
			['1.1,2.1,2.2', '2.2', '2.2', 1], ['1.1,2.1,3.1,2.2', '2.2', '3.1', 2],
			['1.1,2.1,3.1,3.2,2.2', '3.2,2.2', '3.2', 2]
		];
		await page.focus('#step-1');
		await page.keyboard.press('Space');
		for (let i = 0; i < want.length; i += 1) {
			if (i) { await page.keyboard.press('ArrowDown'); }
			await page.waitForTimeout(450);
			const at = await stage();
			ok([at.shown, at.dashed, at.selected, at.paths].join('|') === want[i].join('|'),
				`${name} step ${i + 1}: shows ${at.shown}, dashed ${at.dashed || 'none'}, selects ${at.selected}`);
			ok(at.inside && at.root === whole.root && at.h === whole.h,
				`${name} step ${i + 1}: the conclusion stays put and nothing leaves the map`);
		}
		await page.reload({ waitUntil: 'load' });
		await page.waitForFunction(() => document.querySelector('.argmap[data-hydrated]'), { timeout: 8000 });

		// ---- no claim box ever splits a word ----
		const broken = await page.evaluate(brokenWords);
		ok(broken.length === 0,
			name + ': no claim breaks a word across lines' +
				(broken.length ? ' — ' + broken.join(', ') : ''));

		// ---- at every width ----
		// every level's claims take the same number of lines and stand at one
		// height (never stacked), and the map needs no scrolling
		for (const width of [320, 360, 375, 390, 402, 430, 574, 768, 900, 1000, 1100, 1212, 1440, 1920]) {
			await page.setViewportSize({ width: width, height: 800 });
			await page.waitForTimeout(350);
			const at = await page.evaluate(() => {
				const levels = {};
				document.querySelectorAll('.am-claim').forEach(c => {
					const text = c.querySelector('.am-text');
					(levels[c.dataset.num[0]] = levels[c.dataset.num[0]] || []).push({
						lines: Math.round(text.offsetHeight / parseFloat(getComputedStyle(text).lineHeight)),
						top: Math.round(c.getBoundingClientRect().top)
					});
				});
				const s = document.querySelector('.fig-scroller');
				const h1 = document.querySelector('h1'), r = document.createRange();
				r.setStart(h1.firstChild, 0);
				r.setEnd(h1.firstChild, h1.firstChild.length - 1);
				const words = r.getBoundingClientRect(), row = h1.parentElement.getBoundingClientRect();
				return {
					even: Object.values(levels).every(l => l.every(c => c.lines === l[0].lines)),
					level: Object.values(levels).every(l => l.every(c => c.top === l[0].top)),
					lines: Object.values(levels).map(l => l.map(c => c.lines).join('/')).join(' '),
					scrolls: s.scrollWidth > s.clientWidth + 1,
					fills: Math.round(100 * document.querySelector('.argmap').offsetWidth / s.clientWidth),
					page: document.documentElement.scrollWidth > window.innerWidth,
					headline: Math.round(1000 * (row.right - words.right) / row.width) / 10,
					headlineLines: Math.round(words.height / parseFloat(getComputedStyle(h1).lineHeight))
				};
			});
			ok(at.even && at.level, `${name} ${width}px: each level's boxes are even and side by side — lines ${at.lines}`);
			ok(!at.scrolls && !at.page, `${name} ${width}px: neither the map nor the page scrolls sideways`);
			if (width >= 1000 || width < 480) {
				ok(at.fills >= 97, `${name} ${width}px: the map fills its column (${at.fills}%)`);
			}
			// Linux Chrome rounds the advance of each letter, hence the 3%
			if (width >= 880) {
				ok(at.headlineLines === 1 && at.headline > -0.5 && at.headline < 3,
					`${name} ${width}px: the headline is one line that fills the page (${at.headline}% short)`);
			}
		}
		// ---- WCAG 1.4.12: a reader's own text spacing, set after the map is drawn ----
		await page.setViewportSize({ width: 1212, height: 800 });
		await page.addStyleTag({ content: '* { line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important; }' });
		await page.waitForTimeout(500);
		const spaced = await page.evaluate(() => {
			const at = q => document.querySelector('.argmap ' + q).getBoundingClientRect();
			const claim = n => at(`[data-num="${n}"]`);
			return {
				clear: at('.am-supporting > .am-bracket').top > claim('1.1').bottom + 8 &&
					at('.am-opposing > .am-bracket').top > claim('2.1').bottom + 8,
				page: document.documentElement.scrollWidth <= window.innerWidth
			};
		});
		ok(spaced.clear && spaced.page, name + ' text spacing: the map is drawn again to fit it, and the page does not scroll sideways');

		const narrowBroken = await page.evaluate(brokenWords);
		ok(narrowBroken.length === 0, name + ': still no word broken across lines' +
			(narrowBroken.length ? ' — ' + narrowBroken.join(', ') : ''));

		if (errors.length) { ok(false, name + ': no console errors — ' + errors.join(' | ')); }
		else { ok(true, name + ': no console errors'); }
		await page.close();

		// ---- reduced motion ----
		const still = await browser.newContext({ viewport: { width: 1440, height: 950 }, reducedMotion: 'reduce' });
		const rm = await still.newPage();
		await rm.goto(SITE, { waitUntil: 'load' });
		await rm.waitForFunction(() => document.querySelector('.argmap[data-hydrated]'), { timeout: 8000 });
		ok(await rm.evaluate(() => {
			const step = document.querySelector('#step-3');
			step.click();
			const at = () => [...document.querySelectorAll('.am-claim')].map(c => c.style.left + c.style.opacity).join();
			const first = at();
			return new Promise(done => setTimeout(() => done(first === at() && !/0\.\d/.test(first)), 150));
		}), name + ' reduced motion: a step shows its map at once');
		await still.close();

		// ---- colour scheme: follows the system, live; print is always light ----
		const schemeCtx = await browser.newContext({ viewport: { width: 1440, height: 950 }, colorScheme: 'light', reducedMotion: 'reduce' });
		const sp = await schemeCtx.newPage();
		await sp.goto(SITE, { waitUntil: 'load' });
		await sp.waitForFunction(() => document.querySelector('.argmap[data-hydrated]'), { timeout: 8000 });
		const colours = () => sp.evaluate(() => ({
			page: getComputedStyle(document.body).backgroundColor,
			paper: getComputedStyle(document.querySelector('.am-claim')).backgroundColor,
			link: getComputedStyle(document.querySelector('.am-links path')).stroke
		}));
		const light = await colours();
		ok(light.page === 'rgb(255, 255, 255)' &&
			light.paper === 'rgb(255, 255, 255)' && light.link === 'rgb(51, 153, 102)',
			name + ' scheme: light is the white canvas of the editor and the authentic light map — ' + JSON.stringify(light));
		await sp.emulateMedia({ colorScheme: 'dark' });
		const dark = await colours();
		ok(dark.page === 'rgb(27, 29, 32)' &&
			dark.paper === 'rgb(38, 41, 45)' && dark.link === 'rgb(63, 179, 119)',
			name + ' scheme: switching the system to dark recolours the page and the drawn connector without a reload — ' +
				JSON.stringify(dark));
		await sp.emulateMedia({ media: 'print', colorScheme: 'dark' });
		const printed = await colours();
		ok(printed.paper === 'rgb(255, 255, 255)' && printed.link === 'rgb(51, 153, 102)',
			name + ' scheme: print takes the light map even when the system prefers dark — ' + JSON.stringify(printed));
		await schemeCtx.close();

		await browser.close();
	}

	// ---- axe: every site page stays AA-clean in both schemes (WebKit) ----
	{
		const browser = await webkit.launch();
		const violations = r => r.violations.map(v => v.id + '(' + v.nodes.length + ')').join(', ');
		for (const scheme of ['light', 'dark']) {
			const ctx = await browser.newContext({ viewport: { width: 1440, height: 950 }, reducedMotion: 'reduce', colorScheme: scheme });
			const page = await ctx.newPage();
			for (const legal of ['privacy', 'terms', 'accessibility']) {
				await page.goto(BASE + '/site/' + legal + '.html', { waitUntil: 'load' });
				await page.setViewportSize({ width: 320, height: 700 });
				ok(await page.evaluate(() => document.documentElement.scrollWidth <= 320),
					`${legal} reflows at 320px without horizontal scrolling (${scheme})`);
				await page.setViewportSize({ width: 1440, height: 950 });
				await page.evaluate(axeSource);
				const r = await page.evaluate(o => window.axe.run(document, o), AXE_OPTS);
				ok(r.violations.length === 0, `axe clean (${scheme}): ${legal} — ` + violations(r));
			}
			await page.goto(SITE, { waitUntil: 'load' });
			await page.waitForFunction(() => document.querySelector('.argmap[data-hydrated]'), { timeout: 8000 });
			ok(await page.evaluate(() => Array.from(document.querySelectorAll('svg'))
				.every(svg => svg.closest('[aria-hidden="true"]'))),
			`every SVG on the landing page is decorative and hidden (${scheme})`);
			ok(await page.evaluate(() => document.querySelector('#fig-enhancement .argmap').getAttribute('aria-label') === 'Argument map'),
				`the map's tree is named "Argument map" (${scheme})`);
			await page.evaluate(axeSource);
			let r = await page.evaluate(o => window.axe.run(document, o), AXE_OPTS);
			ok(r.violations.length === 0, `axe clean (${scheme}): landing page — ` + violations(r));
			// and part-way through the steps, with a claim selected and its words lit
			await page.evaluate(() => document.querySelector('#step-5').click());
			r = await page.evaluate(o => window.axe.run(document, o), AXE_OPTS);
			ok(r.violations.length === 0, `axe clean (${scheme}): landing page, step 5 — ` + violations(r));
			await ctx.close();
		}
		await browser.close();
	}

	// ---- the .mup the caption offers really opens in Because ----
	{
		const browser = await webkit.launch();
		const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
		const errors = [];
		page.on('pageerror', e => errors.push(e.message));
		await page.goto(BASE + '/app/index.html');
		await page.evaluate(() => localStorage.setItem('because.intro.dismissed', '1'));
		// the deployed href is /maps/…; served from the repo root it lives under site/
		await page.goto(BASE + '/app/index.html?src=/site/maps/enhancement-technology.mup');
		await page.waitForSelector('.mapjs-node', { timeout: 8000 });
		await page.waitForTimeout(500);
		const loaded = await page.evaluate(() => ({
			texts: [...document.querySelectorAll('.mapjs-node')]
				.map(n => n.textContent.replace(/\s+/g, ' ').trim()).filter(Boolean),
			title: document.title
		}));
		ok(['should not pursue enhancement', 'goes beyond the purpose', 'serve the purposes', 'do not go beyond', 'are enhancement technologies']
			.every(words => loaded.texts.some(t => t.includes(words))),
			'the generated .mup opens in the editor with all five claims');
		ok(errors.length === 0, 'the editor loads it without errors — ' + errors.join(' | '));

		// ---- and the page's six steps, pressed in the editor, draw that map ----
		const outline = () => page.evaluate(() => {
			const kids = i => Object.keys(i.ideas || {}).sort((a, b) => a - b).map(k => i.ideas[k]);
			const line = (i, depth) => '  '.repeat(depth) + ((i.attr && i.attr.group) || i.title) +
				(i.attr && (i.attr.styleNames || []).includes('attr_implicit_claim') ? ' (implicit)' : '') + '\n' +
				kids(i).map(k => line(k, depth + 1)).join('');
			return kids(window.__because.engine.mapModel.getIdea()).map(i => line(i, 0)).join('');
		});
		const drawn = await outline();
		const text = part => loaded.texts.find(t => t.includes(part)).replace(/^\d\.\d\s*|\s*\d\.\d$/g, '');
		await page.evaluate(() => localStorage.clear());
		await page.evaluate(() => localStorage.setItem('because.intro.dismissed', '1'));
		await page.goto(BASE + '/app/index.html');
		await page.waitForSelector('.mapjs-node', { timeout: 8000 });
		await page.waitForTimeout(800);
		const press = async keys => { for (const k of keys) { await page.keyboard.press(k); await page.waitForTimeout(150); } };
		const type = async part => { await page.keyboard.type(text(part)); await press(['Enter']); };
		await press(['Space']); await type('should not pursue enhancement');
		await press(['Enter']); await type('goes beyond the purpose');
		await press(['Tab']); await type('serve the purposes');
		await press(['t', 'ArrowLeft', 'Alt+o']); await type('do not go beyond');
		await press(['Tab']); await type('are enhancement technologies');
		await press(['t']);
		const built = await outline();
		ok(built === drawn, 'the keys that the page lists draw the page\'s map in the editor' +
			(built === drawn ? '' : ' —\n' + built + '\nnot\n' + drawn));
		await browser.close();
	}

	console.log(failures === 0 ? 'ALL PASS' : failures + ' FAILURES');
	process.exit(failures === 0 ? 0 : 1);
})();
