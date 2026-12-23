import { cursorPaging, flattenPages, type Pages } from '../paging';

describe('cursorPaging', () => {
  it('asks for the first page without a cursor', () => {
    expect(cursorPaging.initialPageParam).toBeUndefined();
  });

  it('gives the cursor of the next page back unchanged, and stops when there is none', () => {
    expect(cursorPaging.getNextPageParam({ items: [], next: 'opaque==' })).toBe('opaque==');
    expect(cursorPaging.getNextPageParam({ items: [1], next: null })).toBeUndefined();
    expect(cursorPaging.getNextPageParam(undefined)).toBeUndefined();
  });
});

describe('flattenPages', () => {
  it('lists the items of every loaded page, in order', () => {
    const data: Pages<number> = {
      pages: [
        { items: [1, 2], next: 'a' },
        { items: [], next: 'b' },
        { items: [3], next: null },
      ],
      pageParams: [undefined, 'a', 'b'],
    };
    expect(flattenPages(data)).toEqual([1, 2, 3]);
  });

  it('is empty before the first page', () => {
    expect(flattenPages(undefined)).toEqual([]);
  });
});
