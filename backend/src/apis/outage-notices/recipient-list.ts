import { isEmail } from 'class-validator';

export interface RecipientList {
  emails: string[];
  invalid: string[];
}

// Addresses pasted as a list: separated by commas, semicolons, spaces or new lines; duplicates once.
// "Nome Cognome" <indirizzo> or Nome <indirizzo>, as copied from a mail client: only the address stays.
// Linear patterns only (no overlapping quantifiers): the text comes from the user.
export function recipientTokens(text: string): string[] {
  return text
    .replace(/"[^"]*"/g, ' ')
    .split(/[,;\n]/)
    .flatMap((piece) => {
      const inner = /<([^<>]*)>/.exec(piece);
      return (inner ? inner[1] : piece).split(/\s+/);
    })
    .filter(Boolean);
}

export function parseRecipientList(text: string): RecipientList {
  const tokens = recipientTokens(text);
  const emails: string[] = [];
  const invalid: string[] = [];
  for (const token of tokens) {
    const email = token.toLowerCase();
    if (!isEmail(email)) invalid.push(token);
    else if (!emails.includes(email)) emails.push(email);
  }
  return { emails, invalid };
}
