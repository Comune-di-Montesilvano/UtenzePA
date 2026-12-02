import {facetOptions} from './filter-values';
import type {FilterDef} from './filter-def';

interface Row {type: number; supplier: number}

const defs: FilterDef[] = [
  {key: 'type', label: 'Tipo', type: 'select', facet: (r: Row) => r.type},
  {key: 'supplier', label: 'Fornitore', type: 'select', facet: (r: Row) => r.supplier},
];
const options = {
  type: [{label: 'Acqua', value: 1}, {label: 'Gas', value: 2}],
  supplier: [{label: 'ACA', value: 10}, {label: 'A2A', value: 20}, {label: 'Engie', value: 30}],
};
const rows: Row[] = [{type: 1, supplier: 10}, {type: 1, supplier: 10}, {type: 1, supplier: 30}];

describe('facetOptions', () => {
  it('leaves options untouched without other filters', () => {
    expect(facetOptions(defs, options, {}, [], rows, false)).toEqual({});
  });

  it('narrows the other filters to present values with counts, most used first', () => {
    const shown = facetOptions(defs, options, {type: 1}, [{key: 'type', text: 'Tipo: Acqua'}], rows, false);
    expect(shown['supplier']).toEqual([
      {label: 'ACA', value: 10, count: 2},
      {label: 'Engie', value: 30, count: 1},
    ]);
    // il filtro attivo non si restringe da solo
    expect(shown['type']).toBeUndefined();
  });

  it('keeps the chosen value even when no row has it', () => {
    const shown = facetOptions(defs, options, {supplier: 20}, [{key: 'supplier', text: 'x'}], rows, true);
    expect(shown['supplier'].map(o => o.value)).toContain(20);
  });

  it('narrows on free-text search too', () => {
    const shown = facetOptions(defs, options, {}, [], rows, true);
    expect(shown['type']).toEqual([{label: 'Acqua', value: 1, count: 3}]);
  });
});
