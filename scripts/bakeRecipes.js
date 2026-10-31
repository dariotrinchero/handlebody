/**
 * Compile-time reader turning the recipe vault (an Obsidian vault of its own, in another repo; see "Recipes" in
 * README.md) into module data for the campfire: every recipe (a note with tags, in a folder by category, as the
 * vault's Overview.base has it), with its frontmatter & as much of its body as it may publish, rendered to HTML, &
 * every entry of the cooking journal (Journal/, one note per cook), if any.
 *
 * How much of a recipe is published follows its "Publish" field (full, card, or hidden), which defaults by its
 * Source: recipes tagged todo are hidden; those from elsewhere (a URL, a book, Instagram, or a meal kit, or citing a
 * book) are cards, giving only their ingredients & notes, & a link to the original; & the rest (eg. "Original") are
 * published in full.
 */

import { existsSync } from "fs";
import { readdir, readFile } from "fs/promises";
import { basename, extname, join, relative, resolve } from "path";
import { fileURLToPath } from "url";
import { markdownRenderer } from "./renderMarkdown.js";
import { FRONTMATTER, readFrontmatter } from "./validateContent.js";

// path of vault, from RECIPES_DIR (relative to repo root, as in CI), by default beside this repo
export const RECIPES_DIR = resolve(fileURLToPath(import.meta.url), "../..", process.env.RECIPES_DIR ?? "../recipes");

// folders of vault holding no recipes; images embedded in notes are found in IMAGES (as Obsidian puts them there)
const IMAGES = "Images";
const JOURNAL = "Journal";
const NOT_RECIPES = new Set([ "Templates", JOURNAL, IMAGES ]);

export const POLICIES = [ "full", "card", "hidden" ];

// tags saying where a recipe stands, rather than what it is, which are given fields of their own
const STATUS_TAGS = new Set([ "todo", "untried", "favourite" ]);

// sources naming meal kits (whose recipes are theirs), eg. "UCook recipe from Boyd"
const MEAL_KITS = /\b(?:ucook|hello ?fresh|daily dish|gousto|blue apron|marley spoon)\b/i;

/**
 * Convert title into slug (for URLs, & as a command), eg. "B’s Garlic Flatbread" to "bs-garlic-flatbread".
 *
 * @param title title
 * @returns slug
 */
