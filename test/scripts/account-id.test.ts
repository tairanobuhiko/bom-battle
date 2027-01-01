import { describe, expect, it } from "vitest";
import { findAccountId } from "../../scripts/account-id";

describe("公開の前の確認", () => {
  it("account_id が書いてあれば返し、なければ null", () => {
    expect(findAccountId('{\n  "name": "x", // メモ\n  "account_id": "abc123",\n}')).toBe("abc123");
    expect(findAccountId('{ "name": "x" }')).toBeNull();
    expect(findAccountId('{\n  // "account_id": "old",\n  "name": "x"\n}')).toBeNull();
    expect(findAccountId('{ "account_id": "" }')).toBeNull();
    expect(findAccountId('{ "vars": { "URL": "https://a.example" }, "account_id": "z9" }')).toBe("z9");
  });
});
