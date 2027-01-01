/** wrangler.jsonc の中身から account_id を取り出す。コメントの中は読まない。なければ null */
export function findAccountId(jsonc: string): string | null {
  let text = "";
  let inString = false;
  for (let i = 0; i < jsonc.length; i++) {
    const c = jsonc[i];
    if (inString) {
      text += c;
      if (c === "\\") text += jsonc[++i] ?? "";
      else if (c === '"') inString = false;
    } else if (c === '"') {
      inString = true;
      text += c;
    } else if (c === "/" && jsonc[i + 1] === "/") {
      while (i + 1 < jsonc.length && jsonc[i + 1] !== "\n") i++;
    } else if (c === "/" && jsonc[i + 1] === "*") {
      const end = jsonc.indexOf("*/", i + 2);
      i = end < 0 ? jsonc.length : end + 1;
    } else {
      text += c;
    }
  }
  const m = /"account_id"\s*:\s*"([^"]+)"/.exec(text);
  return m ? m[1] : null;
}
