import { parseRecipientList } from './recipient-list';

describe('parseRecipientList', () => {
  it('single address: trimmed and lower-cased', () => {
    expect(parseRecipientList(' Uno@Example.it ')).toEqual({
      emails: ['uno@example.it'],
      invalid: [],
    });
  });

  it('comma, semicolon, spaces and new lines as separators, duplicates once', () => {
    expect(
      parseRecipientList(
        'uno@example.it, due@example.it;tre@example.it\nquattro@example.it  UNO@example.it',
      ),
    ).toEqual({
      emails: ['uno@example.it', 'due@example.it', 'tre@example.it', 'quattro@example.it'],
      invalid: [],
    });
  });

  it('display names copied from the mail client: address inside <>', () => {
    expect(
      parseRecipientList('Ufficio Tecnico <tecnico@example.it>; "Rossi, Anna" <anna@example.it>'),
    ).toEqual({
      emails: ['tecnico@example.it', 'anna@example.it'],
      invalid: [],
    });
  });

  it('invalid entries reported, empty pieces ignored', () => {
    expect(parseRecipientList('uno@example.it,, non-una-mail ; due@')).toEqual({
      emails: ['uno@example.it'],
      invalid: ['non-una-mail', 'due@'],
    });
  });

  it('long runs of spaces or brackets stay fast (no backtracking)', () => {
    const start = Date.now();
    parseRecipientList('a' + ' '.repeat(5000) + '<'.repeat(5000) + '"'.repeat(5000));
    expect(Date.now() - start).toBeLessThan(200);
  });

  it('empty text: nothing', () => {
    expect(parseRecipientList(' ,; ')).toEqual({ emails: [], invalid: [] });
  });
});
