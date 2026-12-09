/**
 * Compile-time reader turning a folder of one of the site's vaults (the content vault, content/, or the media lists;
 * see "Content" & "Media lists" in README.md) into compact module data: the frontmatter of each note, keyed by its
 * filename (a slug). Bodies are left out, as they belong in windows rather than in the bundle, except those of pages &
 * ranked lists (few, & each a window of its own), which are rendered to HTML (see renderMarkdown.js).
 */

import { existsSync } from "fs";
import { readdir, readFile } from "fs/promises";
import { basename, dirname, join, resolve } from "path";
import { markdownRenderer } from "./renderMarkdown.js";
import { FRONTMATTER, isEmpty as isUnset, loadVaults, readFrontmatter } from "./validateContent.js";

// frontmatter values that say nothing, & are left out of module data (eg. "rating:" not yet filled in)
const isEmpty = value => isUnset(value) || value === false;

// types of fields holding dates (eg. "2024-06-28", "2024-05", or "2023"), which are text, even where YAML reads
// them as numbers (an unquoted year, which validation rejects)
const DATES = new Set([ "date", "partial-date" ]);

// collections whose bodies are baked too, as "body" (HTML)
const WITH_BODIES = new Set([ "pages", "rankings" ]);

/**
 * Find route of window of every note in vaults (eg. "moon-and-stars/the-cave-saramago"), for links between them
 * (also from one vault to the other).
 *
 * @param vaults path & schema of each vault, from loadVaults
 * @returns route of each note, keyed by slug (leaving out drafts)
 */
const routesOf = async vaults => {
    const routes = new Map();
    for (const { dir: vault, schema } of vaults) {
        for (const [ name, collection ] of Object.entries(schema.collections)) {
            const dir = join(vault, name);
            if (!existsSync(dir)) continue;
            for (const file of (await readdir(dir)).filter(f => f.endsWith(".md"))) {
                const frontmatter = readFrontmatter(await readFile(join(dir, file), "utf8")) ?? {};
                const slug = basename(file, ".md");
                const destination = collection.destination ?? frontmatter.destination;
                if (frontmatter.draft !== true && destination) routes.set(slug, `${destination}/${slug}`);
            }
        }
    }
    return routes;
};

/**
 * Read frontmatter of every note in folder of one of the site's vaults (see loadVaults).
 *
 * @param dir path of folder
 * @returns {Promise<{ entries: object[], files: string[], attachments: string[] }>} frontmatter of each note (with
 *          its slug, its body if baked, & without empty fields), in order of slug, leaving out drafts; paths of notes
 *          read & of the schemas (to watch for changes); & attachments embedded in bodies baked (paths from vault root,
 *          to be deployed at the same paths)
 */
export const bakeContent = async dir => {
    const contentDir = dirname(dir);
    const vaults = await loadVaults();
    const vault = vaults.find(({ dir: path }) => resolve(path) === resolve(contentDir));
    if (!vault) throw new Error(`Content: ${dir} is in neither of the site's vaults`);
    const fields = vault.schema.collections[ basename(dir) ]?.fields ?? {};
    const render = WITH_BODIES.has(basename(dir)) ? markdownRenderer(contentDir, await routesOf(vaults)) : undefined;
    const attachments = new Set();
    const files = (await readdir(dir)).filter(name => name.endsWith(".md")).sort().map(name => join(dir, name));
    const entries = await Promise.all(files.map(async path => {
        const text = await readFile(path, "utf8");
        const frontmatter = readFrontmatter(text);
        if (frontmatter === undefined) throw new Error(`Content: ${path} has no frontmatter`);
        const entry = {
            slug: basename(path, ".md"),
            ...Object.fromEntries(Object.entries(frontmatter)
                .filter(([ , value ]) => !isEmpty(value))
                .map(([ key, value ]) => [ key, DATES.has(fields[ key ]?.type) ? String(value) : value ])),
        };
        if (!render || entry.draft === true) return entry;
        const { attachments: embedded, html } = render(path, text.replace(FRONTMATTER, ""));
        embedded.forEach(attachment => attachments.add(attachment));
        return { ...entry, body: html };
    }));
    return {
        entries: entries.filter(({ draft }) => draft !== true),
        files: [ ...files, ...vaults.map(({ dir: path }) => join(path, "schema.yaml")) ],
        attachments: [ ...attachments ].sort(),
    };
};
