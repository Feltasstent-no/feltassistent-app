/*
 * Comparison of shooter names read from different images. Only for comparison: the original
 * text is always kept and shown. A matching name never proves the same person on its own.
 */

export type NameMatch = 'same' | 'transliterated' | 'different';

const exactKey = (name: string) => name.normalize('NFC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('nb');

function transliteratedKey(name: string): string {
  return exactKey(name)
    .replace(/ø|oe/g, 'o')
    .replace(/æ|ae/g, 'a')
    .replace(/å|aa/g, 'a')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

export function compareShooterNames(a: string, b: string): NameMatch {
  if (exactKey(a) === exactKey(b)) return 'same';
  if (transliteratedKey(a) === transliteratedKey(b)) return 'transliterated';
  return 'different';
}
