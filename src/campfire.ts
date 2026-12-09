import type { JournalEntry, Recipe } from "types/content";
import type { Line, RGB } from "types/global";
import type { MenuSection } from "shell";
import type { WindowContent } from "window";

import { DIM, FG } from "palette";
import { escapeHtml, stars } from "window";

import COOKBOOK from "recipes";

const { journal: JOURNAL, recipes: RECIPES } = COOKBOOK;
const BY_SLUG = new Map(RECIPES.map(recipe => [recipe.slug, recipe]));

// tabs of cookbook, by course (as in Overview.base of recipe vault), each shown only if it has recipes
const COURSES: [string, string][] = [
    ["main", "mains"], ["side", "sides"], ["dessert", "desserts"], ["starter", "starters"],
    ["component", "components"], ["drink", "drinks"],
];

// marks of recipes that are vegan, & those not yet tried, each in a colour of its own
const VEGAN_MARK = `<span class="vegan">vegan</span>`;
const UNTRIED_MARK = `<span class="untried">untried</span>`;

/**
 * Get menu of campfire: cookbook & journal, then favourite recipes (starred, beside icon where there is room).
 *
 * @param accent accent colour of campfire
 * @returns sections of menu
 */
export const campfireMenu = (accent: RGB): MenuSection[] => {
    const favourites = RECIPES.filter(({ favourite }) => favourite);
    return [
        {
            entries: ["cookbook", "journal"].map(name => ({ label: [{ color: accent, text: name }], name })),
        },
        ...favourites.length === 0 ? [] : [{
            aside: true,
            entries: favourites.map(({ slug, title }) => ({
                label: [{ color: FG, text: title.toLowerCase() }],
                marker: { color: accent, text: "★ " },
                name: slug,
            })),
            heading: [{ color: DIM, text: "favourites:" }],
        }],
    ];
};

/**
 * Get lines describing campfire, shown above its menu.
 *
 * @returns lines of description
 */
export const campfireIntro = (): Line[] => [
    [{ color: DIM, text: "touch: mmmm, flambe!" }],
    [],
];

/**
 * Shorten cooking time for index, eg. "1h + 4h soaking time" to "1h+", & "2.5h (see notes)" to "2.5h".
 *
 * @param time cooking time
 * @returns short cooking time
 */
const shortTime = (time: string): string => {
    const start = /^~?\s*[\d.]+\s*(?:(?:-|to)\s*[\d.]+\s*)?(?:h|hr|hrs|hours?|min|mins|minutes?)(?:\s*[\d.]+\s*min)?/i
        .exec(time)?.[0];
    if (start === undefined) return time;
    return start.replace(/\s+/g, "") + (time.slice(start.length).includes("+") ? "+" : "");
};

/**
 * Describe servings of recipe, eg. "2-3" as "serves 2-3", but "12 buns" as it is.
 *
 * @param servings servings
 * @returns HTML of servings (or empty if not applicable)
 */
const servingsText = (servings: string): string => {
    if (/^n\/a$/i.test(servings.trim())) return "";
    const people = /^(?:roughly |~)?\d+(?:\s*(?:-|to)\s*\d+)?(?:,|$)/.test(servings);
    return escapeHtml(people ? `serves ${servings}` : servings);
};

/**
 * Get journal entries of recipe.
 *
 * @param slug slug of recipe
 * @returns entries naming recipe, newest first
 */
const cooksOf = (slug: string): JournalEntry[] =>
    JOURNAL.filter(({ recipes }) => recipes.some(recipe => recipe.slug === slug));

/**
 * Get HTML of entry of cookbook: title (linking to window of recipe), & at right its meal types, cooking time, &
 * whether it is vegan or untried.
 *
 * @param recipe recipe
 * @returns HTML of entry
 */
const indexEntry = ({ kinds, slug, time, title, untried, vegan }: Recipe): string => {
    const byline = kinds.join(", ");
    const details = [
        time === undefined ? "" : escapeHtml(shortTime(time)),
        vegan ? VEGAN_MARK : "",
        untried ? UNTRIED_MARK : "",
    ].filter(Boolean);
    return `<li data-title="${escapeHtml(title)}" data-byline="${escapeHtml(byline)}">`
        + `<a href="#campfire/${slug}">${escapeHtml(title)}</a><span class="dim"><span class="byline">${
            escapeHtml(byline)}</span>${details.map(detail => `<span> · ${detail}</span>`).join("")}</span></li>`;
};

/**
 * Get HTML of body of cookbook: a filter box over tabs of recipes by course (all of them first), each under its own
 * heading where tabs aren't shown (eg. without scripts).
 *
 * @returns HTML of body
 */
