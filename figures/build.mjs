#!/usr/bin/env node
/*
 * figures/build.mjs — pre-render the landing page's argument-map figures.
 *
 *   node figures/build.mjs           rebuild site/index.html + site/maps/*.mup
 *   node figures/build.mjs --check   fail if either is stale (the test gate)
 *
 * Why a build step for a site that has none: a figure must be right with
 * JavaScript switched off and must not shift when the script does land, so the
 * markup has to be IN the HTML. Rendering it here and committing the output
 * keeps deploy.sh untouched — it still just rsyncs site/ — while the figure's
 * source of truth stays the map JSON, not hand-written divs.
 *
 * Each figure named in FIGURES is written into site/index.html between
 *   <!-- argmap:<id> -->  …  <!-- /argmap:<id> -->
 * and its .mup is written to site/maps/<id>.mup, which the caption bar offers
 * for download and hands to the editor through ?src=.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { render } from './lib/render.js';
import { describe } from './lib/describe.js';
import { toMup } from './lib/mup.js';
import { smartquotes } from './lib/smartquotes.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(HERE, '..');
const MAPS_SRC = path.join(HERE, 'maps');
const MUP_OUT = path.join(ROOT, 'site', 'maps');

/* Where the .mup files live once site/ is rsynced to the deploy root. Like the
 * page's other links (/app/, /privacy) these are root-absolute, so they are
 * correct on app.philmaps.com; a local server rooted at the repo instead of at
 * site/ will 404 them, which is what test/site-e2e.js accounts for. */
const MUP_HREF = '/maps';
const APP_HREF = '/app/';

/* One entry per place a map is drawn. The landing page's has a caption and a
 * .mup to take away; a 'card' is the map alone, for the social card, which is a
 * screenshot and has nothing to click. Both draw one map, so the card cannot
 * drift from the page. */
const FIGURES = [
	{
		id: 'enhancement',
		page: 'site/index.html',
		caption: 'The reason the author rejects, with the author\'s objection attached to Claim 2.1.'
	},
	{ id: 'enhancement', page: 'docs/og-card.html', kind: 'card' }
];

const ESCAPE = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ESCAPE[c]);

function readMap(id) {
	const file = path.join(MAPS_SRC, id + '.json');
	const json = JSON.parse(fs.readFileSync(file, 'utf8'));
	if (json.id !== id) {
		throw new Error('figures/maps/' + id + '.json declares id "' + json.id + '"');
	}
	return json;
}

/* The file the reader gets is named the way the figure says it is: a map whose
 * title is already a file name keeps it, so the title bar, the download and the
 * name the editor shows all agree. */
function mupName(fig, mapJson) {
	return /\.mup$/i.test(mapJson.title || '') ? mapJson.title : fig.id + '.mup';
}

/* The map in its scroller with a hidden text alternative and, on the page, the
 * caption and the two ways to take the map away. */
function figureHtml(fig, mapJson) {
	const figId = 'fig-' + fig.id;
	const descId = figId + '-desc';
	const mupHref = MUP_HREF + '/' + encodeURIComponent(mupName(fig, mapJson));
	const caption = fig.kind === 'card' ? '' :
		'<figcaption>' +
			'<p>' + esc(smartquotes(fig.caption)) + '</p>' +
			'<p><a href="' + APP_HREF + '?src=' + encodeURIComponent(mupHref) + '">Open this map in the editor</a> ' +
				'<a href="' + mupHref + '" download>Download it</a></p>' +
		'</figcaption>';

	return '<figure class="fig" id="' + figId + '">' +
			'<div class="fig-canvas" data-argmap="' + esc(fig.id) + '">' +
				'<div class="fig-scroller">' +
					render(mapJson, { descId: descId }) +
				'</div>' +
				'<p class="visually-hidden" id="' + descId + '">' +
					esc(describe(mapJson)) +
				'</p>' +
			'</div>' +
			caption +
		'</figure>';
}

/* Replace the marked region, preserving the marker line's own indentation. */
function inject(html, id, block) {
	const open = '<!-- argmap:' + id + ' -->';
	const close = '<!-- /argmap:' + id + ' -->';
	const re = new RegExp('([ \\t]*)' + open + '[\\s\\S]*?' + close);
	if (!re.test(html)) {
		throw new Error('no ' + open + ' … ' + close + ' markers to fill');
	}
	return html.replace(re, (m, indent) =>
		indent + open + '\n' + indent + block + '\n' + indent + close);
}

const check = process.argv.includes('--check');
const stale = [];

function put(file, content) {
	const abs = path.join(ROOT, file);
	const had = fs.existsSync(abs) ? fs.readFileSync(abs, 'utf8') : null;
	if (had === content) { return; }
	if (check) { stale.push(file); return; }
	fs.mkdirSync(path.dirname(abs), { recursive: true });
	fs.writeFileSync(abs, content);
	console.log((had === null ? 'created ' : 'updated ') + file);
}

const pages = new Map();
const wanted = new Set();
fs.mkdirSync(MUP_OUT, { recursive: true });

for (const fig of FIGURES) {
	const mapJson = readMap(fig.id);
	if (!pages.has(fig.page)) {
		pages.set(fig.page, fs.readFileSync(path.join(ROOT, fig.page), 'utf8'));
	}
	pages.set(fig.page, inject(pages.get(fig.page), fig.id, figureHtml(fig, mapJson)));
	// only the page offers a download
	if (fig.kind) { continue; }
	const name = mupName(fig, mapJson);
	wanted.add(name);
	put(path.join('site', 'maps', name), JSON.stringify(toMup(mapJson)) + '\n');
}
for (const [file, html] of pages) { put(file, html); }

// A renamed or retired figure must not leave a .mup behind for the deploy to
// ship as a download nothing links to.
for (const name of fs.readdirSync(MUP_OUT)) {
	if (!/\.mup$/i.test(name) || wanted.has(name)) { continue; }
	if (check) { stale.push('site/maps/' + name + ' (orphaned)'); continue; }
	fs.unlinkSync(path.join(MUP_OUT, name));
	console.log('removed site/maps/' + name);
}

if (check && stale.length) {
	console.error('stale, rerun `node figures/build.mjs`:\n  ' + stale.join('\n  '));
	process.exit(1);
}
if (!check && !pages.size) { console.log('nothing to do'); }
