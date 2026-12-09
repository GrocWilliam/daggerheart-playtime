// Reads repository documents as text: Markdown ## headings, sections, tables, links, backticked names, git changes.
// No expected values here.
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = fileURLToPath(new URL('../../../', import.meta.url));

/** Text of a file under the repository root. */
export const readRepoFile = (rel) => readFileSync(join(ROOT, rel), 'utf8');

/** Exact text of every `## ` heading, in file order. */
export const h2Headings = (md) => md.split('\n').map((l) => l.match(/^## (.+?)\s*$/)?.[1]).filter(Boolean);

/** Trimmed body of the `## title` section (up to the next `## `); '' when the heading is missing. */
export const section = (md, title) => {
	const lines = md.split('\n');
	const start = lines.findIndex((l) => l.trim() === `## ${title}`);
	if (start < 0) return '';
	let end = lines.findIndex((l, i) => i > start && /^## /.test(l));
	if (end < 0) end = lines.length;
	return lines.slice(start + 1, end).join('\n').trim();
};

/** Items of a section: `### ` headings, bullets and numbered lines. */
export const sectionItems = (body) => body.split('\n').filter((l) => /^(###\s|[-*]\s|\d+\.\s)/.test(l));

/** Rows of the Markdown table under the exact header line, each an array of trimmed cells (header and separator excluded). */
export const tableRows = (md, header) => {
	const lines = md.split('\n');
	const h = lines.findIndex((l) => l.trim() === header);
	if (h < 0) return [];
	const rows = [];
	for (let i = h + 2; i < lines.length && lines[i].trim().startsWith('|'); i++) {
		rows.push(lines[i].trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim()));
	}
	return rows;
};

/** The row whose first cell is the variable `name` (with or without backticks). */
export const variableRow = (rows, name) => rows.find((cells) => cells[0]?.replace(/`/g, '') === name);

/** True when `name` appears as a backticked token, optionally `$`-prefixed or followed by `=value`. */
export const backticked = (md, name) => new RegExp('`\\$?' + name + '(`|=)').test(md);

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');

/** True when the Markdown links to `target` (a repo-relative path, optionally `./`-prefixed, with an optional #anchor). */
export const linksTo = (md, target) => new RegExp('\\]\\((\\./)?' + escapeRe(target) + '(#[^)]*)?\\)').test(md);

const git = (args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();

/**
 * Commit this branch was cut from, when no `base` ref exists in the checkout (CI clones only the
 * story branch): the parent of the newest first-parent commit that adds a file under tests/acceptance,
 * i.e. the story's own tester commit.
 */
const branchBase = () => {
	const adder = git(['log', '-1', '--first-parent', '--diff-filter=A', '--format=%H', '--', 'tests/acceptance']);
	if (!adder) throw new Error('no commit adds tests/acceptance: cannot find the branch base');
	try {
		return git(['rev-parse', '--verify', '--quiet', `${adder}^`]);
	} catch {
		throw new Error(`the branch base of ${adder} is not in this checkout (shallow clone): the footprint check needs full history (fetch-depth: 0) or a main ref`);
	}
};

/** Paths changed on this branch against `base` (falls back to origin/<base>, then to the branch base). */
export const changedFiles = (base = 'main') => {
	for (const ref of [base, `origin/${base}`]) {
		try {
			return git(['diff', '--name-only', ref]).split('\n').filter(Boolean);
		} catch {
			// try the next ref
		}
	}
	return git(['diff', '--name-only', branchBase()]).split('\n').filter(Boolean);
};
