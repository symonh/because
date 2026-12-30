/*
 * Gives every script and stylesheet in the staged site a second address that
 * holds a hash of its contents, and points the pages at those, so that a
 * browser can keep each file for a year and still get a new one with the
 * deploy that changes it. deploy.sh runs it on deploy/.
 *
 *   node hash-assets.mjs deploy
 *
 * The modules import each other by plain relative paths, which an import map in
 * each page that loads them sends to the hashed addresses. The plain addresses
 * stay, for browsers without import maps.
 */
import { createHash } from 'node:crypto';
import { copyFileSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const root = process.argv[2];
if (!root) { throw new Error('usage: node hash-assets.mjs <staged site>'); }

/** The files to hash and the pages that load them, by the directory both are in. */
const PARTS = [
	{ dir: '.', assets: ['css', 'js'], pages: readdirSync(root).filter(f => f.endsWith('.html')) },
	{ dir: 'app', assets: ['css', 'js', '.'], pages: ['index.html'] }
];

for (const { dir, assets, pages } of PARTS) {
	const hashed = new Map();
	for (const sub of assets) {
		for (const file of readdirSync(path.join(root, dir, sub)).filter(f => /\.(js|css)$/.test(f))) {
			const from = path.join(root, dir, sub, file),
				hash = createHash('sha256').update(readFileSync(from)).digest('hex').slice(0, 10),
				name = file.replace(/\.(js|css)$/, `.${hash}.$1`);
			copyFileSync(from, path.join(root, dir, sub, name));
			hashed.set(path.posix.join(sub, file), path.posix.join(sub, name));
		}
	}
	for (const page of pages) {
		const at = path.join(root, dir, page);
		let html = readFileSync(at, 'utf8').replace(/(<(?:script|link)\b[^>]*\b(?:src|href)=")([^":]+\.(?:js|css))"/g, (tag, lead, address) => {
			if (!hashed.has(address)) { throw new Error(`${dir}/${page} loads ${address}, which is not in the staged site`); }
			return `${lead}${hashed.get(address)}"`;
		});
		if (/<script\b[^>]*\btype="module"[^>]*\bsrc=/.test(html)) {
			const imports = Object.fromEntries([...hashed].filter(([plain]) => plain.startsWith('js/')).map(([plain, name]) => ['./' + plain, './' + name])),
				map = `<script type="importmap">${JSON.stringify({ imports })}</script>\n`;
			// an import map has to come before the first module
			const mapped = html.replace('</head>', map + '</head>');
			if (mapped === html) { throw new Error(`${dir}/${page} has no </head>`); }
			html = mapped;
		}
		writeFileSync(at, html);
	}
}
