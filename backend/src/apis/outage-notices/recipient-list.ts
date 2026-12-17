import { isEmail } from 'class-validator';

export interface RecipientList {
  emails: string[];
  invalid: string[];
}

// "Nome Cognome" <indirizzo> or Nome <indirizzo>, as copied from a mail client: only the address stays.
const DISPLAY_NAME = /(?:"[^"]*"|[^,;<>\n"]*)\s*<([^<>]*)>/g;

// Addresses pasted as a list: separated by commas, semicolons, spaces or new lines; duplicates once.
export function parseRecipientList(text: string): RecipientList {
  const tokens = text
    .replace(DISPLAY_NAME, ' $1 ')
    .split(/[,;\s]+/)
    .filter(Boolean);
  const emails: string[] = [];
  const invalid: string[] = [];
  for (const token of tokens) {
    const email = token.toLowerCase();
    if (!isEmail(email)) invalid.push(token);
    else if (!emails.includes(email)) emails.push(email);
  }
  return { emails, invalid };
}
