import {groupImportIssues} from './import-issues';

describe('groupImportIssues', () => {
  it('stesso tipo, testo e pattern = una voce; il resto separato, in ordine', () => {
    const issue = (id: number, type: string, detail: string, pattern: string | null = null) => ({id, type, detail, pattern});
    const groups = groupImportIssues([
      issue(1, 'PDF_DATA_MISSING', 'letture', 'A2A'),
      issue(2, 'CIG_MISMATCH', 'CIG X'),
      issue(3, 'PDF_DATA_MISSING', 'letture', 'A2A'),
      issue(4, 'PDF_DATA_MISSING', 'letture', 'ACA'),
    ]);
    expect(groups.map((g) => g.items.map((i) => i.id))).toEqual([[1, 3], [2], [4]]);
    expect(groups[0].pattern).toBe('A2A');
  });
});
