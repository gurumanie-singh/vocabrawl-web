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

/** What gets someone into a room, like a ticket. */
export interface Ticket {
  code: string;
  /** When the room was opened, in milliseconds since 1970. It's only known from a link, and older links don't say. */
  openedAt: number | null;
}

const MINUTE = 60_000, DAY = 86_400_000;

/** What a link ends with: the code, and when the room was opened. */
export const ticketText = ({ code, openedAt }: Ticket): string => (openedAt === null ? code : `${code}.${Math.floor(openedAt / MINUTE).toString(36)}`);

/** The ticket in something that was typed or pasted, such as a whole link. */
export function findTicket(text: string): Ticket | null {
  const [letters = '', time = ''] = text.trim().slice(text.trim().lastIndexOf('#') + 1).split('.');
  const code = letters.toUpperCase().replace(/[\s-]/g, '');
  if (code.length !== CODE_LENGTH || ![...code].every(isInCodes)) return null;
  return { code, openedAt: /^[0-9a-z]{4,7}$/i.test(time) ? parseInt(time, 36) * MINUTE : null };
}

/** Links and codes work for a day. An old one leads to a room that everybody has left. */
export const isExpired = (openedAt: number, now = Date.now()): boolean => now - openedAt > DAY;
