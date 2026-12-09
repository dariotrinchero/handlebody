/**
 * Tests of the content validator (scripts/validateContent.js): on the cases handle's validator must also pass (kept
 * with handle, in the media lists, at handle/tests/validators.yaml; skipped without the lists), on cases of the
 * site's own collections (tests/validators.yaml), & on both vaults themselves.
 */

import assert from "assert/strict";
import { existsSync, readFileSync } from "fs";
import { join } from "path";
import { describe, test } from "node:test";
import { parse } from "yaml";
import { LISTS, checkEntry, checkValue, loadSchema, validateSite } from "../scripts/validateContent.js";

const SHARED = join(LISTS, "handle/tests/validators.yaml");
const lists = existsSync(SHARED);
const skip = lists ? false : `no media lists at ${LISTS} (set LISTS_DIR)`;

const CASES = lists ? parse(readFileSync(SHARED, "utf8")) : { parsing: [], types: {}, entries: [] };
const OWN = parse(readFileSync(new URL("validators.yaml", import.meta.url), "utf8"));
const [ listsSchema, contentSchema ] = [ lists ? await loadSchema(LISTS) : undefined, await loadSchema() ];

describe("YAML reading", { skip }, () => {
    for (const { yaml, json } of CASES.parsing)
        test(`${JSON.stringify(yaml)} reads as ${json}`, () => assert.deepEqual(parse(yaml), JSON.parse(json)));
});

describe("field types", { skip }, () => {
    for (const [ name, { field, valid, invalid } ] of Object.entries(CASES.types)) {
        for (const value of valid)
            test(`${name}: ${JSON.stringify(value)} passes`, () => assert.equal(checkValue(field, value), undefined));
        for (const value of invalid)
            test(`${name}: ${JSON.stringify(value)} fails`, () => assert.notEqual(checkValue(field, value), undefined));
    }
});

const entries = (cases, schema) => {
    for (const { collection, slug, fields, errors } of cases)
        test(`${collection}/${slug} ${JSON.stringify(fields)}`, () => {
            const fieldsWrong = [ ...new Set(checkEntry(schema, collection, slug, fields).map(({ field }) => field)) ];
            assert.deepEqual(fieldsWrong.sort(), [ ...errors ].sort());
        });
};

describe("entries of lists", { skip }, () => entries(CASES.entries, listsSchema));
describe("entries of content", () => entries(OWN.entries, contentSchema));

test("vaults are valid", { skip }, async () => assert.deepEqual(await validateSite(), []));
