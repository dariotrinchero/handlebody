// notes of the content vault (see content/) & of the media lists (see LISTS_DIR), as baked by scripts/bakeContent.js:
// frontmatter only, without empty fields or drafts

// any note
interface Note {
    slug: string;        // filename, eg. "the-cave-saramago"
    title: string;
    aliases?: string[];
}

export type ReadingStatus = "to-read" | "reading" | "paused" | "read" | "dnf";
export type WatchingStatus = "to-watch" | "watching" | "paused" | "watched" | "dnf";
// "endless": played, but with nothing to finish (eg. Minecraft)
export type PlayingStatus = "to-play" | "playing" | "paused" | "endless" | "played" | "dnf";
// "played": played at all, as board games are made to be played again
export type BoardGameStatus = "to-play" | "played";

// fields shared by novels, nonfiction, films, games & board games
interface Tracked<Status> extends Note {
    status: Status;
    rating?: number;     // 1–5, in quarter steps
    shortlist?: boolean;
    "recommended-by"?: string; // initials
    tags?: string[];
}

// fields of what's started & finished (all but board games, which are played again & again)
interface Finished<Status> extends Tracked<Status> {
    started?: string;    // as precise as known, eg. "2024-06-28", "2024-05", or "2023"
    finished?: string;
}

// novel (or play, or short stories), from novels/ of media lists
export interface Novel extends Finished<ReadingStatus> {
    author?: string;
    translator?: string;
    series?: string;
    "series-number"?: number; // place in series: 0 for a prequel, 2.5 between books 2 & 3
    year?: number;
    isbn?: string;
    pages?: number;
    cover?: string;
    owned?: boolean | "wishlist"; // wishlist: not owned, but wanted
}

// film, series, or anime, from films/ of media lists
export interface Film extends Finished<WatchingStatus> {
    kind?: "film" | "series" | "anime";
    year?: number;
    director?: string;   // or creator, of series
    tmdb?: string;
    poster?: string;
}

// video game, from games/ of media lists
export interface Game extends Finished<PlayingStatus> {
    year?: number;
    developer?: string;
    platform?: string;   // what it was played on
    igdb?: string;       // slug on IGDB
    cover?: string;
    owned?: boolean | "wishlist"; // wishlist: not owned, but wanted
}

// board game (or card game, or other tabletop game), from boardgames/ of media lists
export interface BoardGame extends Tracked<BoardGameStatus> {
    year?: number;
    designer?: string;
    players?: string;    // how many can play, eg. "2–4"
    bgg?: string | number; // id on BoardGameGeek
    cover?: string;
    owned?: boolean | "wishlist"; // wishlist: not owned, but wanted
    "first-played"?: string; // as precise as known (as started is)
}

// standalone page (eg. a packlist), from content/pages/
export interface Page extends Note {
    destination?: string; // name of destination in whose menu page appears, eg. "moon-and-stars"
    menu?: string;        // label of its own entry in menu of destination, if any, eg. "eek! a rat!!"
    commands?: string[];  // commands (besides its slug) opening it from menu of destination, eg. ["eek", "rat"]
    body: string;         // HTML of body (see scripts/renderMarkdown.js)
}

// ranked list (eg. favourite films), from rankings/ of media lists, shown by moon & stars
export interface Ranking extends Note {
    body: string;         // HTML of body (see scripts/renderMarkdown.js)
}

// recipe of recipe vault (a vault of its own; see scripts/bakeRecipes.js), as published: in full, or as a card
// (ingredients & notes alone, linking to its source)
export interface Recipe {
    slug: string;        // from title, eg. "pasteis-de-nata"
    title: string;       // filename in vault, eg. "Pasteis de Nata"
    folder?: string;     // category in vault, eg. "Dessert"
    publish: "full" | "card";
    source?: { text: string; url?: string }; // eg. "Original", or a site's name & its URL
    time?: string;       // eg. "1h + 4h soaking time"
    servings?: string;   // eg. "2-3", or "12 buns"
    courses: string[];   // eg. ["main"], or ["side", "component"]
    kinds: string[];     // meal types, eg. ["curry"]
    unusual: string[];   // unusual ingredients, eg. ["paneer"]
    vegan: boolean;
    tags: string[];      // without todo, untried & favourite, which are fields of their own
    favourite: boolean;
    untried: boolean;
    rating?: number;     // 1–5, in quarter steps
    body: string;        // HTML of body, as published (see scripts/renderMarkdown.js)
}

// entry of cooking journal (in Journal/ of recipe vault): one cook, of one or more recipes
export interface JournalEntry {
    slug: string;        // from filename, eg. "2026-10-02-pasteis-de-nata"
    date: string;        // eg. "2026-10-02"
    recipes: { slug: string; title: string; published: boolean }[];
    rating?: number;
    body?: string;       // HTML of body (with photo, if any)
}
