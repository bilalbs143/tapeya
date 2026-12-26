import { ChangeDetectionStrategy, ChangeDetectorRef, Component, inject, input, output } from '@angular/core';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { AutoComplete, type AutoCompleteCompleteEvent, type AutoCompleteSelectEvent } from 'primeng/autocomplete';
import { catchError, of } from 'rxjs';

import { type UserSearchRow, UsersService } from 'src/app/services/users.service';

/** Typeahead over `GET admin/users/search` that emits the picked user and clears itself. */
@Component({
  selector: 'app-award-nominee-picker',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, AutoComplete],
  template: `
    <p-autocomplete
      [formControl]="searchControl"
      [suggestions]="suggestions"
      (completeMethod)="onSearch($event)"
      (onSelect)="onSelect($event)"
      placeholder="Add nominee: name, email, or phone"
      class="w-full"
      inputStyleClass="w-full"
      [forceSelection]="false"
      [dropdown]="false"
      [disabled]="disabled()"
      [ariaLabel]="'Add nominee'"
    >
      <ng-template #item let-c>
        {{ optionLabel(c) }}
      </ng-template>
    </p-autocomplete>
  `,
})
export class AwardNomineePickerComponent {
  private readonly usersService = inject(UsersService);
  private readonly cdr = inject(ChangeDetectorRef);

  /** User ids already nominated in this category — hidden from suggestions. */
  public readonly excludeUserIds = input<(number | null)[]>([]);
  public readonly disabled = input(false);
  public readonly picked = output<UserSearchRow>();

  public readonly searchControl = inject(FormBuilder).nonNullable.control('');
  public suggestions: UserSearchRow[] = [];

  public onSearch(event: AutoCompleteCompleteEvent): void {
    this.usersService
      .adminUserSearch(event.query ?? '')
      .pipe(catchError(() => of({ data: [] as UserSearchRow[] })))
      .subscribe((res) => {
        const exclude = new Set(this.excludeUserIds());
        this.suggestions = (res.data ?? []).filter((u) => !exclude.has(u.id));
        this.cdr.markForCheck();
      });
  }

  public onSelect(event: AutoCompleteSelectEvent): void {
    this.picked.emit(event.value as UserSearchRow);
    this.searchControl.setValue('', { emitEvent: false });
  }

  public optionLabel(c: UserSearchRow): string {
    const tail = c.email || c.nickname || c.phone || `#${c.id}`;
    return `${c.name} — ${tail}`;
  }
}
