// Tideglass Wardens — turn-based tactics on a drowned glass reef.
//
// Entry point for the make.fun grader (Node 22, standard library only).
// The playable game lives in game/ as plain static files: open
// game/index.html in a desktop browser and the wardens take their posts
// on the tideglass grid, trading moves and strikes with the reef's
// raiders turn by turn. Nothing in game/ reaches the network; every
// sprite, rule and sound cue ships inside this repository.
//
// What this file does when the grader runs it:
//   1. Mirror game/ and screenshots/ into the output directory
//      (/output in the grader, or MAKEFUN_OUTPUT_DIR for a local run).
//   2. Ask the vendored make.fun library to summarise that output as
//      dossier.json, the document the judge reads first.
//   3. If the library refuses (a cap exceeded, a screenshot that is not
//      really a PNG/JPEG, a missing index.html, ...), print every reason
//      we can find locally and exit non-zero so the failure is obvious
//      in a local run instead of surfacing only at judging time.
//
// Local check:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
// Local play:
//   node serve.ts   then open http://localhost:8080

import {
  closeSync,
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  openSync,
  readdirSync,
  readSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  buildDossier,
  DOSSIER_MAX_BYTES,
  DOSSIER_MAX_IMAGES,
  DossierError,
  GAME_PATH_MAX_BYTES,
  INDEX_HTML_MAX_BYTES,
  type DossierCaps,
} from './vendor/makefun-game.ts';

// ---------------------------------------------------------------------------
// Stage the hand-in: copy the reef (game/) and its portraits (screenshots/)
// beside dossier.json in the output directory.
// ---------------------------------------------------------------------------

const repoRoot = fileURLToPath(new URL('.', import.meta.url));
const handInDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(handInDir, { recursive: true });
cpSync(join(repoRoot, 'game'), join(handInDir, 'game'), { recursive: true });

const stagedShots = join(handInDir, 'screenshots');
mkdirSync(stagedShots, { recursive: true });
const sourceShots = join(repoRoot, 'screenshots');
if (existsSync(sourceShots)) {
  cpSync(sourceShots, stagedShots, { recursive: true });
}

// The scorer's caps for this competition. text_max_bytes is the only one
// that shapes the dossier bytes; the rest mirror refusals the scorer
// would make anyway, so we surface them here rather than at judging:
// at most 4 screenshots of 256 KiB each, at most 993 entries under game/
// totalling 48 MiB, and no game/ path longer than 1000 bytes.
const wardensCaps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  const dossierText = buildDossier(handInDir, wardensCaps);
  writeFileSync(join(handInDir, 'dossier.json'), dossierText);

  // A one-line receipt for whoever ran this locally: where the hand-in
  // landed, how big the dossier is, and which portraits went with it.
  const portraitNames = readdirSync(stagedShots)
    .filter((name) => !name.startsWith('.'))
    .sort();
  const gameFileCount = countTreeEntries(join(handInDir, 'game'));
  console.log(
    `Tideglass Wardens hand-in ready: dossier.json ${Buffer.byteLength(dossierText)} bytes, ` +
      `${gameFileCount} entries under game/, ` +
      `${portraitNames.length} screenshot(s) [${portraitNames.join(', ')}] -> ${handInDir}`,
  );
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  // buildDossier stops at its first refusal; the report below lists
  // every problem we can spot so one local run fixes them all.
  console.error(explainRefusal(handInDir, wardensCaps, err));
  process.exitCode = 1;
}

/** Count files and directories under `dir`, recursively. */
function countTreeEntries(dir: string): number {
  let total = 0;
  const pending = [dir];
  while (pending.length > 0) {
    const current = pending.pop()!;
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      total += 1;
      if (entry.isDirectory()) pending.push(join(current, entry.name));
    }
  }
  return total;
}