const cookbookBody = (): string => {
    const panels = [
        { id: "all", label: "all", recipes: RECIPES },
        ...COURSES.map(([course, label]) => ({
            id: course, label, recipes: RECIPES.filter(({ courses }) => courses.includes(course)),
        })).filter(({ recipes }) => recipes.length > 0),
    ];
    return `
        <h2>Cookbook</h2>
        <label class="filter"><span class="dim">grep</span><input type="search" placeholder=""
            aria-label="Find recipes" autocomplete="off" spellcheck="false" /></label>
        <div class="tabs" role="tablist" hidden>${panels.map(({ id, label, recipes }, i) => `
            <button role="tab" id="tab-${id}" aria-controls="panel-${id}" aria-selected="${(i === 0).toString()}"
                >${label} <span class="count">${recipes.length.toString()}</span></button>`).join("")}
        </div>
        ${panels.map(({ id, label, recipes }) => `
            <section class="tab-panel" role="tabpanel" id="panel-${id}" aria-labelledby="tab-${id}">
                <h3><span class="dim">## </span>${label}</h3>
                ${recipes.length === 0 ? `<p class="dim">none</p>` : `
                    <ul class="index">${recipes.map(indexEntry).join("")}</ul>
                    <p class="dim no-matches">no matches</p>`}
            </section>`).join("")}`;
};

/**
 * Get HTML of link to page elsewhere, in brackets.
 *
 * @param url URL
 * @param text text of link
 * @returns HTML of link
 */
const external = (url: string, text: string): string =>
    `<a href="${escapeHtml(url)}" target="_blank" rel="noopener">[${escapeHtml(text)}]</a>`;

/**
 * Get HTML of body of recipe window: its title & meta line (time, servings, whether vegan or untried, rating, &
 * tags), its body as published, how often it has been cooked, & where it came from.
 *
 * @param recipe recipe
 * @returns HTML of body
 */
const recipeBody = (recipe: Recipe): string => {
    const { body, publish, rating, servings, source, tags, time, title, untried, vegan } = recipe;
    const cooks = cooksOf(recipe.slug);
    const meta = [
        time && escapeHtml(time),
        servings && servingsText(servings),
        vegan && VEGAN_MARK,
        untried && UNTRIED_MARK,
        cooks.length > 0 && `cooked ${cooks.length.toString()}×`,
        rating !== undefined && stars(rating),
        tags.length > 0 && `<span class="accent">${tags.map(tag => `#${escapeHtml(tag)}`).join(" ")}</span>`,
    ].filter(Boolean);
    const from = source?.url ? external(source.url, source.text) : source && escapeHtml(source.text);
    const credit = publish === "card"
        ? `<p class="dim">Ingredients &amp; notes only; for the method, see ${from ?? "the original"}.</p>`
        : from === undefined ? "" : `<p class="dim">Source: ${from}</p>`;
    return `
        <h2>${escapeHtml(title)}</h2>
        <p class="dim">${meta.join(" · ")}</p>
        ${body}
        ${cooks.length === 0 ? "" : `
            <h3><span class="dim">## </span>Cooked</h3>
            <ul>${cooks.map(({ date, rating: score }) => `<li><a href="#campfire/journal">${date}</a>${
                score === undefined ? "" : ` ${stars(score)}`}</li>`).join("")}</ul>`}
        ${credit}`;
};

/**
 * Get HTML of body of journal: its entries, newest first, each dated & naming its recipes (linking to those
 * published).
 *
 * @returns HTML of body
 */
const journalBody = (): string => `
    <h2>Journal</h2>
    ${JOURNAL.length === 0 ? `<p class="dim">nothing cooked yet</p>` : JOURNAL.map(({ body, date, rating, recipes }) => `
        <h3><span class="dim">${date} · </span>${recipes.map(({ published, slug, title }) => published
            ? `<a href="#campfire/${slug}">${escapeHtml(title)}</a>`
            : escapeHtml(title)).join(", ")}${rating === undefined ? "" : ` ${stars(rating)}`}</h3>
        ${body ?? ""}`).join("")}`;

/**
 * Get contents of window opened from campfire.
 *
 * @param name name of item (menu entry, or recipe)
 * @returns contents of window (or undefined if there is no such item)
 */
export const campfireWindow = (name: string): WindowContent | undefined => {
    if (name === "cookbook") return { body: cookbookBody(), title: "campfire/cookbook" };
    if (name === "journal") return { body: journalBody(), title: "campfire/journal" };
    const recipe = BY_SLUG.get(name);
    return recipe && { body: recipeBody(recipe), title: `campfire/${name}` };
};
