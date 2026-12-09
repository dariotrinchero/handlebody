import { execSync } from "child_process";
import { copyFileSync, cpSync, existsSync, rmSync, mkdirSync, readdirSync, statSync } from "fs";
import { readFile, writeFile } from "fs/promises";
import { dirname, join } from "path";
import { context, build } from "esbuild";
import { glsl } from "esbuild-plugin-glsl";
import { bakeContent } from "./bakeContent.js";
import { bakeQR } from "./bakeQR.js";
import { RECIPES_DIR, bakeRecipes } from "./bakeRecipes.js";
import { subsetToGlyphSet } from "./subsetFont.js";
import { CONTENT, LISTS, describe, validateSite } from "./validateContent.js";

const isProd = process.argv.includes("--prod");

// root of media (eg. sounds), which Neocities' free plan won't host, so production builds leave them to the repo's
// GitHub Pages site (see .github/workflows/deploy.yml), & dev builds serve them locally
const MEDIA_URL = isProd ? "https://dariotrinchero.github.io/handlebody/" : "/";

// inputs of build, whose modification times tell whether anything has changed since last build
const INPUTS = ["content", "index.html", "media", "public", "src", "eslint.config.mjs", "tsconfig.json"];

/**
 * Fingerprint files by their paths, sizes & modification times.
 *
 * @param paths files & folders (searched throughout) to fingerprint, by default the inputs of the build
 * @param hidden whether to include hidden files & folders (eg. .git/, or Obsidian's .obsidian/)
 * @returns fingerprint, which changes whenever a file is added, removed, or modified
 */
const fingerprint = (paths = INPUTS, hidden = true) => {
    const parts = [];
    const visit = path => {
        if (!existsSync(path)) return;
        const stat = statSync(path);
        if (stat.isDirectory()) {
            readdirSync(path).filter(name => hidden || !name.startsWith(".")).sort()
                .forEach(name => visit(join(path, name)));
        } else parts.push(`${path}:${stat.size}:${stat.mtimeMs}`);
    };
    paths.forEach(visit);
    return parts.join("\n");
};

