// ambient declarations required for asset file imports

declare const MEDIA_URL: string; // root URL of media/ (eg. sounds), defined at compile time by scripts/build.js

declare module "*.svg" { // QR code SVGs are baked into module data at compile time
	import type { QRData } from "types/qrRenderer";
	const value: QRData;
	export default value;
}

// frontmatter of notes in folders of content vault (content/<folder>) & of media lists (lists/<folder>; see
// LISTS_DIR) is baked into module data at compile time

declare module "lists/novels" {
	import type { Novel } from "types/content";
	const value: Novel[];
	export default value;
}

declare module "lists/films" {
	import type { Film } from "types/content";
	const value: Film[];
	export default value;
}

declare module "lists/games" {
	import type { Game } from "types/content";
	const value: Game[];
	export default value;
}

declare module "lists/boardgames" {
	import type { BoardGame } from "types/content";
	const value: BoardGame[];
	export default value;
}

declare module "lists/rankings" {
	import type { Ranking } from "types/content";
	const value: Ranking[];
	export default value;
}

declare module "content/pages" {
	import type { Page } from "types/content";
	const value: Page[];
	export default value;
}

// recipe vault (see scripts/bakeRecipes.js) is baked into module data at compile time
declare module "recipes" {
	import type { JournalEntry, Recipe } from "types/content";
	const value: { recipes: Recipe[]; journal: JournalEntry[] };
	export default value;
}
