// Minimal front matter parser for runbooks (no dependencies).
// Supports: `key: value`, quoted strings, inline arrays `[a, b]`, comments.
// Reports values that YAML would reject (an unquoted value that contains ": ").

/**
 * @param {string} text Markdown file content.
 * @returns {{data: Record<string, string | string[]>, body: string, errors: string[], hasFrontMatter: boolean}}
 */
export function parseFrontMatter(text) {
  const result = {data: {}, body: text, errors: [], hasFrontMatter: false};
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(text);
  if (!match) return result;

  result.hasFrontMatter = true;
  result.body = text.slice(match[0].length);
  const lines = match[1].split(/\r?\n/);

  lines.forEach((line, index) => {
    if (!line.trim() || line.trimStart().startsWith('#')) return;
    const kv = /^([A-Za-z_][\w-]*):(?:\s+(.*))?$/.exec(line);
    if (!kv) {
      result.errors.push(`front matter line ${index + 2} is not "key: value": ${line.trim()}`);
      return;
    }
    const [, key, rawValue = ''] = kv;
    result.data[key] = parseValue(rawValue.trim(), key, result.errors);
  });
  return result;
}

function parseValue(raw, key, errors) {
  if (raw.startsWith('"') || raw.startsWith("'")) {
    const quote = raw[0];
    const end = raw.indexOf(quote, 1);
    if (end === -1) {
      errors.push(`front matter "${key}": missing closing quote`);
      return raw.slice(1);
    }
    return raw.slice(1, end);
  }
  const value = raw.replace(/\s+#.*$/, '').trim(); // trailing comment
  if (value.startsWith('[')) {
    if (!value.endsWith(']')) {
      errors.push(`front matter "${key}": inline list must end with "]"`);
      return [];
    }
    return value
      .slice(1, -1)
      .split(',')
      .map((item) => item.trim().replace(/^["']|["']$/g, ''))
      .filter(Boolean);
  }
  if (value.includes(': ')) {
    errors.push(`front matter "${key}": value contains ": " and must be quoted`);
  }
  return value;
}
