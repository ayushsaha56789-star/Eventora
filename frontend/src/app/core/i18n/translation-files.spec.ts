import en from '../../../../public/i18n/en.json';
import hi from '../../../../public/i18n/hi.json';

/** Every text in a translation file by its dotted key. */
function flatten(node: unknown, prefix = '', out = new Map<string, unknown>()): Map<string, unknown> {
  for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
    if (value !== null && typeof value === 'object') {
      flatten(value, `${prefix}${key}.`, out);
    } else {
      out.set(`${prefix}${key}`, value);
    }
  }
  return out;
}

function placeholders(text: unknown): string[] {
  return [...new Set([...String(text).matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map((m) => m[1]))].sort();
}

const EN = flatten(en);
const HI = flatten(hi);

/** The codes in a Hindi-only category group, such as `cat.vendor`. */
function codes(group: string): string[] {
  return [...HI.keys()].filter((k) => k.startsWith(`cat.${group}.`)).map((k) => k.slice(`cat.${group}.`.length)).sort();
}

describe('translation files', () => {
  it('give English and Hindi the same keys', () => {
    expect([...EN.keys()].filter((k) => !HI.has(k))).toEqual([]);
    expect([...HI.keys()].filter((k) => !EN.has(k) && !k.startsWith('cat.'))).toEqual([]);
  });

  it("leave category names to the server's English, with Hindi names only in hi.json", () => {
    expect([...EN.keys()].filter((k) => k.startsWith('cat.'))).toEqual([]);
    expect(codes('event').length).toBeGreaterThan(0);
    expect(codes('vendor').length).toBeGreaterThan(0);
  });

  it('give every category with a Hindi name a Hindi description too', () => {
    expect(codes('eventDesc')).toEqual(codes('event'));
    expect(codes('vendorDesc')).toEqual(codes('vendor'));
  });

  it('use the same placeholders in both languages', () => {
    const mismatched = [...EN.keys()]
      .filter((k) => HI.has(k))
      .filter((k) => placeholders(EN.get(k)).join() !== placeholders(HI.get(k)).join());
    expect(mismatched).toEqual([]);
  });

  it('have no empty texts', () => {
    const empty = [...EN, ...HI].filter(([, v]) => typeof v !== 'string' || v.trim() === '').map(([k]) => k);
    expect(empty).toEqual([]);
  });
});
