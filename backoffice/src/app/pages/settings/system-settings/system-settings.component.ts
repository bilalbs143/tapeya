import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TablerIconsModule } from 'angular-tabler-icons';
import { InputText } from 'primeng/inputtext';
import { Select } from 'primeng/select';
import { Textarea } from 'primeng/textarea';

import { EnumsService } from 'src/app/services/enums.service';
import { MessageService } from 'src/app/services/message.service';
import { SystemSettingService, type SystemSetting } from 'src/app/services/system-setting.service';
import { CommonSharedModule } from 'src/app/shared/common.module';
import { FormFieldComponent } from 'src/app/shared/ui/form/form-field.component';

@Component({
  selector: 'app-system-settings',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, TablerIconsModule, CommonSharedModule, FormFieldComponent, InputText, Select, Textarea],
  templateUrl: './system-settings.component.html',
})
export class SystemSettingsComponent implements OnInit {
  private readonly systemSettingService = inject(SystemSettingService);
  private readonly enumsService = inject(EnumsService);
  private readonly messageService = inject(MessageService);

  private groupOrder: string[] = [];
  private groupLabelByValue: Record<string, string> = {};

  /** Signal so HTTP completion refreshes the view (plain `isLoading` left the spinner stuck). */
  public readonly isLoading = signal(false);

  public readonly settings = signal<SystemSetting[]>([]);
  public drafts: Record<string, string | number | null> = {};
  public originals: Record<string, string> = {};
  public readonly saving = signal<Record<string, boolean>>({});

  protected secretShown: Record<string, boolean> = {};

  protected readonly dropdownPlaceholder = 'Select an Option';

  public ngOnInit(): void {
    this.load();
  }

  public load(): void {
    this.isLoading.set(true);
    this.enumsService.getOptions('system_setting_group').subscribe({
      next: (opts) => {
        this.groupOrder = opts.map((o) => o.value);
        this.groupLabelByValue = Object.fromEntries(opts.map((o) => [o.value, o.label] as const));
        this.fetchSettings();
      },
      error: () => {
        this.groupOrder = [];
        this.groupLabelByValue = {};
        this.fetchSettings();
      },
    });
  }

  private fetchSettings(): void {
    this.systemSettingService.getAll().subscribe({
      next: (res) => {
        const sorted = [...(res.data ?? [])].sort((a, b) => {
          const ga = this.groupOrder.indexOf(a.group);
          const gb = this.groupOrder.indexOf(b.group);
          const oa = ga === -1 ? 999 : ga;
          const ob = gb === -1 ? 999 : gb;
          if (oa !== ob) {
            return oa - ob;
          }
          return a.label.localeCompare(b.label);
        });
        this.drafts = {};
        this.originals = {};
        this.secretShown = {};
        for (const s of sorted) {
          const v = s.value;
          const asStr = v === null || v === undefined ? '' : String(v);
          if (s.field_type === 'dropdown') {
            this.drafts[s.key] = v === null || v === undefined || v === '' ? null : v;
          } else {
            this.drafts[s.key] = v === null || v === undefined ? '' : v;
          }
          this.originals[s.key] = asStr;
        }
        this.settings.set(sorted);
        this.isLoading.set(false);
      },
      error: () => {
        this.isLoading.set(false);
        this.messageService.error('Failed to load system settings.');
      },
    });
  }

  public groupsInOrder(): string[] {
    const rows = this.settings();
    const seen = new Set<string>();
    const ordered: string[] = [];
    for (const g of this.groupOrder) {
      if (rows.some((s) => s.group === g)) {
        ordered.push(g);
        seen.add(g);
      }
    }
    for (const s of rows) {
      if (!seen.has(s.group)) {
        ordered.push(s.group);
        seen.add(s.group);
      }
    }
    return ordered;
  }

  public settingsForGroup(group: string): SystemSetting[] {
    return this.settings().filter((s) => s.group === group);
  }

  public groupTitle(group: string): string {
    return this.groupLabelByValue[group] ?? group;
  }

  public inputType(s: SystemSetting): 'text' | 'password' {
    if (s.key.includes('token') || s.key.includes('secret')) {
      return 'password';
    }
    return 'text';
  }

  public isSecretField(s: SystemSetting): boolean {
    return this.inputType(s) === 'password';
  }

  public secretInputType(s: SystemSetting): 'text' | 'password' {
    return this.secretShown[s.key] ? 'text' : 'password';
  }

  public toggleSecretVisibility(key: string): void {
    if (this.secretShown[key]) {
      delete this.secretShown[key];
    } else {
      this.secretShown[key] = true;
    }
  }

  public isDirty(s: SystemSetting): boolean {
    return this.serializeDraft(s) !== this.originals[s.key];
  }

  public save(s: SystemSetting): void {
    const payload = this.coercePayload(s);
    this.saving.update((map) => ({ ...map, [s.key]: true }));
    this.systemSettingService.patch(s.key, payload).subscribe({
      next: (res) => {
        const updated = res.data;
        this.settings.update((rows) => {
          const next = [...rows];
          const idx = next.findIndex((x) => x.key === s.key);
          if (idx >= 0) {
            next[idx] = updated;
          }
          return next;
        });
        const v = updated.value;
        const asStr = v === null || v === undefined ? '' : String(v);
        if (updated.field_type === 'dropdown') {
          this.drafts[s.key] = v === null || v === undefined || v === '' ? null : v;
        } else {
          this.drafts[s.key] = v === null || v === undefined ? '' : v;
        }
        this.originals[s.key] = asStr;
        this.saving.update((map) => ({ ...map, [s.key]: false }));
        if (this.isSecretField(s)) {
          delete this.secretShown[s.key];
        }
      },
      error: () => {
        this.saving.update((map) => ({ ...map, [s.key]: false }));
        this.messageService.error('Failed to save setting.');
      },
    });
  }

  private serializeDraft(s: SystemSetting): string {
    const raw = this.drafts[s.key];
    if (raw === null || raw === undefined) {
      return '';
    }
    if (s.field_type === 'number') {
      if (raw === '') {
        return '';
      }
      return String(Number(raw));
    }
    return String(raw).trimEnd();
  }

  private coercePayload(s: SystemSetting): string | number | null {
    const raw = this.drafts[s.key];
    if (s.field_type === 'number') {
      if (raw === '' || raw === null || raw === undefined) {
        return null;
      }
      const n = typeof raw === 'number' ? raw : Number(String(raw).trim());
      return Number.isFinite(n) ? n : null;
    }
    if (s.field_type === 'dropdown') {
      if (raw === null || raw === undefined || raw === '') {
        return null;
      }
      const str = String(raw).trim();
      return str === '' ? null : str;
    }
    if (raw === null || raw === undefined) {
      return null;
    }
    const str = String(raw).trim();
    return str === '' ? null : str;
  }
}
