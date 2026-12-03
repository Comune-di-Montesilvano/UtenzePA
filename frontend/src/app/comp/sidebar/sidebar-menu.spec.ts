import {
  buildNavGroups,
  DEFAULT_OPEN_GROUPS,
  groupForUrl,
  groupToOpen,
  loadOpenGroups,
  saveOpenGroups,
  SIDEBAR_GROUPS_KEY,
} from './sidebar-menu';

const routes = (isAdmin: boolean, id: string) =>
  buildNavGroups(isAdmin).find(g => g.id === id)!.sections.flatMap(s => s.links.map(l => l.route));

describe('buildNavGroups', () => {
  it('groups in order', () => {
    expect(buildNavGroups(true).map(g => g.id)).toEqual(['patrimonio', 'forniture', 'bilancio', 'impostazioni']);
  });

  it('supply and budget routes', () => {
    expect(routes(false, 'forniture')).toEqual(['/utilities', '/contracts', '/consip-agreement', '/invoices', '/third-parties']);
    expect(routes(false, 'bilancio')).toEqual(['/budget-chapter', '/commitments', '/forecast']);
  });

  it('accounting only for admins, in the Sistema section', () => {
    expect(routes(false, 'impostazioni')).not.toContain('/accounting-import');
    const sistema = buildNavGroups(true).find(g => g.id === 'impostazioni')!.sections.find(s => s.label === 'Sistema')!;
    expect(sistema.links.map(l => l.route)).toContain('/accounting-import');
  });
});

describe('groupForUrl', () => {
  const groups = buildNavGroups(true);

  it('finds the group ignoring query and child paths', () => {
    expect(groupForUrl(groups, '/utilities?selectedId=5')).toBe('forniture');
    expect(groupForUrl(groups, '/forecast?type=LIGHT')).toBe('bilancio');
    expect(groupForUrl(groups, '/building/12')).toBe('patrimonio');
    expect(groupForUrl(groups, '/branding#x')).toBe('impostazioni');
  });

  it('returns null outside the groups', () => {
    expect(groupForUrl(groups, '/dashboard')).toBeNull();
    expect(groupForUrl(groups, '/utilities-x')).toBeNull();
  });
});

describe('groupToOpen', () => {
  const groups = buildNavGroups(true);

  it('opens the group on first load and when the path changes', () => {
    expect(groupToOpen(groups, null, '/forecast?type=LIGHT')).toBe('bilancio');
    expect(groupToOpen(groups, '/utilities', '/forecast')).toBe('bilancio');
  });

  it('does not reopen on query-only changes of the same page', () => {
    expect(groupToOpen(groups, '/forecast?type=LIGHT', '/forecast?type=GAS')).toBeNull();
    expect(groupToOpen(groups, '/invoice-import', '/invoice-import?tab=pattern')).toBeNull();
  });

  it('nothing outside the groups', () => {
    expect(groupToOpen(groups, '/utilities', '/dashboard')).toBeNull();
  });
});

describe('loadOpenGroups', () => {
  const defaults = new Set(DEFAULT_OPEN_GROUPS);
  const storage = (value: string | null) => ({getItem: () => value});

  it('all groups closed by default', () => {
    expect(DEFAULT_OPEN_GROUPS).toEqual([]);
  });

  it('falls back to defaults on missing or bad data', () => {
    expect(loadOpenGroups(null)).toEqual(defaults);
    expect(loadOpenGroups(storage(null))).toEqual(defaults);
    expect(loadOpenGroups(storage('not json'))).toEqual(defaults);
    expect(loadOpenGroups(storage('{"a":1}'))).toEqual(defaults);
    expect(loadOpenGroups(storage('[1]'))).toEqual(defaults);
    expect(loadOpenGroups({getItem: () => { throw new Error('denied'); }})).toEqual(defaults);
  });

  it('reads the saved groups', () => {
    expect(loadOpenGroups(storage('["bilancio"]'))).toEqual(new Set(['bilancio']));
    expect(loadOpenGroups(storage('[]'))).toEqual(new Set());
  });
});

describe('saveOpenGroups', () => {
  it('writes the open groups as JSON', () => {
    const setItem = vi.fn();
    saveOpenGroups({setItem}, new Set(['patrimonio', 'bilancio']));
    expect(setItem).toHaveBeenCalledWith(SIDEBAR_GROUPS_KEY, '["patrimonio","bilancio"]');
  });

  it('ignores storage errors', () => {
    expect(() => saveOpenGroups({setItem: () => { throw new Error('full'); }}, new Set())).not.toThrow();
    expect(() => saveOpenGroups(null, new Set())).not.toThrow();
  });
});
