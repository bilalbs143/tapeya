import { DestroyRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Subject, of } from 'rxjs';

import { bindListPageLoads, createListPageState } from './list-page-state';

describe('bindListPageLoads', () => {
  it('cancels an in-flight load when reload is called again', () => {
    TestBed.configureTestingModule({});
    const destroyRef = TestBed.inject(DestroyRef);
    const list = createListPageState<{ id: number }>();

    const first$ = new Subject<{ data: { id: number }[]; meta: { total: number } }>();
    let calls = 0;
    const reload = bindListPageLoads(
      list,
      () => {
        calls += 1;
        return calls === 1 ? first$.asObservable() : of({ data: [{ id: 2 }], meta: { total: 1 } });
      },
      destroyRef
    );

    reload();
    reload();

    first$.next({ data: [{ id: 1 }], meta: { total: 1 } });
    first$.complete();

    expect(list.rows()).toEqual([{ id: 2 }]);
    expect(calls).toBe(2);
  });
});