const buildOptions = {
    entryPoints: [
        "src/index.ts",
        "src/style.css", // expand if more stylesheets are added
    ],
    bundle: true,
    define: { MEDIA_URL: JSON.stringify(MEDIA_URL) },
    outdir: "build",
    inject: isProd ? [] : [ "scripts/hot-reload.js" ],
    sourcemap: !isProd,
    minify: isProd,
    plugins: [
        glsl({ minify: true }), // loads shader sources (.frag, .vert, etc.) as strings
        {
            name: "public-urls",
            setup(build) {
                // URLs in stylesheets from site root (eg. url(/screenshot.webp)) refer to files of public/, copied to
                // build as they are, so are left unbundled
                build.onResolve({ filter: /^\// }, ({ kind, path }) =>
                    kind === "url-token" ? { path, external: true } : undefined);
            }
        },
        {
            name: "bake-qr-svg",
            setup(build) {
                // parse imported QR code SVGs into module data, bundled as JSON
                build.onLoad({ filter: /\.svg$/ }, async ({ path }) => ({
                    contents: JSON.stringify(bakeQR(await readFile(path, "utf8"))),
                    loader: "json",
                }));
            }
        },
        {
            name: "bake-content",
            setup(build) {
                // imports of "content/<folder>" (or "lists/<folder>") give frontmatter of notes in that folder of
                // content vault (or of media lists; see LISTS_DIR), bundled as JSON (& rebuilt when notes are edited,
                // added, or removed), & deploy attachments embedded in bodies baked (eg. images), at the same paths as
                // in the vault; dev builds without the media lists go without them, & production builds fail
                build.onResolve({ filter: /^(?:content|lists)\/[\w-]+$/ },
                    ({ path }) => ({ namespace: "content", path }));
                build.onLoad({ filter: /.*/, namespace: "content" }, async ({ path }) => {
                    const [ vault, folder ] = path.split("/");
                    const root = vault === "lists" ? LISTS : CONTENT;
                    const dir = join(root, folder);
                    if (!isProd && !existsSync(root)) return {
                        contents: "[]",
                        loader: "json",
                        warnings: [ { text: `No media lists at ${root} (set LISTS_DIR); building without` } ],
                        watchDirs: [ dirname(root) ],
                    };
                    const { attachments, entries, files } = await bakeContent(dir);
                    const sources = attachments.map(attachment => join(root, attachment));
                    attachments.forEach((attachment, i) => {
                        mkdirSync(dirname(join("build", attachment)), { recursive: true });
                        copyFileSync(sources[ i ], join("build", attachment));
                    });
                    return {
                        contents: JSON.stringify(entries),
                        loader: "json",
                        watchDirs: [ dir ],
                        watchFiles: [ ...files, ...sources ],
                    };
                });
            }
        },
        {
            name: "bake-recipes",
            setup(build) {
                // imports of "recipes" give the recipe vault (see bakeRecipes.js), bundled as JSON (& rebuilt when
                // recipes are edited, added, or removed), & deploy images embedded in what is published; dev builds
                // without a vault (see RECIPES_DIR) go without recipes, & production builds fail. The dev server
                // rebuilds on each request (see below), & esbuild keeps nothing a plugin loads, so the vault is only
                // baked anew once its files change (& images, already in build, are not copied again)
                let baked; // last result, & fingerprint of vault it was baked from
                build.onResolve({ filter: /^recipes$/ }, ({ path }) => ({ namespace: "recipes", path }));
                build.onLoad({ filter: /.*/, namespace: "recipes" }, async () => {
                    const vault = existsSync(RECIPES_DIR) ? fingerprint([ RECIPES_DIR ], false) : undefined;
                    if (baked && vault !== undefined && baked.vault === vault) return baked.result;
                    if (!isProd && !existsSync(RECIPES_DIR)) return {
                        contents: JSON.stringify({ journal: [], recipes: [] }),
                        loader: "json",
                        warnings: [ { text: `No recipe vault at ${RECIPES_DIR} (set RECIPES_DIR); building without` } ],
                        watchDirs: [ dirname(RECIPES_DIR) ],
                    };
                    const { attachments, counts, dirs, files, journal, recipes } = await bakeRecipes(RECIPES_DIR);
                    attachments.forEach(({ from, to }) => {
                        mkdirSync(dirname(join("build", to)), { recursive: true });
                        copyFileSync(from, join("build", to));
                    });
                    console.log(` ✔ Recipes: ${counts.full} in full, ${counts.card} as cards, ${counts.hidden} hidden; ${
                        journal.length} journal entries`);
                    const result = {
                        contents: JSON.stringify({ journal, recipes }),
                        loader: "json",
                        watchDirs: dirs,
                        watchFiles: [ ...files, ...attachments.map(({ from }) => from) ],
                    };
                    baked = { result, vault };
                    return result;
                });
            }
        },
        {
            name: "typecheck-and-copy-assets",
            setup(build) {
                // the dev server rebuilds on each request after a short idle gap (eg. for sounds, fetched lazily), so
                // checks & copying are skipped while no input has changed since the last build
                let lastInputs, lastErrors = [], unchanged = false;

                // validate content, typecheck & lint (content & lint errors only block production builds)
                build.onStart(async () => {
                    const inputs = isProd ? undefined : fingerprint() + fingerprint([ LISTS ], false);
                    unchanged = inputs !== undefined && inputs === lastInputs;
                    if (unchanged) return { errors: lastErrors };
                    lastInputs = inputs;
                    console.log(" ⟳ Rebuilding...");
                    const errors = [];
                    try {
                        execSync("tsc --noEmit --project tsconfig.json", { stdio: "inherit" });
                    } catch {
                        errors.push({ text: "TypeScript type checking failed; skipping build" });
                    }
                    try {
                        execSync("eslint 'src/**/*.ts'", { stdio: "inherit" });
                    } catch {
                        if (isProd) errors.push({ text: "ESLint linting failed; skipping build" });
                        else console.log("ESLint linting failed; building anyway...");
                    }
                    const problems = await validateSite();
                    problems.forEach(problem => console.error(describe(problem)));
                    if (problems.length > 0) {
                        if (isProd) errors.push({ text: "Content validation failed; skipping build" });
                        else console.log("Content validation failed; building anyway...");
                    }
                    lastErrors = errors;
                    return { errors };
                });

                // copy static assets & subset font to glyphs used by text renderer
                build.onEnd(async result => {
                    if (result.errors.length > 0 || unchanged) return;
                    copyFileSync("index.html", "build/index.html");
                    if (existsSync("public")) cpSync("public", "build", { recursive: true }); // served from site root
                    if (!isProd) cpSync("media", "build", { recursive: true }); // in production, served from Pages
                    mkdirSync("build/fonts", { recursive: true });
                    await writeFile(
                        "build/fonts/DepartureMono.woff2",
                        await subsetToGlyphSet("src/assets/DepartureMono-Regular.otf", "src/assets/glyphs.json")
                    );
                    console.log(" ✔ Build complete");
                });
            }
        }
    ]
};

const run = async () => {
    // clean build directory
    rmSync("build", { recursive: true, force: true });
    mkdirSync("build", { recursive: true });

    if (isProd) {
        console.log("Building in production mode");
        await build(buildOptions);
    } else {
        const ctx = await context(buildOptions);
        await ctx.watch();
        await ctx.serve({ servedir: "build" });
        console.log("Serving on http://localhost:8000");
    }
};

run();