// Use the running local app's actual renderers. No publishing, pinning or wallet operations.
const { createRequire } = require('node:module');
const { writeFileSync, mkdirSync } = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const sharp = createRequire(path.join(root, 'packages/nextjs/package.json'))('sharp');
const directory = path.join(root, 'artifacts/year-review-visual-research');
mkdirSync(directory, { recursive: true });

async function request(route, options) {
  const response = await fetch('http://localhost:3100/api/' + route, {
    signal: AbortSignal.timeout(65000), redirect: 'error', ...options,
  });
  if (!response.ok) throw Error(`${route} returned ${response.status}. Check local preview access.`);
  return response;
}

async function render(fid) {
  assert.ok(/^[1-9]\d{0,19}$/.test(fid) && BigInt(fid) <= 18446744073709551615n, 'Choose a positive UInt64 FID');
  const began = performance.now();
  const { sharePath, ...data } = await (await request(`year-in-review?user=${fid}`)).json();
  assert.equal(data.profile.fid, fid);
  const end = data.end;
  writeFileSync(path.join(directory, `${fid}-data.json`), JSON.stringify(data, null, 2));
  const results = [];
  for (const [format, height] of [['square', 1200], ['farcaster', 800], ['x', 600]]) {
    let png;
    if (format === 'square') {
      const response = await request('nft/prepare', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind: 'year-review', user: fid, end }),
      });
      png = Buffer.from((await response.json()).imageBase64, 'base64');
      assert.ok(png.length <= 262144, 'Artwork exceeds the NFT raw-block limit');
    } else {
      const response = await request(`og/year-in-review/${format}.png?user=${fid}&end=${end}`);
      png = Buffer.from(await response.arrayBuffer());
    }
    const info = await sharp(png).metadata();
    assert.equal(info.format, 'png');
    assert.equal(info.width, 1200);
    assert.equal(info.height, height);
    const file = path.join(directory, `${fid}-${format}.png`);
    writeFileSync(file, png);
    results.push({ format, file, bytes: png.length });
  }
  console.log(JSON.stringify({ fid, end, elapsedMs: Math.round(performance.now() - began), results }));
}

(async () => {
  for (const fid of process.argv.length > 2 ? process.argv.slice(2) : ['366713', '37']) await render(fid);
})().catch(error => { console.error(error.message); process.exitCode = 1; });
