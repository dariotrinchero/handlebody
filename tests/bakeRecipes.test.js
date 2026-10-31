/**
 * Tests of the recipe baker (scripts/bakeRecipes.js): which recipes are published, & how much of each, on a small
 * vault made for the purpose (so that they run without the recipe vault, as in CI before it is checked out).
 */

import assert from "assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { dirname, join } from "path";
import { after, describe, test } from "node:test";
import { bakeRecipes, policyOf, slugify, sourceOf } from "../scripts/bakeRecipes.js";

const recipe = (fields, body = "# Ingredients\n\n- flour\n\n# Method\n\n1. Bake.\n\n# Notes\n\n- None\n") =>
    `---\n${fields}\ntags:\n  - bread\n---\n${body}`;

const VAULT = {
    "Bread/Plain Loaf.md": recipe("Source: Original\nCook Time: 1h + 1 day resting time\nVegan: true", [
        "![[loaf.png]]",
        "# Ingredients\n\n- 500g flour\n\n## For the glaze\n\n- 1 egg",
        "# Method\n\n1. Knead.\n2. Bake; serve with [[Butter Board]] or [[Secret Jam|jam]].",
        "# Notes\n\n- #todo try rye\n  - and spelt\n- Good toasted.",
    ].join("\n\n")),
    "Bread/Butter Board.md": recipe("Source: https://www.example.com/butter-board\nCourse:\n  - starter",
        "# Ingredients\n\n- butter\n\n# Method\n\n1. Spread.\n\n# Notes\n\n- From a book [@someBook2020].\n"),
    "Bread/Secret Jam.md": `---\nSource: Original\ntags:\n  - todo\n---\n# Ingredients\n\n- fruit\n`,
    "Bread/Not a Recipe.md": "Just some notes.\n",
    "Images/loaf.png": "",
    "Journal/2026-10-02 Loaf.md": `---\ndate: 2026-10-02\nrecipes:\n  - "[[Plain Loaf]]"\nrating: 4\n---\nCrusty.\n`,
    "Templates/Recipe.md": recipe("Source:"),
};

const dir = mkdtempSync(join(tmpdir(), "recipes-"));
for (const [ path, text ] of Object.entries(VAULT)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), text);
}
after(() => rmSync(dir, { recursive: true, force: true }));
const baked = await bakeRecipes(dir);
const bySlug = slug => baked.recipes.find(r => r.slug === slug);

describe("publishing policy", () => {
    const cases = [
        [ { Source: "Original" }, "full" ],
        [ { Source: "Nicolle Janse van Rensberg" }, "full" ],
        [ { Source: "https://www.bbcgoodfood.com/recipes/x" }, "card" ],
        [ { Source: "@sophsplantkitchen on Instagram" }, "card" ],
        [ { Source: "UCook recipe from Boyd" }, "card" ],
        [ { Source: 'Cotter - "Café Paradiso Seasons"' }, "card" ],
        [ { Source: "Adapted from The Hebridean Baker by Coinneach MacLeod" }, "card" ],
        [ { Source: "Original", tags: [ "todo" ] }, "hidden" ],
        [ { Source: "https://example.com", Publish: "full" }, "full" ],
    ];
    for (const [ frontmatter, policy ] of cases)
        test(`${JSON.stringify(frontmatter)} is ${policy}`, () => assert.equal(policyOf(frontmatter, "", "x.md"), policy));
    test("citing a book makes a card", () => assert.equal(policyOf({ Source: "Original" }, "see [@cotter2014]"), "card"));
    test("unknown Publish fails", () => assert.throws(() => policyOf({ Publish: "draft" }, "", "x.md")));
});

describe("helpers", () => {
    test("slugs", () => {
        assert.equal(slugify("B’s Garlic Flatbread"), "bs-garlic-flatbread");
        assert.equal(slugify("Gnocchi à la Java Bistro"), "gnocchi-a-la-java-bistro");
        assert.equal(slugify("Kale, Taleggio, & Hot Honey Pizza"), "kale-taleggio-hot-honey-pizza");
    });
    test("sources", () => {
        assert.deepEqual(sourceOf("https://www.example.com/a"), { text: "example.com", url: "https://www.example.com/a" });
        assert.deepEqual(sourceOf("Original"), { text: "Original" });
        assert.equal(sourceOf(null), undefined);
    });
});

describe("baked vault", () => {
    test("only recipes are read, & hidden ones left out", () =>
        assert.deepEqual(baked.recipes.map(({ slug }) => slug), [ "butter-board", "plain-loaf" ]));
    test("counts per policy", () => assert.deepEqual(baked.counts, { full: 1, card: 1, hidden: 1 }));

    test("full recipe has everything but private notes", () => {
        const { body, publish, time, vegan } = bySlug("plain-loaf");
        assert.equal(publish, "full");
        assert.equal(time, "1h + 1 day resting time");
        assert.equal(vegan, true);
        assert.match(body, /<img src="campfire\/images\/loaf\.png"/);
        assert.match(body, /<ul class="checklist"><li><label><input type="checkbox" \/><span>500g flour<\/span>/);
        assert.match(body, /<h4>For the glaze<\/h4>/);
        assert.match(body, /<span class="dim">## <\/span>Method/);
        assert.match(body, /<a href="#campfire\/butter-board">Butter Board<\/a>/);
        assert.match(body, /<span class="dim">jam<\/span>/); // hidden recipe, so not linked
        assert.doesNotMatch(body, /todo|rye|spelt/);
        assert.match(body, /Good toasted\.<\/li>/);
    });

    test("card has ingredients & notes alone, without citations", () => {
        const { body, publish, source } = bySlug("butter-board");
        assert.equal(publish, "card");
        assert.deepEqual(source, { text: "example.com", url: "https://www.example.com/butter-board" });
        assert.match(body, /butter/);
        assert.doesNotMatch(body, /Method|Spread\.|@someBook/);
        assert.match(body, /From a book\.<\/li>/);
    });

    test("images embedded are deployed", () =>
        assert.deepEqual(baked.attachments, [ { from: join(dir, "Images/loaf.png"), to: "campfire/images/loaf.png" } ]));

    test("journal", () => assert.deepEqual(baked.journal, [ {
        slug: "2026-10-02-loaf", date: "2026-10-02", rating: 4, body: "<p>Crusty.</p>\n",
        recipes: [ { slug: "plain-loaf", title: "Plain Loaf", published: true } ],
    } ]));
});
