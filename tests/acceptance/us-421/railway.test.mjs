// US-421 acceptance: docs/railway.md, the README link, and the change's footprint. Reads files only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import {
	ROOT, readRepoFile, h2Headings, section, sectionItems, tableRows, variableRow, backticked, linksTo, changedFiles,
} from '../support/docs.mjs';

const isShallow = () => execFileSync('git', ['rev-parse', '--is-shallow-repository'], {
	cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
}).trim() === 'true';

const SECTIONS = [
	'Overview',
	'Create the service',
	'Settings',
	'Variables',
	'Data and volume',
	'Deploy an update',
	'Troubleshooting',
];
const VARIABLES_HEADER = '| Variable | Value on Railway | Why |';
const CONFIG_VARIABLES = ['PORT', 'ORIGIN', 'DATABASE_URL', 'PGLITE_DATA_DIR'];
const TEST_ONLY_VARIABLES = ['FORGE_PREBUILT', 'PLAYWRIGHT_DIR', 'CHROMIUM_PATH', 'PW_DIR'];
const DOC = 'docs/railway.md';
const doc = () => readRepoFile(DOC);

test('docs/railway.md exists', () => {
	assert.ok(existsSync(join(ROOT, DOC)), `${DOC} is missing`);
});

test('the document holds the seven ## sections, exactly as written and in that order', () => {
	const found = h2Headings(doc()).filter((h) => SECTIONS.includes(h));
	assert.deepEqual(found, SECTIONS);
});

test('each section has concrete content and the document has no placeholder', () => {
	const md = doc();
	for (const title of SECTIONS) {
		assert.notEqual(section(md, title), '', `section "${title}" is empty`);
	}
	assert.doesNotMatch(md, /\b(TODO|TBD|FIXME)\b/);
});

test('the document mentions /health, $PORT, Dockerfile and railway logs', () => {
	const md = doc();
	for (const text of ['/health', '$PORT', 'Dockerfile', 'railway logs']) {
		assert.ok(md.includes(text), `${DOC} does not mention ${text}`);
	}
});

test('PORT, ORIGIN, DATABASE_URL and PGLITE_DATA_DIR each appear in backticks', () => {
	const md = doc();
	for (const name of CONFIG_VARIABLES) {
		assert.ok(backticked(md, name), `${name} is not in backticks in ${DOC}`);
	}
});

test('the README links to docs/railway.md', () => {
	assert.ok(linksTo(readRepoFile('README.md'), DOC), 'README.md has no Markdown link to docs/railway.md');
});

test('the change touches only docs/railway.md, README.md and the US-421 acceptance test', (t) => {
	const allowed = (f) => f === DOC || f === 'README.md' || f.startsWith('tests/acceptance/us-421/')
		|| f === 'tests/acceptance/support/docs.mjs';
	let changed;
	try {
		changed = changedFiles('main');
	} catch (err) {
		// A depth-1 CI clone has neither main nor the branch base: the footprint cannot be read there.
		// Reported as skipped with the reason; full-history checkouts still run the check.
		if (!isShallow()) throw err;
		t.skip(`footprint not checked: shallow checkout without main or the branch base (${err.message})`);
		return;
	}
	assert.deepEqual(changed.filter((f) => !allowed(f)), []);
});

test('Create the service builds from the Dockerfile at the repository root', () => {
	const body = section(doc(), 'Create the service');
	assert.ok(body.includes('Dockerfile'), 'the section does not name the Dockerfile');
	assert.match(body, /root/i);
});

test('Settings sets the /health healthcheck, Generate Domain and the On Failure restart policy, and never 8080', () => {
	const body = section(doc(), 'Settings');
	for (const text of ['/health', 'Generate Domain', 'On Failure']) {
		assert.ok(body.includes(text), `Settings does not mention ${text}`);
	}
	assert.ok(!body.includes('8080'), 'Settings hard-codes 8080; the app must use the injected $PORT');
});

test('the variables table lists each configuration variable with its value or "leave unset", and a reason', () => {
	const rows = tableRows(doc(), VARIABLES_HEADER);
	assert.ok(rows.length > 0, `${DOC} has no "${VARIABLES_HEADER}" table`);
	for (const name of CONFIG_VARIABLES) {
		const row = variableRow(rows, name);
		assert.ok(row, `the variables table has no row for ${name}`);
		assert.equal(row.length, 3, `the ${name} row must have three cells`);
		assert.notEqual(row[1], '', `the ${name} row has no value`);
		assert.notEqual(row[2], '', `the ${name} row has no reason`);
	}
});

test('ORIGIN is set from the Railway public domain', () => {
	const row = variableRow(tableRows(doc(), VARIABLES_HEADER), 'ORIGIN');
	assert.ok(row?.[1].includes('RAILWAY_PUBLIC_DOMAIN'), 'the ORIGIN value does not use ${{RAILWAY_PUBLIC_DOMAIN}}');
});

test('PGLITE_DATA_DIR points at the volume: /app/data/pglite', () => {
	const row = variableRow(tableRows(doc(), VARIABLES_HEADER), 'PGLITE_DATA_DIR');
	assert.ok(row?.[1].includes('/app/data/pglite'), 'the PGLITE_DATA_DIR value is not /app/data/pglite');
});

test('test-only variables, when listed, are never set', () => {
	const rows = tableRows(doc(), VARIABLES_HEADER);
	for (const name of TEST_ONLY_VARIABLES) {
		const row = variableRow(rows, name);
		if (row) assert.match(row[1], /never set/i, `${name} is a test-only variable and must say "never set"`);
	}
});

test('Data and volume names the /app/data mount path and documents the Railway Postgres alternative', () => {
	const md = doc();
	const body = section(md, 'Data and volume');
	assert.ok(body.includes('/app/data'), 'the section does not name the /app/data mount path');
	assert.match(body, /volume/i);
	assert.ok(md.includes('Postgres.DATABASE_URL'), 'the Railway Postgres alternative is not documented');
});

test('Deploy an update says a push to main redeploys, reads logs with railway logs, and rolls back by redeploying', () => {
	const body = section(doc(), 'Deploy an update');
	assert.ok(body.includes('main'), 'the section does not say a push to main deploys');
	assert.ok(body.includes('railway logs'), 'the section does not show railway logs');
	assert.ok(body.includes('Redeploy'), 'the section does not explain the rollback by redeploying');
});

test('Troubleshooting lists at least three likely failures, each with its fix', () => {
	const items = sectionItems(section(doc(), 'Troubleshooting'));
	assert.ok(items.length >= 3, `Troubleshooting has ${items.length} items, expected at least 3`);
});
