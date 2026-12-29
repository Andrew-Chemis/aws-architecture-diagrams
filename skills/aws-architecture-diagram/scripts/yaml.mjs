// yaml.mjs: the YAML that CloudFormation and SAM templates are written in, with no dependency.
// Block and flow maps and lists, plain, quoted and block scalars, comments, and the short tags (!Ref, !GetAtt, !Sub).
// What it does not read (anchors, aliases, merge keys, several documents) is an error with a line number, never a guess.

export function parseYaml(text) {
  const lines = text.replace(/^\uFEFF/, '').replace(/\r?\n$/, '').split(/\r?\n/).map((raw, i) => ({ raw, no: i + 1, indent: raw.match(/^ */)[0].length }));
  let at = 0;
  const fail = (what, line = lines[Math.min(at, lines.length - 1)]) => { throw new Error(`line ${line.no}: ${what}`); };
  const blank = (l) => /^\s*(#|$)/.test(l.raw);
  const peek = () => {
    while (at < lines.length && blank(lines[at])) at++;
    const l = lines[at];
    if (l && /^ *\t/.test(l.raw)) fail('a tab in the indentation');
    return l;
  };

  // The end of a quoted string that starts at `i`.
  const quoteEnd = (s, i) => {
    for (let j = i + 1; j < s.length; j++) {
      if (s[i] === '"' && s[j] === '\\') j++;
      else if (s[j] === s[i]) { if (s[i] === "'" && s[j + 1] === "'") j++; else return j; }
    }
    return -1;
  };
  const uncomment = (s) => {
    for (let i = 0; i < s.length; i++) {
      if ((s[i] === '"' || s[i] === "'") && (i === 0 || /[\s[{,:]/.test(s[i - 1]))) { const e = quoteEnd(s, i); if (e < 0) return s; i = e; }
      else if (s[i] === '#' && (i === 0 || /\s/.test(s[i - 1]))) return s.slice(0, i).trimEnd();
    }
    return s.trimEnd();
  };
  // Where a block key ends: `key:` followed by a space or the end of the line. -1 when the text is not a key.
  const keyEnd = (s) => {
    let i = 0;
    if (s[0] === '"' || s[0] === "'") { i = quoteEnd(s, 0) + 1; if (!i) return -1; return /^\s*:(\s|$)/.test(s.slice(i)) ? s.indexOf(':', i) : -1; }
    if (/^[[{!&*|>%@`]/.test(s)) return -1;
    for (; i < s.length; i++) {
      if (s[i] === ':' && (i + 1 === s.length || /\s/.test(s[i + 1]))) return i;
      if (s[i] === '#' && /\s/.test(s[i - 1] || '')) return -1;
    }
    return -1;
  };

  const ESC = { n: '\n', t: '\t', r: '\r', 0: '\0', '"': '"', '\\': '\\', '/': '/', ' ': ' ', e: '\x1b', b: '\b', a: '\x07', f: '\f', v: '\v', N: '\x85', _: '\xa0', L: '\u2028', P: '\u2029' };
  const unquote = (s) => s[0] === "'" ? s.slice(1, -1).replace(/''/g, "'")
    : s.slice(1, -1).replace(/\\(?:x([\da-f]{2})|u([\da-f]{4})|U([\da-f]{8})|(.))/gi, (_, x, u, U, c) => (c ? ESC[c] ?? fail(`unknown escape \\${c}`) : String.fromCodePoint(parseInt(x || u || U, 16))));
  // Quoted text over several lines: a break is a space, each empty line a newline, and `\` at the end of a line joins it to the next.
  const folded = (s) => unquote((s[0] === '"' ? s.replace(/(?<!\\)((?:\\\\)*)\\\n[ \t]*/g, '$1') : s).replace(/(?<!\\)[ \t]*\n((?:[ \t]*\n)*)[ \t]*/g, (_, n) => n.replace(/[^\n]/g, '') || ' '));
  const plain = (s) => {
    if (/^(~|null|Null|NULL|)$/.test(s)) return null;
    if (/^(true|True|TRUE)$/.test(s)) return true;
    if (/^(false|False|FALSE)$/.test(s)) return false;
    if (/^[-+]?(\d+(\.\d*)?|\.\d+)(e[-+]?\d+)?$/i.test(s) && !/^[-+]?0\d/.test(s)) return Number(s);
    return s;
  };
  const tagged = (tag, value) => {
    const name = tag.slice(1);
    if (tag.startsWith('!!') || !name) return tag === '!!str' ? String(value ?? '') : value;
    if (name === 'Ref' || name === 'Condition') return { [name]: value };
    if (name === 'GetAtt' && typeof value === 'string') { const dot = value.indexOf('.'); return { 'Fn::GetAtt': dot < 0 ? [value] : [value.slice(0, dot), value.slice(dot + 1)] }; }
    return { [`Fn::${name}`]: value };
  };
  const TAG = /^(!!?[\w:]*)(?:\s+|$)/;
  const set = (map, k, v) => { if (k === '<<') fail('a merge key (<<) is not read'); Object.defineProperty(map, k, { value: v, enumerable: true, configurable: true, writable: true }); };

  // Flow style, which may run over several lines: `more` adds the next line when the text ends too early.
  function flow(first) {
    let s = first, i = 0;
    const more = () => { if (at >= lines.length) fail('an unclosed [ or {'); s += ` ${uncomment(lines[at++].raw.trim())}`; };
    const skip = () => { for (;;) { while (/\s/.test(s[i] || '')) i++; if (i < s.length) return; more(); } };
    const value = () => {
      skip();
      const tag = s.slice(i).match(/^!!?[\w:]*(?=[\s[{"'])/)?.[0];
      if (tag) { i += tag.length; return tagged(tag, value()); }
      if (s[i] === '[') {
        const out = []; i++;
        for (;;) {
          skip();
          if (s[i] === ']') { i++; return out; }
          const v = value(); skip();
          if (s[i] === ':') { i++; const m = {}; set(m, String(v), value()); out.push(m); skip(); } else out.push(v);
          if (s[i] === ',') i++; else if (s[i] !== ']') fail('expected , or ] in a list');
        }
      }
      if (s[i] === '{') {
        const out = {}; i++;
        for (;;) {
          skip();
          if (s[i] === '}') { i++; return out; }
          const k = value(); skip();
          if (s[i] === ':') { i++; skip(); set(out, String(k), s[i] === ',' || s[i] === '}' ? null : value()); skip(); } else set(out, String(k), null);
          if (s[i] === ',') i++; else if (s[i] !== '}') fail('expected , or } in a map');
        }
      }
      if (s[i] === '"' || s[i] === "'") {
        let e, grew = false;
        while ((e = quoteEnd(s, i)) < 0) { if (at >= lines.length) fail('an unclosed quote'); s += `\n${lines[at++].raw}`; grew = true; }
        if (grew) s = s.slice(0, e + 1) + uncomment(s.slice(e + 1)); // the added lines still hold their comments
        const v = folded(s.slice(i, e + 1)); i = e + 1; return v;
      }
      if (/[&*]/.test(s[i])) fail('anchors and aliases are not read');
      const start = i;
      while (i < s.length && !/[,\]}[{]/.test(s[i]) && !(s[i] === ':' && /[\s,\]}]|^$/.test(s[i + 1] || ''))) i++;
      return plain(s.slice(start, i).trim());
    };
    const v = value();
    if (s.slice(i).trim()) fail(`unexpected text after a value: ${s.slice(i).trim().slice(0, 30)}`);
    return v;
  }

  // A | or > scalar; its lines are the ones indented past `parent`.
  function block(head, parent) {
    if (!/^[|>](?:[-+]?\d?|\d[-+]?)$/.test(head)) fail(`cannot read ${head}`);
    const style = head[0], chomp = head.match(/[-+]/)?.[0], given = head.match(/\d/)?.[0];
    let indent = given ? parent + Number(given) : -1;
    const out = [];
    for (; at < lines.length; at++) {
      const l = lines[at];
      if (!l.raw.trim() && (indent < 0 || l.raw.length <= indent)) { out.push(''); continue; }
      if (indent < 0) { if (l.indent <= parent) break; indent = l.indent; }
      if (l.indent < indent) break;
      out.push(l.raw.slice(indent));
    }
    let end = out.length;
    while (end && out[end - 1] === '') end--;
    const body = out.slice(0, end), tail = out.length - end;
    let s = '';
    if (style === '|') s = body.join('\n');
    else for (let i = 0, last = false; i < body.length; i++) { // folded: one line break is a space, except beside an indented line
      const deep = /^\s/.test(body[i]);
      if (i === 0) s = body[i];
      else if (body[i] === '') s += '\n';
      else { let k = i - 1; while (k >= 0 && body[k] === '') k--; const gap = i - 1 - k; s += (gap && !(deep || last) ? '' : deep || last ? '\n' : k < 0 ? '' : ' ') + body[i]; }
      if (body[i] !== '') last = deep;
    }
    if (chomp === '-' || (!end && chomp !== '+')) return s;
    return chomp === '+' ? s + '\n'.repeat(tail + (end ? 1 : 0)) : `${s}\n`;
  }

  // A value whose text starts on the current line (already consumed) at `s`; `parent` is the indent of the key or dash that holds it.
  function inline(s, parent, inMap) {
    const tag = s.match(TAG)?.[1];
    if (tag) return tagged(tag, inline(uncomment(s.slice(s.match(TAG)[0].length)).trim(), parent, inMap));
    if (/^[|>]/.test(s)) return block(uncomment(s), parent);
    if (/^[&*]/.test(s)) fail('anchors and aliases are not read', lines[at - 1]);
    s = uncomment(s);
    if (!s) return node(parent, inMap);
    if (s[0] === '[' || s[0] === '{') return flow(s);
    if (s[0] === '"' || s[0] === "'") {
      let e, joined = s;
      if (quoteEnd(s, 0) < 0) { const { raw } = lines[at - 1]; joined = raw.slice(raw.lastIndexOf(s)); } // with the spaces at its end
      while ((e = quoteEnd(joined, 0)) < 0) { if (at >= lines.length) fail('an unclosed quote'); joined += `\n${lines[at++].raw}`; }
      if (uncomment(joined.slice(e + 1)).trim()) fail('unexpected text after a quoted value', lines[at - 1]);
      return folded(joined.slice(0, e + 1));
    }
    let multi = false;
    for (let l = peek(); l && l.indent > parent; l = peek()) { // a plain scalar carried over to deeper lines
      if (keyEnd(l.raw.trim()) >= 0) fail('a key where a value continues');
      s += ` ${uncomment(l.raw.trim())}`; at++; multi = true;
    }
    if (!multi && keyEnd(s) >= 0) fail('a map on the line of its key', lines[at - 1]);
    return multi ? s : plain(s);
  }

  // The map or list that starts on the next line, if it is indented past `parent` (a list under a key may share the key's indent).
  function node(parent, inMap) {
    const l = peek();
    const isItem = (x) => /^-(\s|$)/.test(x.raw.slice(x.indent));
    if (!l || l.indent < parent || (l.indent === parent && !(inMap && isItem(l)))) return null;
    if (isItem(l)) return list(l.indent);
    if (keyEnd(l.raw.trim()) >= 0) return map(l.indent);
    at++;
    return inline(l.raw.trim(), parent, false);
  }
  function list(indent) {
    const out = [];
    for (let l = peek(); l && l.indent === indent && /^-(\s|$)/.test(l.raw.slice(indent)); l = peek()) {
      const rest = l.raw.slice(indent + 1), text = rest.trim();
      if (text && (keyEnd(text) >= 0 || /^-(\s|$)/.test(text))) { // `- key: value`: the item is a map that starts here
        const inner = indent + 1 + rest.match(/^\s*/)[0].length;
        lines[at] = { raw: ' '.repeat(inner) + text, no: l.no, indent: inner };
        out.push(node(indent, false));
      } else { at++; out.push(inline(text, indent, false)); }
    }
    const l = peek();
    if (l && l.indent > indent) fail('unexpected indentation');
    return out;
  }
  function map(indent) {
    const out = {};
    for (let l = peek(); l && l.indent === indent; l = peek()) {
      const s = l.raw.trim(), end = keyEnd(s);
      if (end < 0) { if (/^-(\s|$)/.test(s)) break; fail(`expected "key: value", found ${s.slice(0, 40)}`); }
      const raw = s.slice(0, end).trim(), k = /^["']/.test(raw) ? unquote(raw) : raw;
      if (Object.hasOwn(out, k)) fail(`${k} appears twice`);
      at++;
      set(out, k, inline(s.slice(end + 1).trim(), indent, true));
    }
    const l = peek();
    if (l && l.indent > indent) fail('unexpected indentation');
    return out;
  }

  if (peek()?.raw.startsWith('%')) fail('directives are not read');
  if (/^---(\s|$)/.test(peek()?.raw || '')) at++;
  const doc = node(-1, false);
  if (/^\.\.\.\s*$/.test(peek()?.raw || '')) at++;
  if (peek()) fail(/^---/.test(peek().raw) ? 'more than one document' : 'unexpected text');
  return doc;
}
