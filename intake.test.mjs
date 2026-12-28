import { describe, it } from "node:test";
import assert from "node:assert/strict";

/**
 * @param {Record<string, string|undefined|null>} fields
 * @returns {string[]} missing field keys in order
 */
function missingIntakeFields(fields) {
  /** @type {string[]} */
  const result = [];
  for (const key of ["company", "taxId", "contact"]) {
    const value = fields[key];
    if (typeof value !== "string" || !value.trim()) {
      result.push(key);
    }
  }
  return result;
}

describe("missingIntakeFields", () => {
  it("returns no keys when company, taxId and contact are filled", () => {
    const fields = {
      company: "Example A",
      taxId: "TEST-001",
      contact: "Test contact",
    };
    assert.deepStrictEqual(missingIntakeFields(fields), []);
  });

  it("flags a missing taxId while the rest are present", () => {
    const fields = {
      company: "Example B",
      contact: "Test contact",
    };
    assert.deepStrictEqual(missingIntakeFields(fields), ["taxId"]);
  });

  it("flags whitespace-only values and a missing contact", () => {
    const fields = {
      company: "   ",
      taxId: "  ",
    };
    assert.deepStrictEqual(missingIntakeFields(fields), [
      "company",
      "taxId",
      "contact",
    ]);
  });
});
