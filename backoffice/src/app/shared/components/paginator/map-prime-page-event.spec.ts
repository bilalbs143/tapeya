import { mapPrimePageEvent } from './map-prime-page-event';

describe('mapPrimePageEvent', () => {
  it('maps page + rows to Material-shaped PageEvent', () => {
    expect(mapPrimePageEvent({ first: 50, rows: 50, page: 1, pageCount: 4 }, 180, 50, 0)).toEqual({
      pageIndex: 1,
      pageSize: 50,
      length: 180,
      previousPageIndex: 0,
    });
  });

  it('derives pageIndex from first when page is missing', () => {
    expect(mapPrimePageEvent({ first: 100, rows: 50 }, 200, 50, 1).pageIndex).toBe(2);
  });

  it('falls back to previous page size when rows missing', () => {
    expect(mapPrimePageEvent({ first: 0, page: 0 }, 10, 100, 0).pageSize).toBe(100);
  });
});
