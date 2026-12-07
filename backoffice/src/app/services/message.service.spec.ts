import { HttpErrorResponse } from '@angular/common/http';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NavigationStart, Router, RouterEvent } from '@angular/router';
import { MessageService as PrimeToastService } from 'primeng/api';
import { DialogService, DynamicDialogRef } from 'primeng/dynamicdialog';
import { Subject, of } from 'rxjs';

import { PromptDialogComponent } from 'src/app/shared/components/prompt-dialog/prompt-dialog.component';

import { DIALOG_WIDTH_PX, MessageService } from './message.service';

@Component({ selector: 'app-dummy-dialog', standalone: true, template: '' })
class DummyDialogComponent {}

describe('MessageService', () => {
  let service: MessageService;
  let toastAdd: jasmine.Spy;
  let dialogOpen: jasmine.Spy;
  let routerEvents$: Subject<RouterEvent>;

  function makeRef(onClose$: Subject<unknown> = new Subject()): DynamicDialogRef {
    return {
      close: jasmine.createSpy('close'),
      onClose: onClose$.asObservable(),
    } as unknown as DynamicDialogRef;
  }

  beforeEach(() => {
    toastAdd = jasmine.createSpy('toast.add');
    dialogOpen = jasmine.createSpy('dialog.open');
    routerEvents$ = new Subject<RouterEvent>();

    TestBed.configureTestingModule({
      providers: [
        MessageService,
        { provide: PrimeToastService, useValue: { add: toastAdd } },
        { provide: DialogService, useValue: { open: dialogOpen } },
        {
          provide: Router,
          useValue: { events: routerEvents$.asObservable() },
        },
      ],
    });

    service = TestBed.inject(MessageService);
  });

  describe('DIALOG_WIDTH_PX', () => {
    it('maps width tiers to audit pixels', () => {
      expect(DIALOG_WIDTH_PX).toEqual({
        xs: '400px',
        sm: '500px',
        md: '850px',
        lg: '1150px',
        xl: '1300px',
      });
    });
  });

  describe('openDialog', () => {
    it('opens with the chosen width tier and tracks the ref', () => {
      const ref = makeRef();
      dialogOpen.and.returnValue(ref);

      service.openDialog(DummyDialogComponent, { id: 1 }, undefined, { widthSize: 'sm' });

      expect(dialogOpen).toHaveBeenCalled();
      const config = dialogOpen.calls.mostRecent().args[1] as { width: string; showHeader: boolean };
      expect(config.width).toBe('500px');
      expect(config.showHeader).toBeFalse();
    });

    it('closes open dialogs on NavigationStart', () => {
      const onClose$ = new Subject<unknown>();
      const ref = makeRef(onClose$);
      dialogOpen.and.returnValue(ref);

      service.openDialog(DummyDialogComponent, {});
      routerEvents$.next(new NavigationStart(1, '/elsewhere'));

      expect(ref.close).toHaveBeenCalled();
    });
  });

  describe('prompt', () => {
    it('opens PromptDialogComponent with options object fields', () => {
      const ref = makeRef();
      dialogOpen.and.returnValue(ref);

      service.prompt('Delete?', 'Sure?', { acceptText: 'Delete', rejectText: 'Cancel', danger: true });

      expect(dialogOpen.calls.mostRecent().args[0]).toBe(PromptDialogComponent);
      const data = dialogOpen.calls.mostRecent().args[1].data as {
        acceptBtnText: string;
        danger: boolean;
      };
      expect(data.acceptBtnText).toBe('Delete');
      expect(data.danger).toBeTrue();
    });
  });

  describe('toasts', () => {
    it('keeps error toasts sticky until dismissed', () => {
      service.error('Boom');
      expect(toastAdd).toHaveBeenCalledWith(
        jasmine.objectContaining({
          severity: 'error',
          detail: 'Boom',
          sticky: true,
        })
      );
    });

    it('formats 422 validation errors as multi-line sticky toast', () => {
      const err = new HttpErrorResponse({
        status: 422,
        error: { errors: { email: ['Taken'], name: ['Required'] } },
      });
      service.httpError(err);
      expect(toastAdd).toHaveBeenCalledWith(
        jasmine.objectContaining({
          severity: 'error',
          detail: 'Taken\nRequired',
          sticky: true,
        })
      );
    });
  });

  describe('openPromptDialog', () => {
    it('runs the action only when the prompt is confirmed', () => {
      const onClose$ = new Subject<boolean | undefined>();
      const ref = makeRef(onClose$ as Subject<unknown>);
      dialogOpen.and.returnValue(ref);
      const action = jasmine.createSpy('action').and.returnValue(of({ message: 'Deleted' }));
      const post = jasmine.createSpy('post');

      service.openPromptDialog('T', 'M', 'Delete', 'Cancel', action, { id: 1 }, post);
      onClose$.next(true);

      expect(action).toHaveBeenCalledWith({ id: 1 });
      expect(toastAdd).toHaveBeenCalledWith(jasmine.objectContaining({ detail: 'Deleted' }));
      expect(post).toHaveBeenCalled();
    });

    it('skips the action when cancelled', () => {
      const onClose$ = new Subject<boolean | undefined>();
      const ref = makeRef(onClose$ as Subject<unknown>);
      dialogOpen.and.returnValue(ref);
      const action = jasmine.createSpy('action');

      service.openPromptDialog('T', 'M', 'Delete', 'Cancel', action, {});
      onClose$.next(false);

      expect(action).not.toHaveBeenCalled();
    });
  });

  describe('formatValidationErrors', () => {
    it('flattens nested field arrays', () => {
      expect(service.formatValidationErrors({ errors: { a: ['one'], b: ['two', 'three'] } })).toEqual(['one', 'two', 'three']);
    });
  });
});