export const slugify = title => title.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase()
    .replace(/['’]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/**
 * Decide how much of recipe is published (see above).
 *
 * @param frontmatter frontmatter of recipe
 * @param body body of recipe (markdown)
 * @param path path of recipe (for errors)
 * @returns "full", "card", or "hidden"
 */
export const policyOf = (frontmatter, body, path) => {
    const given = frontmatter.Publish;
    if (given !== undefined && given !== null) {
        if (!POLICIES.includes(given)) throw new Error(`Recipes: ${path} has Publish: ${given} (try full, card, or hidden)`);
        return given;
    }
    if ([ frontmatter.tags ?? [] ].flat().includes("todo")) return "hidden";
    const source = String(frontmatter.Source ?? "");
    const fromElsewhere = /https?:\/\//.test(source) || /instagram/i.test(source) || MEAL_KITS.test(source)
        || /["“”]|\bby\b/.test(source) // a book, eg. 'Cotter - "Café Paradiso Seasons"', or "… by Coinneach MacLeod"
        || /\[@[\w:.-]+\]/.test(body); // citing a book (eg. "[@cotterCafeParadisoSeasons2014]")
    return fromElsewhere ? "card" : "full";
};

/**
 * Split source of recipe into what to call it & where it is, eg. "https://www.bbcgoodfood.com/recipes/…" into
 * "bbcgoodfood.com" & the URL.
 *
 * @param source Source of recipe
 * @returns label & URL (if any), or undefined if no source is given
 */
export const sourceOf = source => {
    if (source === undefined || source === null || String(source).trim() === "") return undefined;
    const text = String(source).trim();
    const url = /https?:\/\/[^\s<>()\]]+/.exec(text)?.[0];
    if (!url) return { text };
    const rest = text.replace(url, "").replace(/[\s:;,(–—-]+$/, "").trim();
    let host = url;
    try {
        host = new URL(url).hostname.replace(/^www\./, "");
    } catch { /* not a URL after all; shown as it is */ }
    return { text: rest || host, url };
};

/**
 * Split body of note into sections, by its top-level ("# ") headings, outside code blocks.
 *
 * @param body body of note (markdown, without frontmatter)
 * @returns what comes before the first heading, & each section (its heading, & its markdown, heading included)
 */
const sectionsOf = body => {
    const sections = [];
    let preamble = "", fenced = false;
    for (const line of body.split(/\r?\n/)) {
        if (/^(?:```|~~~)/.test(line)) fenced = !fenced;
        const heading = fenced ? undefined : /^# (.+)$/.exec(line)?.[1].trim();
        if (heading !== undefined) sections.push({ heading, markdown: "" });
        const last = sections.at(-1);
        if (last) last.markdown += `${line}\n`;
        else preamble += `${line}\n`;
    }
    return { preamble, sections };
};

/**
 * Remove what is only for the cook from markdown: list items tagged #todo (& anything indented below them), &
 * citations (eg. " [@cotterCafeParadisoSeasons2014]").
 *
 * @param markdown markdown
 * @returns markdown, without them
 */
const privateRemoved = markdown => markdown
    .replace(/^([ \t]*)[-*+] #todo\b.*(?:\r?\n(?:\1[ \t]+.*|[ \t]*(?=\r?\n)))*(?:\r?\n|$)/gm, "")
    .replace(/[ \t]*\[@[\w:.-]+(?:;\s*@[\w:.-]+)*\]/g, "");

// whether section says nothing (eg. Notes left as "- None")
const isBlank = markdown => /^#[^\n]*\n(?:\s*(?:[-*+]\s*)?(?:none\.?|n\/a)?\s*)*$/i.test(markdown.trim() + "\n");

/**
 * Read list of strings (eg. Course) from frontmatter, ignoring empty values.
 *
 * @param value value of field
 * @returns strings
 */
const listOf = value => [ value ?? [] ].flat().filter(item => item !== null && item !== "").map(String);

/**
 * Find notes in vault, outside folders holding no recipes.
 *
 * @param dir path of vault
 * @returns paths of notes, & of folders searched (to watch for notes added or removed)
 */
const findNotes = async dir => {
    const [ notes, dirs ] = [ [], [ dir ] ];
    const visit = async (path, top) => {
        for (const entry of await readdir(path, { withFileTypes: true })) {
            if (entry.name.startsWith(".") || (top && NOT_RECIPES.has(entry.name))) continue;
            const child = join(path, entry.name);
            if (entry.isDirectory()) {
                dirs.push(child);
                await visit(child, false);
            } else if (entry.name.endsWith(".md")) notes.push(child);
        }
    };
    await visit(dir, true);
    return { dirs, notes: notes.sort() };
};

/**
 * Read titles of recipes named by wikilinks, eg. "[[Pasteis de Nata]]" (or the title alone).
 *
 * @param value value of field (eg. recipes of journal entry)
 * @returns titles
 */
const linkedTitles = value => listOf(value).map(link => link.replace(/^\[\[|\]\]$/g, "").split(/[|#]/)[0].trim());

/**
 * Read recipe vault.
 *
 * @param dir path of vault
 * @returns {Promise<{ recipes: object[], journal: object[], files: string[], dirs: string[],
 *          attachments: { from: string, to: string }[], counts: Record<string, number> }>} recipes published (in
 *          order of title), & journal entries (newest first); paths of notes & folders read (to watch for changes);
 *          images embedded in what is published (their paths, & where in build they are deployed); & how many
 *          recipes each policy covers
 */
export const bakeRecipes = async dir => {
    if (!existsSync(dir)) throw new Error(`Recipes: no recipe vault at ${dir} (set RECIPES_DIR)`);
    const { dirs, notes } = await findNotes(dir);

    // read recipes, & decide what each publishes
    const read = (await Promise.all(notes.map(async path => {
        const text = await readFile(path, "utf8");
        const frontmatter = readFrontmatter(text);
        if (frontmatter?.tags === undefined) return undefined; // not a recipe (eg. Sources & Backlog.md)
        const body = text.replace(FRONTMATTER, "");
        const title = basename(path, ".md");
        return { body, frontmatter, path, policy: policyOf(frontmatter, body, relative(dir, path)), title };
    }))).filter(Boolean);
    const slugs = new Map();
    read.forEach(recipe => {
        recipe.slug = slugify(recipe.title);
        const other = slugs.get(recipe.slug);
        if (other) throw new Error(`Recipes: "${recipe.title}" & "${other}" would share URL campfire/${recipe.slug}`);
        slugs.set(recipe.slug, recipe.title);
    });

    // wikilinks lead to windows of recipes published, & are dimmed otherwise; images go to campfire/images/
    const routes = new Map(read.filter(({ policy }) => policy !== "hidden")
        .map(({ slug, title }) => [ title, `campfire/${slug}` ]));
    const href = path => `campfire/images/${slugify(basename(path, extname(path)))}${extname(path).toLowerCase()}`;
    const render = markdownRenderer(dir, routes, {
        attachments: IMAGES, sectionDepth: 1, href, unlinked: label => `<span class="dim">${label}</span>`,
    });
    const attachments = new Map();
    const renderMarkdown = (path, markdown, options) => {
        const { attachments: embedded, html } = render(path, markdown, options);
        embedded.forEach(attachment => attachments.set(attachment, href(attachment)));
        return html;
    };

    const recipes = read.filter(({ policy }) => policy !== "hidden").map(({ body, frontmatter, path, policy, slug,
        title }) => {
        const { preamble, sections } = sectionsOf(privateRemoved(body));
        const shown = sections.filter(({ heading, markdown }) => !isBlank(markdown)
            && (policy === "full" || /^ingredients\b/i.test(heading) || /^notes$/i.test(heading)));
        const html = [
            policy === "full" && preamble.trim() ? renderMarkdown(path, preamble) : "",
            ...shown.map(({ heading, markdown }) =>
                renderMarkdown(path, markdown, { checklist: /^ingredients\b/i.test(heading) })),
        ].join("");
        const tags = listOf(frontmatter.tags);
        const entry = {
            slug,
            title,
            folder: relative(dir, path).split(/[\\/]/).length > 1 ? relative(dir, path).split(/[\\/]/)[0] : undefined,
            publish: policy,
            source: sourceOf(frontmatter.Source),
            time: frontmatter[ "Cook Time" ] ? String(frontmatter[ "Cook Time" ]) : undefined,
            servings: frontmatter.Servings ? String(frontmatter.Servings) : undefined,
            courses: listOf(frontmatter.Course),
            kinds: listOf(frontmatter[ "Meal type" ]),
            unusual: listOf(frontmatter[ "Unusual Ingredients" ]),
            vegan: frontmatter.Vegan === true,
            tags: tags.filter(tag => !STATUS_TAGS.has(tag)),
            favourite: tags.includes("favourite"),
            untried: tags.includes("untried"),
            rating: typeof frontmatter.rating === "number" ? frontmatter.rating : undefined,
            body: html,
        };
        return Object.fromEntries(Object.entries(entry).filter(([ , value ]) => value !== undefined));
    }).sort((a, b) => a.title.localeCompare(b.title));

    // read journal: one note per cook, naming recipes cooked
    const journalDir = join(dir, JOURNAL);
    const journalFiles = existsSync(journalDir)
        ? (await readdir(journalDir)).filter(name => name.endsWith(".md")).sort().map(name => join(journalDir, name))
        : [];
    const journal = await Promise.all(journalFiles.map(async path => {
        const text = await readFile(path, "utf8");
        const frontmatter = readFrontmatter(text) ?? {};
        const date = String(frontmatter.date ?? "");
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
            throw new Error(`Recipes: ${relative(dir, path)} has date: ${date || "(none)"} (eg. 2026-10-02)`);
        }
        const cooked = linkedTitles(frontmatter.recipes).map(title => {
            const slug = slugs.get(slugify(title)) === title ? slugify(title) : undefined;
            if (!slug) throw new Error(`Recipes: ${relative(dir, path)} names [[${title}]], which isn't a recipe`);
            return { slug, title, published: routes.has(title) };
        });
        const photo = frontmatter.photo ? `![[${linkedTitles(frontmatter.photo)[0]}]]\n\n` : "";
        const body = photo + privateRemoved(text.replace(FRONTMATTER, ""));
        const entry = {
            slug: slugify(basename(path, ".md")),
            date,
            recipes: cooked,
            rating: typeof frontmatter.rating === "number" ? frontmatter.rating : undefined,
            body: body.trim() ? renderMarkdown(path, body) : undefined,
        };
        return Object.fromEntries(Object.entries(entry).filter(([ , value ]) => value !== undefined));
    }));
    journal.sort((a, b) => b.date.localeCompare(a.date) || a.slug.localeCompare(b.slug));

    return {
        recipes,
        journal,
        files: [ ...notes, ...journalFiles ],
        dirs: existsSync(journalDir) ? [ ...dirs, journalDir ] : dirs,
        attachments: [ ...attachments ].sort().map(([ from, to ]) => ({ from: join(dir, from), to })),
        counts: Object.fromEntries(POLICIES.map(policy => [ policy, read.filter(r => r.policy === policy).length ])),
    };
};
