// Contrôle de l'analyse dans un vrai navigateur (Chrome installé sur la machine).
//   npm run build && npm run test:browser
//   node e2e/run.mjs --json ../docs/ecart_navigateur.json          écrit l'écart avec OpenCV
//   node e2e/run.mjs --video v.webm --reference ref.json --name x  compare une autre vidéo
//     (ref.json : python -m demo.export_replay --video v.webm --json ref.json)
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ALL_FORMATS,
  BufferSource,
  BufferTarget,
  EncodedPacketSink,
  EncodedVideoPacketSource,
  Input,
  Output,
  WebMOutputFormat,
} from 'mediabunny';
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import { compareFrames } from './compare.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const option = (name) => {
  const at = process.argv.indexOf(name);
  return at === -1 ? null : process.argv[at + 1];
};
const videoPath = option('--video') ?? join(root, 'public/demo/exam_generated.webm');
const referencePath = option('--reference') ?? join(root, 'public/demo/replay.json');
const reference = JSON.parse(await readFile(referencePath, 'utf-8'));
const comparisonOnly = Boolean(option('--video'));

// Garde les résultats du module d'analyse, que la page n'expose pas.
function spyOnWorker() {
  window.results = [];
  window.Worker = class extends Worker {
    constructor(...args) {
      super(...args);
      this.addEventListener('message', ({ data }) => {
        if (data.type === 'done' && data.result?.report) window.results.push(data.result);
      });
    }
  };
}

async function openPage(browser, url, options = {}) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, ...options });
  await context.addInitScript(spyOnWorker);
  const page = await context.newPage();
  page.errors = [];
  page.requests = [];
  page.on('console', (m) => m.type() === 'error' && page.errors.push(m.text()));
  page.on('pageerror', (e) => page.errors.push(String(e)));
  context.on('request', (r) => page.requests.push(r.url()));
  await page.goto(url);
  await page.locator('.sheet[data-phase=ready]').waitFor();
  return page;
}

const sheet = (page, phase, timeout = 90_000) =>
  page.locator(`.sheet[data-phase=${phase}]`).waitFor({ timeout });
const open = (page, files) => page.setInputFiles('input[type=file]', files);

/** Attend le n-ième rapport : la page est déjà « ready » avec l'exemple au départ. */
async function report(page, n) {
  await page.waitForFunction((count) => window.results.length >= count, n, { timeout: 120_000 });
  await sheet(page, 'ready');
  return page.evaluate((i) => window.results[i], n - 1);
}

/** La même vidéo, horodatages étirés : dure plus que la limite sans peser plus lourd. */
async function stretched(bytes, factor) {
  const input = new Input({ source: new BufferSource(bytes), formats: ALL_FORMATS });
  const track = await input.getPrimaryVideoTrack();
  const output = new Output({ format: new WebMOutputFormat(), target: new BufferTarget() });
  const source = new EncodedVideoPacketSource(await track.getCodec());
  output.addVideoTrack(source);
  await output.start();
  const decoderConfig = await track.getDecoderConfig();
  for await (const packet of new EncodedPacketSink(track).packets()) {
    const timestamp = packet.timestamp * factor;
    await source.add(packet.clone({ timestamp, duration: packet.duration * factor }), {
      decoderConfig,
    });
  }
  await output.finalize();
  return Buffer.from(output.target.buffer);
}

