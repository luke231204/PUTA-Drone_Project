const assert = require('assert');
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');

function test(name, fn) {
  fn();
  console.log(`PASS: ${name}`);
}

const mainJs = read('main.js');
const rendererJs = read('renderer.js');
const kobuJs = read('kobu-enterprise.js');
const djiJs = read('dji_parser.js');
const indexHtml = read('index.html');
const permits = JSON.parse(read('data/permits.json'));

test('permits.json has unique non-empty permit_ids', () => {
  const seen = new Set();
  for (const p of permits) {
    assert(p.permit_id && String(p.permit_id).trim(), 'Empty permit_id found');
    assert(!seen.has(p.permit_id), `Duplicate permit_id: ${p.permit_id}`);
    seen.add(p.permit_id);
  }
});

test('no hardcoded DJI API key in runtime files', () => {
  const leaked = '07dadcba863fab453c6b46999a38eea';
  for (const [name, content] of [['main.js', mainJs], ['renderer.js', rendererJs], ['dji_parser.js', djiJs], ['index.html', indexHtml]]) {
    assert(!content.includes(leaked), `Hardcoded DJI key found in ${name}`);
  }
});

test('auth role guards and no substring admin escalation', () => {
  assert(!mainJs.includes("includes('admin')"), 'Substring admin role check still present');
  assert(!mainJs.includes("includes('dev')"), 'Substring dev role check still present');
  assert(mainJs.includes("activeSession.profile?.role !== 'dev'"), 'Missing dev role guard on admin IPC handlers');
});

test('dashboard and UI regressions resolved', () => {
  assert(!kobuJs.includes('OB6_AIRPORTS'), 'OB6_AIRPORTS reference still present');
  assert(!kobuJs.includes('window.api.openPdf('), 'Wrong-case openPdf call still present');
  assert(!kobuJs.includes('onclick="window.inspectPermitOnGis'), 'Inline onclick inspectPermitOnGis still present');
  assert(!kobuJs.includes('onclick="window.openKobuPermitPdf'), 'Inline onclick openKobuPermitPdf still present');
  assert(!rendererJs.includes("getElementById('permits-list')"), 'Wrong permits-list element id still present');
});

test('dji_parser handles equator, large arrays, XML escaping, and hashed cache', () => {
  assert(djiJs.includes('osd.latitude == null || osd.longitude == null'), 'Equator lat/lon guard missing');
  assert(!djiJs.includes('Math.max(...'), 'Unsafe Math.max spread still present in dji_parser.js');
  assert(!djiJs.includes('Math.min(...'), 'Unsafe Math.min spread still present in dji_parser.js');
  assert(djiJs.includes('escapeXml(baseName)'), 'KML/GPX baseName XML escaping missing');
  assert(djiJs.includes("createHash('sha256')"), 'Keychain cache file hash missing');
});

test('renderer avoids Math.max spread on flight log arrays', () => {
  assert(!rendererJs.includes('Math.max(...speedData)'), 'Unsafe Math.max(...speedData) still present');
  assert(!rendererJs.includes('Math.max(...aglData)'), 'Unsafe Math.max(...aglData) still present');
  assert(!rendererJs.includes('Math.max(...amslData)'), 'Unsafe Math.max(...amslData) still present');
});

test('main.js uses runPythonJson helper and local date', () => {
  assert(mainJs.includes('function runPythonJson('), 'runPythonJson helper missing');
  assert(!mainJs.includes("new Date().toISOString().split('T')[0]"), 'UTC toISOString date comparison still present');
  assert(mainJs.includes('cloudSynced'), 'cloudSynced status reporting missing');
});

test('security audit regressions resolved', () => {
  assert(mainJs.includes('function resolveSafePdfPath('), 'Missing PDF path traversal helper');
  assert(mainJs.includes('function requireRole('), 'Missing IPC role guard helper');
  assert(mainJs.includes('function safePngDataUrl('), 'Missing PNG data-URL validator');
  assert(mainJs.includes("profiles?id=eq.${encodeURIComponent(userId)}"), 'Unencoded userId in profile query');
  assert(indexHtml.includes('http-equiv="Content-Security-Policy"'), 'Missing CSP meta tag');
  assert(rendererJs.includes('function escapeHtml('), 'Missing escapeHtml helper in renderer.js');
});

console.log('ALL JS SMOKE TESTS PASSED');
