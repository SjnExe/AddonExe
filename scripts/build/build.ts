import { watch } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';

import { getVersionContext, parseCliArgs } from './cliUtils.ts';
import { updateManifests } from './updateManifests.ts';

const rootDir = resolve(import.meta.dirname, '../..');

const cliArgs = parseCliArgs(process.argv.slice(2));
const { isWatch, isRelease, isCanary, isZip, isMinify, buildNumber, customVersion } = cliArgs;

/**
 * Resolves version context tuple and formatted string based on active CLI build flags.
 *
 * @returns VersionContext object with versionStr and versionArray.
 */
async function getVersionParts() {
  return getVersionContext(rootDir, {
    customVersion,
    isCanary,
    buildNumber,
    isRelease,
  });
}

import * as vanillaDataModule from '@minecraft/vanilla-data';

/**
 * Bun build plugin that inlines @minecraft/vanilla-data enum constants directly into string literals, stripping unused
 * package imports and reducing runtime memory footprint. Dynamically discovers all exported enums.
 */
export const vanillaDataInlinerPlugin = {
  name: 'inline-vanilla-data',
  setup(build: import('bun').PluginBuilder) {
    const enumMap = new Map<string, Record<string, string>>(
      Object.entries(vanillaDataModule).filter(([, val]) => val !== null && typeof val === 'object') as [
        string,
        Record<string, string>,
      ][],
    );
    const importRegex = /import\s*\{[^}]*\}\s*from\s*['"]@minecraft\/vanilla-data['"];?\r?\n?/g;

    build.onLoad({ filter: /\.(ts|js)$/ }, async (args) => {
      if (args.path.includes('node_modules') || args.path.includes('scripts/')) {
        return undefined;
      }
      const raw = await Bun.file(args.path).text();
      if (!raw.includes('@minecraft/vanilla-data')) {
        return undefined;
      }

      const importMatches = Array.from(raw.matchAll(/import\s*\{([^}]+)\}\s*from\s*['"]@minecraft\/vanilla-data['"]/g));
      if (importMatches.length === 0) {
        return undefined;
      }

      const importedEnums = new Set<string>();
      for (const match of importMatches) {
        const specifiers = match[1]?.split(',') ?? [];
        for (const spec of specifiers) {
          const importedName = spec
            .trim()
            .split(/\s+as\s+/)[0]
            ?.trim();
          if (importedName && enumMap.has(importedName)) {
            importedEnums.add(importedName);
          }
        }
      }

      if (importedEnums.size === 0) {
        return undefined;
      }

      const filePattern = Array.from(importedEnums).join('|');
      const fileAccessorRegex = new RegExp(
        `(?<![.\\w])(${filePattern})(?:\\.([a-zA-Z0-9_]+)|\\[['"\\x60]([a-zA-Z0-9_]+)['"\\x60]\\])`,
        'g',
      );

      let modified = raw.replace(fileAccessorRegex, (_match, enumName, propDot, propBracket) => {
        const prop = propDot || propBracket;
        const obj = enumMap.get(enumName);
        if (obj && Object.prototype.hasOwnProperty.call(obj, prop)) {
          return JSON.stringify(obj[prop]);
        }
        throw new Error(`[inline-vanilla-data] Unknown member ${enumName}.${prop} in ${args.path}`);
      });

      // Strip unused imports of @minecraft/vanilla-data
      modified = modified.replace(importRegex, '');

      return {
        contents: modified,
        loader: 'ts',
      };
    });
  },
};

async function collectPackFiles(
  sourceDir: string,
  excludeExts = ['.map', '.md'],
): Promise<Map<string, string | Uint8Array>> {
  const entries = new Map<string, string | Uint8Array>();
  const glob = new Bun.Glob('**/*');
  const files = Array.from(glob.scanSync({ cwd: sourceDir, absolute: false, dot: true, onlyFiles: true }));

  await Promise.all(
    files.map(async (relPath) => {
      if (excludeExts.some((ext) => relPath.endsWith(ext))) {
        return;
      }
      const fullPath = join(sourceDir, relPath);
      const normalizedPath = relPath.replaceAll('\\', '/');

      if (relPath.endsWith('.json')) {
        try {
          const parsedJson = await Bun.file(fullPath).json();
          entries.set(normalizedPath, JSON.stringify(parsedJson));
          return;
        } catch {
          // Fall back to raw content if JSON parsing fails
        }
      }
      if (relPath.endsWith('.lang')) {
        const rawLang = await Bun.file(fullPath).text();
        const minLang = rawLang
          .split(/\r?\n/)
          .filter((line) => {
            const t = line.trim();
            return t.length > 0 && !t.startsWith('#');
          })
          .join('\n');
        entries.set(normalizedPath, minLang);
        return;
      }

      entries.set(normalizedPath, await Bun.file(fullPath).bytes());
    }),
  );

  return entries;
}

async function buildZipArchive(entries: Map<string, string | Uint8Array>): Promise<Uint8Array> {
  const archive = new Bun.Archive(Object.fromEntries(entries), {
    format: 'zip',
    compress: 'deflate',
    level: 12,
  });
  return archive.bytes();
}

async function createArchives(versionStr: string) {
  console.log(`[Build] Creating release archives (${versionStr})...`);

  const packsDir = resolve(rootDir, 'packs');
  const behaviorDir = join(packsDir, 'behavior');
  const resourceDir = join(packsDir, 'resource');

  const [bpEntries, rpEntries] = await Promise.all([collectPackFiles(behaviorDir), collectPackFiles(resourceDir)]);

  const bedrockLocales = [
    'en_US',
    'en_GB',
    'de_DE',
    'es_ES',
    'es_MX',
    'fr_FR',
    'fr_CA',
    'it_IT',
    'ja_JP',
    'ko_KR',
    'pt_BR',
    'pt_PT',
    'ru_RU',
    'zh_CN',
    'zh_TW',
    'nl_NL',
    'bg_BG',
    'cs_CZ',
    'da_DK',
    'el_GR',
    'fi_FI',
    'hu_HU',
    'id_ID',
    'nb_NO',
    'pl_PL',
    'sk_SK',
    'sv_SE',
    'tr_TR',
    'uk_UA',
  ];
  const joinLeaveSuppression = [
    'multiplayer.player.joined=',
    'multiplayer.player.left=',
    'multiplayer.player.joined.renamed=',
    'multiplayer.player.left.renamed=',
  ].join('\n');
  rpEntries.set('texts/languages.json', JSON.stringify(bedrockLocales));
  for (const locale of bedrockLocales) {
    const langPath = `texts/${locale}.lang`;
    if (!rpEntries.has(langPath)) {
      rpEntries.set(langPath, joinLeaveSuppression);
    }
  }

  const mcaddonEntries = new Map<string, string | Uint8Array>();
  for (const [relPath, content] of bpEntries) {
    mcaddonEntries.set(`behavior/${relPath}`, content);
  }
  for (const [relPath, content] of rpEntries) {
    mcaddonEntries.set(`resource/${relPath}`, content);
  }

  const mcaddonPath = resolve(rootDir, `AddonExe.${versionStr}.mcaddon`);
  const bpPath = resolve(rootDir, `AddonExe_BP.${versionStr}.mcpack`);
  const rpPath = resolve(rootDir, `AddonExe_RP.${versionStr}.mcpack`);

  const [mcaddonData, bpData, rpData] = await Promise.all([
    buildZipArchive(mcaddonEntries),
    buildZipArchive(bpEntries),
    buildZipArchive(rpEntries),
  ]);

  await Promise.all([Bun.write(mcaddonPath, mcaddonData), Bun.write(bpPath, bpData), Bun.write(rpPath, rpData)]);

  console.log(`[Build] Archives generated successfully:`);
  console.log(`  - ${basename(mcaddonPath)}`);
  console.log(`  - ${basename(bpPath)}`);
  console.log(`  - ${basename(rpPath)}`);
}

async function compileScripts(_versionArray: number[], versionStr: string, outDirSuffix: string = '') {
  console.log(`[Build] Compiling Scripts...`);

  const coreEntrypoints = ['src/main.ts'];
  const outDir = resolve(rootDir, `packs/behavior/scripts${outDirSuffix}`);

  const externalModules = ['@minecraft/server', '@minecraft/server-ui'];
  if (isCanary) {
    externalModules.push('@minecraft/server-gametest', '@minecraft/debug-utilities');
  }

  const pkg = (await Bun.file(resolve(rootDir, 'package.json')).json()) as {
    dependencies?: Record<string, string>;
  };
  const bundledDependencies = Object.keys(pkg.dependencies ?? {}).filter((dep) => !externalModules.includes(dep));

  // Bundle Core Engine Module into main.js
  const coreResult = await Bun.build({
    entrypoints: coreEntrypoints,
    outdir: outDir,
    root: './src',
    target: 'browser',
    format: 'esm',
    env: 'disable',
    minify:
      isMinify || isRelease
        ? { whitespace: true, identifiers: true, syntax: true }
        : { whitespace: false, identifiers: false, syntax: true },
    treeShaking: true,
    sourcemap: process.argv.includes('--sourcemap') || cliArgs.sourcemap ? 'external' : 'none',
    drop: !isCanary && (isRelease || isMinify) ? ['debugger', 'debugLog'] : ['debugger'],
    splitting: false,
    allowUnresolved: [],
    metafile: true,
    deprecatedNamespaceObjectSetters: false,
    features: isCanary ? ['CANARY'] : [],
    optimizeImports: bundledDependencies,
    check: cliArgs.isCheck,
    naming: '[dir]/[name].[ext]',
    define: {
      __VERSION__: JSON.stringify(versionStr),
    },
    plugins: [vanillaDataInlinerPlugin],
    external: externalModules,
  });

  if (!coreResult.success) {
    console.error(`[Build] Core script compilation failed:`);
    for (const msg of coreResult.logs) {
      console.error(msg);
    }
    process.exit(1);
  }

  const inputCount = coreResult.metafile ? Object.keys(coreResult.metafile.inputs).length : 0;
  const outputBytes = coreResult.outputs[0]?.size ?? 0;
  const sizeKb = (outputBytes / 1024).toFixed(2);
  console.log(`[Build] Scripts compiled successfully (${inputCount} modules -> ${sizeKb} KB main.js).`);

  if (process.argv.includes('--analyze') && coreResult.metafile) {
    const outputEntries = Object.entries(coreResult.metafile.outputs);
    const mainOutput = outputEntries.find(([outPath]) => outPath.endsWith('main.js'))?.[1] ?? outputEntries[0]?.[1];
    const bundledInputs = mainOutput?.inputs ?? {};
    const sorted = Object.entries(bundledInputs)
      .map(([modPath, info]) => ({
        path: modPath.replace(/^node_modules\/\.bun\/[^/]+\/node_modules\//, 'node_modules/'),
        bytes: info.bytesInOutput,
      }))
      .filter((m) => m.bytes > 0)
      .sort((a, b) => b.bytes - a.bytes);
    const totalBundled = sorted.reduce((acc, m) => acc + m.bytes, 0) || outputBytes || 1;
    console.log(`\n📊 Bundled Modules Breakdown (${sorted.length} modules -> ${sizeKb} KB):`);
    for (const item of sorted) {
      const pct = ((item.bytes / totalBundled) * 100).toFixed(1).padStart(5);
      console.log(`  ${(item.bytes / 1024).toFixed(2).padStart(7)} KB (${pct}%)  ${item.path}`);
    }
    console.log('');
  }
}

/** Main build pipeline orchestrator, executing compilation, packaging, and optional watcher loops. */
async function main() {
  console.log('--- Starting Build Pipeline ---');

  await updateManifests(cliArgs);

  const { versionStr, versionArray } = await getVersionParts();

  if (isCanary) {
    console.log('[Build] Mode: Canary Build');
  } else {
    console.log('[Build] Mode: Release Build');
  }
  console.log(`[Build] Version Resolved: ${versionStr} -> [${versionArray.join(', ')}]`);

  await compileScripts(versionArray, versionStr, '');

  if (isZip) {
    await createArchives(versionStr);
  }

  const bpManifest = (await Bun.file(resolve(rootDir, 'packs/behavior/manifest.json')).json()) as {
    header?: { min_engine_version?: number[] };
  };
  const minEngineVersion = Array.isArray(bpManifest.header?.min_engine_version)
    ? bpManifest.header.min_engine_version.slice(0, 3).join('.')
    : '';

  const buildMetaLines = [
    `BUILD_TYPE=${isCanary ? 'canary' : 'release'}`,
    `ARCHIVE_VERSION=${versionStr}`,
    `VERSION_STRING=${versionStr}`,
    `BUILD_DATE=${new Date().toUTCString()}`,
    `PREFIX=${isCanary ? 'Canary' : 'Release'}`,
  ];
  if (minEngineVersion) {
    buildMetaLines.push(`MIN_ENGINE_VERSION=${minEngineVersion}`);
  }
  await Bun.write(resolve(rootDir, 'build_meta.env'), `${buildMetaLines.join('\n')}\n`);

  console.log('--- Build Complete ---');

  if (isWatch) {
    console.log('[Watch] Watching for file changes...');
    let buildTimeout: ReturnType<typeof setTimeout> | null = null;
    const debounceBuild = () => {
      if (buildTimeout) {
        clearTimeout(buildTimeout);
      }
      buildTimeout = setTimeout(() => {
        void (async () => {
          console.log('[Watch] Change detected, rebuilding...');
          try {
            await compileScripts(versionArray, versionStr, '');
            console.log('[Watch] Rebuild complete.');
          } catch (e: unknown) {
            const msg = e instanceof Error ? e.message : String(e);
            console.error(`[Watch] Rebuild failed: ${msg}`);
          }
        })();
      }, 300);
    };

    const watchDir = async (dir: string) => {
      try {
        const watcher = watch(dir, { recursive: true });
        for await (const event of watcher) {
          if (
            event.filename &&
            !event.filename.startsWith('packs') &&
            !event.filename.startsWith('.git') &&
            !event.filename.startsWith('node_modules')
          ) {
            debounceBuild();
          }
        }
      } catch (err) {
        console.warn(`[Watch] Error watching ${dir}:`, err);
      }
    };

    void watchDir(resolve(rootDir, 'src'));
  }
}

if (import.meta.main) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