// ---------------------------------------------------------------------------
// Refusal diagnostics.
//
// When buildDossier says no, it names only the first problem it met.
// The walk below re-checks the staged hand-in against the same caps and
// collects every violation, so a single local run shows the full list:
// oversized paths, too many entries, an overweight game/ tree, a missing
// or oversized game/index.html, and screenshots that break the count,
// size, naming or PNG/JPEG rules. It only reads directory listings and
// the first 8 bytes of each screenshot.
// ---------------------------------------------------------------------------

const fmt = (value: number): string => value.toLocaleString('en-US');

function isPlainDirectory(path: string): boolean {
  try {
    return lstatSync(path).isDirectory();
  } catch {
    return false;
  }
}

function collectRefusals(dir: string, caps: DossierCaps): string[] {
  const problems: string[] = [];

  const listOrComplain = (path: string, shownAs: string) => {
    try {
      return readdirSync(path, { withFileTypes: true });
    } catch {
      problems.push(`dossier: ${shownAs} cannot be read`);
      return [];
    }
  };

  // --- the game/ tree -----------------------------------------------------
  const gameDir = join(dir, 'game');
  const entryCap = caps.game_max_files ?? Infinity;
  const treeByteCap = caps.game_max_bytes ?? Infinity;
  const pathByteCap = caps.game_path_max_bytes ?? GAME_PATH_MAX_BYTES;

  if (!isPlainDirectory(gameDir)) {
    problems.push(
      'dossier: game/ is missing or not a directory (it is a directory of static files, its index.html at its root)',
    );
  } else {
    const regularFiles: { rel: string; bytes: number }[] = [];
    const subDirectories: string[] = [];
    const overlongPaths: string[] = [];
    // Entries contributed by each top-level name, to point at the culprit
    // when the entry count blows the cap.
    const perTopLevel = new Map<string, number>();
    let entryTotal = 0;

    const frontier = [''];
    while (frontier.length > 0) {
      const relDir = frontier.pop()!;
      const shownDir = relDir === '' ? 'game/' : `game/${relDir}/`;
      for (const entry of listOrComplain(
        relDir === '' ? gameDir : join(gameDir, relDir),
        shownDir,
      )) {
        const rel = relDir === '' ? entry.name : `${relDir}/${entry.name}`;
        const relBytes = Buffer.byteLength(rel);
        if (relBytes > pathByteCap) {
          overlongPaths.push(
            `dossier cap: game/${rel} is a path of ${fmt(relBytes)} bytes (max ${fmt(pathByteCap)})`,
          );
        }
        entryTotal += 1;
        const stat = lstatSync(join(gameDir, rel));
        if (stat.isDirectory()) {
          subDirectories.push(rel);
          frontier.push(rel);
        } else if (stat.isFile()) {
          regularFiles.push({ rel, bytes: stat.size });
        } else {
          problems.push(
            `dossier: game/${rel} is a symbolic link or special file (game/ holds plain files and directories only)`,
          );
        }
        if (relDir !== '') {
          const top = rel.split('/')[0]!;
          perTopLevel.set(top, (perTopLevel.get(top) ?? 0) + 1);
        }
      }
    }

    problems.push(...overlongPaths.slice(0, 5));
    if (overlongPaths.length > 5) {
      problems.push(
        `dossier cap: ... and ${fmt(overlongPaths.length - 5)} more paths under game/ over ${fmt(pathByteCap)} bytes`,
      );
    }

    if (entryTotal > entryCap) {
      const busiest = [...perTopLevel]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([top, count]) => `game/${top}/ (${fmt(count)})`);
      problems.push(
        `dossier cap: game/ has ${fmt(entryTotal)} files and directories (max ${fmt(entryCap)})` +
          (busiest.length > 0 ? `; the most in ${busiest.join(', ')}` : ''),
      );
    }

    const treeBytes = regularFiles.reduce((sum, file) => sum + file.bytes, 0);
    if (treeBytes > treeByteCap) {
      const heaviest = [...regularFiles]
        .sort((a, b) => b.bytes - a.bytes)
        .slice(0, 3)
        .map((file) => `game/${file.rel} (${fmt(file.bytes)} bytes)`);
      problems.push(
        `dossier cap: game/'s files come to ${fmt(treeBytes)} bytes (max ${fmt(treeByteCap)}); the largest: ${heaviest.join(', ')}`,
      );
    }

    const indexPage = regularFiles.find((file) => file.rel === 'index.html');
    if (subDirectories.includes('index.html')) {
      problems.push('dossier: game/index.html is a directory, not the page');
    } else if (indexPage === undefined) {
      problems.push(
        "dossier: game/index.html is missing (the page a browser opens, at game's root)",
      );
    } else if (indexPage.bytes > INDEX_HTML_MAX_BYTES) {
      problems.push(
        `dossier cap: game/index.html is ${fmt(indexPage.bytes)} bytes (max ${fmt(INDEX_HTML_MAX_BYTES)})`,
      );
    }
  }

  // --- the screenshots/ portraits -----------------------------------------
  const shotsDir = join(dir, 'screenshots');
  const shotCountCap = Math.min(caps.screenshots?.max ?? DOSSIER_MAX_IMAGES, DOSSIER_MAX_IMAGES);
  const shotByteCap = Math.min(caps.screenshots?.max_bytes ?? DOSSIER_MAX_BYTES, DOSSIER_MAX_BYTES);

  if (!isPlainDirectory(shotsDir)) {
    problems.push(
      'dossier: screenshots/ is missing or not a directory (it holds your PNG or JPEG screenshots, the first by name the cover)',
    );
  } else {
    const shotNames = listOrComplain(shotsDir, 'screenshots/')
      .filter((entry) => entry.isFile() && !entry.name.startsWith('.'))
      .map((entry) => entry.name)
      .sort();

    if (shotNames.length === 0) {
      problems.push('dossier: screenshots/ holds no image (the first by name is the cover)');
    }
    if (shotNames.length > shotCountCap) {
      problems.push(
        `dossier cap: screenshots/ has ${fmt(shotNames.length)} files (max ${fmt(shotCountCap)}): ${shotNames.join(', ')}`,
      );
    }

    const pngSignature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    for (const name of shotNames) {
      const shotPath = join(shotsDir, name);
      if (!/^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/.test(name)) {
        problems.push(
          `dossier: screenshots/${name}: a name is letters, digits and . _ -, 1 to 128 characters, not starting with . or -`,
        );
      }
      const shotBytes = lstatSync(shotPath).size;
      if (shotBytes > shotByteCap) {
        problems.push(
          `dossier cap: screenshots/${name} is ${fmt(shotBytes)} bytes (max ${fmt(shotByteCap)})`,
        );
      }
      const magic = Buffer.alloc(8);
      const handle = openSync(shotPath, 'r');
      try {
        readSync(handle, magic, 0, 8, 0);
      } finally {
        closeSync(handle);
      }
      const looksPng = magic.equals(pngSignature);
      const looksJpeg = magic[0] === 0xff && magic[1] === 0xd8 && magic[2] === 0xff;
      if (!looksPng && !looksJpeg) {
        problems.push(
          `dossier: screenshots/${name} is neither a PNG nor a JPEG (screenshots/ holds only the images: keep a file such as shots.json beside it)`,
        );
      }
    }
  }

  return problems;
}

/** The stderr text when buildDossier refuses: every problem found, then its own words. */
function explainRefusal(dir: string, caps: DossierCaps, err: Error): string {
  let problems: string[] = [];
  try {
    problems = collectRefusals(dir, caps);
  } catch {
    // Something vanished mid-walk; buildDossier's own message below
    // still names what it refused.
  }
  if (problems.length === 0) {
    return `main.ts: no dossier.json written: ${err.message}`;
  }
  const reasonWord = problems.length === 1 ? '1 reason' : `${problems.length} reasons`;
  return [
    `main.ts: no dossier.json written: buildDossier refuses this entry (${reasonWord}):`,
    ...problems.map((line) => `  ${line}`),
    `(buildDossier stopped at the first it met: ${err.message})`,
  ].join('\n');
}
