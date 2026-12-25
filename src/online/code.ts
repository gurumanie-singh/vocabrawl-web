/** No vowels, so a code can't spell anything, and nothing that looks like something else. */
const LETTERS = 'BCDFGHJKLMNPQRTVWXZ';
export const CODE_LENGTH = 6;

/** Whether a letter can be in a code. */
export const isInCodes = (letter: string): boolean => LETTERS.includes(letter);

export function newCode(): string {
  let code = '';
  while (code.length < CODE_LENGTH) {
    // Only as many as divide evenly, so no letter comes up more often than another.
    for (const byte of crypto.getRandomValues(new Uint8Array(16))) {
      if (byte < 247 && code.length < CODE_LENGTH) code += LETTERS[byte % LETTERS.length];
    }
  }
  return code;
}

/** The code in something that was typed or pasted, such as a whole link. */
export function findCode(text: string): string | null {
  const letters = text.slice(text.lastIndexOf('#') + 1).toUpperCase().replace(/[\s-]/g, '');
  return letters.length === CODE_LENGTH && [...letters].every(isInCodes) ? letters : null;
}