const tests = {
  async 'une vidéo locale donne les mêmes passages que le serveur, hors ligne'({ browser, url }) {
    const page = await openPage(browser, url);
    await open(page, videoPath);
    await report(page, 1); // premier passage : charge le détecteur

    await page.context().setOffline(true);
    page.requests.length = 0;
    await open(page, videoPath);
    const { report: found, frames } = await report(page, 2);
    const outside = page.requests.filter((u) => !u.startsWith('blob:') && !u.startsWith('data:'));
    assert.deepEqual(outside, [], 'aucune requête réseau pendant l’analyse');

    const expected = reference.report.events;
    assert.deepEqual(
      found.events.map((e) => e.type),
      expected.map((e) => e.type),
    );
    found.events.forEach((event, i) => {
      assert.ok(Math.abs(event.start_s - expected[i].start_s) <= 0.3, `début de ${event.type}`);
      assert.ok(Math.abs(event.end_s - expected[i].end_s) <= 0.3, `fin de ${event.type}`);
    });

    const gap = compareFrames(frames, reference.frames, found.video.width);
    console.log('   écart avec OpenCV :', JSON.stringify(gap));
    assert.ok(gap.images >= 50, 'au moins 50 images comparées');
    if (!comparisonOnly) {
      assert.ok(gap.same_face_count / gap.images >= 0.95, 'même nombre de visages');
      assert.ok(gap.iou.median >= 0.95, 'boîtes superposées');
    }
    if (option('--json')) {
      const path = option('--json');
      const results = JSON.parse(await readFile(path, 'utf-8').catch(() => '{}'));
      results[option('--name') ?? 'video_exemple'] = { chrome: browser.version(), ...gap };
      await writeFile(path, `${JSON.stringify(results, null, 2)}\n`);
    }

    // Les passages sont cliquables, dans la liste comme sur la frise.
    const at = () => page.evaluate(() => document.querySelector('video').currentTime);
    await page.locator('.passage-time').nth(1).click();
    assert.ok(Math.abs((await at()) - expected[1].start_s) < 1);
    await page.locator('.mark').nth(0).click();
    assert.ok(Math.abs((await at()) - expected[0].start_s) < 1);
    assert.deepEqual(page.errors, []);
  },

  async 'l’exemple peut être rejoué puis analysé sur place'({ browser, url }) {
    const page = await openPage(browser, url);
    assert.equal(await page.locator('.passage').count(), 3);
    await page.getByRole('button', { name: "Refaire l'analyse ici" }).click();
    const { report: found } = await report(page, 1);
    assert.equal(found.events.length, 3);
    assert.deepEqual(page.errors, []);
  },

  async 'les décisions se prennent au clavier et survivent au rechargement'({ browser, url }) {
    const page = await openPage(browser, url);
    await page.locator('.passage-time').first().focus();
    await page.keyboard.press('s');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('r');
    await page.keyboard.press('n');
    await page.keyboard.type('regarde à droite puis à gauche');
    await page.keyboard.press('Enter');
    const summary = '3 passages relevés : 1 à revoir, 1 sans rien à signaler, 1 sans décision.';
    assert.equal(await page.locator('.summary').innerText(), summary);
    await page.reload();
    await sheet(page, 'ready');
    assert.equal(await page.locator('.summary').innerText(), summary);
    assert.equal(
      await page.locator('.passage-note').nth(1).inputValue(),
      'regarde à droite puis à gauche',
    );
    await page.getByRole('radio', { name: 'Rien à signaler' }).nth(2).click();
    assert.match(await page.locator('.summary').innerText(), /2 sans rien à signaler/);
  },

  async 'la webcam donne une frise et un passage'({ browser, url }) {
    // Chrome simule une caméra dont l'image ne contient aucun visage.
    const page = await openPage(browser, url, { permissions: ['camera'] });
    await page.getByRole('button', { name: 'Utiliser la webcam' }).click();
    await sheet(page, 'recording');
    await page.waitForTimeout(3500);
    page.requests.length = 0;
    await page.getByRole('button', { name: 'Arrêter et analyser' }).click();
    const { report: found } = await report(page, 1);
    assert.ok(found.video.duration_s > 2, `durée ${found.video.duration_s}`);
    assert.deepEqual(
      found.events.map((e) => e.type),
      ['no_face'],
    );
    await page.locator('.mark').first().click();
    const video = await page.evaluate(() => {
      const { duration } = document.querySelector('video');
      return Number.isFinite(duration);
    });
    assert.ok(video, 'on peut se déplacer dans l’enregistrement');
    const outside = page.requests.filter(
      (u) => !u.startsWith('blob:') && !u.startsWith(url) && !u.startsWith('data:'),
    );
    assert.deepEqual(outside, []);
    assert.deepEqual(page.errors, []);
  },

  async 'le refus de la webcam est expliqué'({ refusing, url }) {
    const page = await openPage(refusing, url);
    await page.getByRole('button', { name: 'Utiliser la webcam' }).click();
    await sheet(page, 'error');
    assert.match(await page.getByRole('alert').innerText(), /refusé/);
    await page.getByRole('alert').getByRole('button', { name: "Revenir à l'exemple" }).click();
    await sheet(page, 'ready');
  },

  async 'fichier illisible et vidéo trop longue sont expliqués'({ browser, url }) {
    const page = await openPage(browser, url);
    const broken = { name: 'notes.mp4', mimeType: 'video/mp4', buffer: Buffer.from('pas une vidéo') };
    await open(page, broken);
    await sheet(page, 'error');
    assert.match(await page.getByRole('alert').innerText(), /n'est pas une vidéo/);

    const buffer = await stretched(await readFile(videoPath), 40);
    await open(page, { name: 'longue.webm', mimeType: 'video/webm', buffer });
    await page.getByRole('alert').filter({ hasText: 'la limite est de 10 min' }).waitFor();
  },

  async 'la page anglaise est entièrement en anglais'({ browser, url }) {
    const page = await openPage(browser, `${url}en/`);
    const french = () =>
      page.evaluate(() => {
        const attributes = [...document.querySelectorAll('[aria-label], [title], [placeholder]')];
        const texts = [
          ...[...document.querySelectorAll('.sheet *:not(.language)')].flatMap((e) =>
            [...e.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE).map((n) => n.data),
          ),
          ...attributes.flatMap((e) =>
            ['aria-label', 'title', 'placeholder'].map((a) => e.getAttribute(a) ?? ''),
          ),
        ];
        return texts.filter((text) =>
          /[àâçéèêîôùû«»]|\b(le|la|les|une|des|du|sur|vidéo|visages?|passages?)\b/i.test(text),
        );
      });
    assert.equal(await page.title(), 'Exam invigilation report');
    assert.equal(await page.locator('html').getAttribute('lang'), 'en');
    assert.deepEqual(await french(), []);
    assert.equal(await page.locator('.passage-time').first().innerText(), '0:07.2 to 0:10.6');
    await page.locator('.passage-time').first().focus();
    await page.keyboard.press('c');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('r');
    assert.equal(
      await page.locator('.summary').innerText(),
      '3 flagged moments: 1 to review, 1 all clear, 1 undecided.',
    );
    const broken = { name: 'notes.mp4', mimeType: 'video/mp4', buffer: Buffer.from('not a video') };
    await open(page, broken);
    await sheet(page, 'error');
    assert.match(await page.getByRole('alert').innerText(), /not a video the browser can open/);
    assert.deepEqual(await french(), []);
    await page.getByRole('link', { name: 'Français' }).click();
    assert.match(await page.getByRole('alert').innerText(), /n'est pas une vidéo/);
    assert.deepEqual(page.errors, []);
  },

  async 'changer de langue garde la vidéo analysée et les décisions'({ browser, url }) {
    const page = await openPage(browser, url);
    await open(page, videoPath);
    await report(page, 1);
    await page.locator('.passage-time').first().focus();
    await page.keyboard.press('r');
    await page.getByRole('link', { name: 'English' }).click();
    assert.equal(page.url(), `${url}en/`);
    assert.equal(await page.locator('html').getAttribute('lang'), 'en');
    assert.match(await page.locator('.fields').innerText(), /exam_generated\.webm, 0:19\.7/);
    const summary = '3 flagged moments: 1 to review, 2 undecided.';
    assert.equal(await page.locator('.summary').innerText(), summary);
    await page.goBack();
    assert.equal(page.url(), url);
    assert.match(await page.locator('.fields').innerText(), /exam_generated\.webm, 0:19,7/);
    assert.equal(await page.evaluate(() => window.results.length), 1, 'aucune nouvelle analyse');
    assert.deepEqual(page.errors, []);
  },
};

const server = await preview({ root, preview: { port: 0, host: '127.0.0.1' }, logLevel: 'error' });
const url = server.resolvedUrls.local[0];
const launch = (args = []) => chromium.launch({ channel: 'chrome', args });
const browser = await launch(['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream']);
const refusing = await launch(['--use-fake-device-for-media-stream', '--deny-permission-prompts']);
let failed = 0;
try {
  // Chaque contrôle a son propre contexte : ils tournent en même temps.
  const selected = Object.entries(tests).slice(0, comparisonOnly ? 1 : undefined);
  await Promise.all(
    selected.map(async ([name, test]) => {
      const start = performance.now();
      try {
        await test({ browser, refusing, url });
        console.log(`ok  ${name} (${((performance.now() - start) / 1000).toFixed(1)} s)`);
      } catch (error) {
        failed += 1;
        console.error(`ÉCHEC  ${name}\n${error.stack}`);
      }
    }),
  );
} finally {
  await browser.close();
  await refusing.close();
  await server.close();
}
process.exit(failed ? 1 : 0);
