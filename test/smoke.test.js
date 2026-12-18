import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
test("fixture contains intentional onboarding mistakes", async () => { const text = await readFile("fixture/README.md", "utf8"); assert.match(text, /docs\/setup\.md/); assert.match(text, /does-not-exist/); });
