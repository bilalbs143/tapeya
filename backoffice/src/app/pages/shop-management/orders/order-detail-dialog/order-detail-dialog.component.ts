import { AsyncPipe, DatePipe, DecimalPipe, TitleCasePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, OnInit, signal } from '@angular/core';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { TablerIconsModule } from 'angular-tabler-icons';
import { InputNumber } from 'primeng/inputnumber';
import { Select } from 'primeng/select';
import { TableModule } from 'primeng/table';
import { Textarea } from 'primeng/textarea';
import { Observable } from 'rxjs';
import { finalize, map } from 'rxjs/operators';

import { EnumsService } from 'src/app/services/enums.service';
import type { EnumOption } from 'src/app/services/enums.service';
import { MessageService } from 'src/app/services/message.service';
import type { Order, OrderItem } from 'src/app/services/shop/order.service';
import { OrderService } from 'src/app/services/shop/order.service';
import { CommonSharedModule } from 'src/app/shared/common.module';
import { EMPTY_CELL } from 'src/app/shared/constants/display.constants';
import { trackByRowId } from 'src/app/shared/functions/table-track-by.function';
import { injectDialogData, injectDialogRef } from 'src/app/shared/ui/dialog/inject-dialog';
import { FormFieldComponent } from 'src/app/shared/ui/form/form-field.component';

export interface OrderDetailDialogData {
  order: Order;
}

const PAYMENT_STATUS_VALUES = ['unpaid', 'advance', 'paid'] as const;
const REFUND_STATUS_VALUES: EnumOption[] = [{ value: 'refunded', label: 'Refunded' }];

@Component({
  selector: 'app-order-detail-dialog',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AsyncPipe,
    DatePipe,
    DecimalPipe,
    TitleCasePipe,
    ReactiveFormsModule,
    CommonSharedModule,
    TablerIconsModule,
    FormFieldComponent,
    InputNumber,
    Select,
    TableModule,
    Textarea,
  ],
  templateUrl: './order-detail-dialog.component.html',
})
export class OrderDetailDialogComponent implements OnInit {
  public readonly trackByRowId = trackByRowId;

  public readonly data = injectDialogData<OrderDetailDialogData>();
  private readonly orderService = inject(OrderService);
  private readonly enumsService = inject(EnumsService);
  private readonly messageService = inject(MessageService);
  public readonly dialogRef = injectDialogRef();
  private readonly fb = inject(FormBuilder);

  public readonly order = signal<Order | null>(null);
  public readonly items = computed(() => this.order()?.items ?? []);
  public readonly vendorOrders = computed(() => this.order()?.vendor_orders ?? []);
  public form!: FormGroup;
  public paymentForm!: FormGroup;
  public refundForm!: FormGroup;
  public readonly isSubmitting = signal(false);
  public readonly isSubmittingPayment = signal(false);
  public readonly isSubmittingRefund = signal(false);
  public readonly refundStatusOptions = REFUND_STATUS_VALUES;
  public readonly isLoading = signal(true);
  public paymentUpdated = false;
  public readonly emptyCell = EMPTY_CELL;
  public statusOptions$: Observable<EnumOption[]> = this.enumsService.getOptions('order_status');
  public paymentStatusOptions$: Observable<EnumOption[]> = this.enumsService
    .getOptions('payment_status')
    .pipe(map((opts) => opts.filter((o) => (PAYMENT_STATUS_VALUES as readonly string[]).includes(o.value))));

  public ngOnInit(): void {
    this.form = this.fb.group({
      status: [this.data.order.status, [Validators.required]],
    });
    this.paymentForm = this.fb.group({
      payment_status: [this.data.order.payment_status ?? 'unpaid', [Validators.required]],
      amount_received: [this.data.order.amount_received ?? null],
    });
    this.refundForm = this.fb.group({
      payment_status: ['refunded', [Validators.required]],
      notes: [''],
    });
    this.orderService.getById(this.data.order.id).subscribe({
      next: (res) => {
        this.order.set(res.data);
        this.form.patchValue({ status: res.data?.status ?? this.data.order.status });
        this.patchPaymentForm(res.data);
        this.isLoading.set(false);
      },
      error: () => {
        this.order.set(this.data.order);
        this.patchPaymentForm(this.data.order);
        this.isLoading.set(false);
      },
    });
  }

  public productName(item: OrderItem): string {
    const snap = item.product_snapshot as { name?: string };
    return snap?.name ?? this.emptyCell;
  }

  public onSubmitPayment(): void {
    const current = this.order();
    if (this.paymentForm.invalid || !current) return;
    this.isSubmittingPayment.set(true);
    const { payment_status, amount_received } = this.paymentForm.value;
    const payload = {
      payment_status: payment_status as string,
      amount_received:
        amount_received === null || amount_received === undefined || amount_received === '' ? null : Number(amount_received),
    };
    this.orderService
      .updatePayment(current.id, payload)
      .pipe(finalize(() => this.isSubmittingPayment.set(false)))
      .subscribe({
        next: (res) => {
          this.order.set(res.data);
          this.paymentUpdated = true;
          this.patchPaymentForm(res.data);
        },
        error: (err) => {
          this.messageService.httpError(err);
        },
      });
  }

  public onSubmit(): void {
    const current = this.order();
    if (this.form.invalid || !current) return;
    this.isSubmitting.set(true);
    this.orderService
      .updateStatus(current.id, this.form.value.status)
      .pipe(finalize(() => this.isSubmitting.set(false)))
      .subscribe({
        next: (res) => {
          this.order.set(res.data);
          this.dialogRef.close(true);
        },
        error: (err) => {
          this.messageService.httpError(err);
        },
      });
  }

  public get canRefund(): boolean {
    const status = this.order()?.payment_status;
    return status === 'paid' || status === 'advance';
  }

  public onSubmitRefund(): void {
    const current = this.order();
    if (this.refundForm.invalid || !current || !this.canRefund) return;
    this.isSubmittingRefund.set(true);
    const { payment_status, notes } = this.refundForm.value;
    const payload = {
      payment_status: payment_status as 'refunded',
      amount_received: 0,
      notes: (notes as string)?.trim() || null,
    };
    this.orderService
      .refund(current.id, payload)
      .pipe(finalize(() => this.isSubmittingRefund.set(false)))
      .subscribe({
        next: (res) => {
          this.order.set(res.data);
          this.paymentUpdated = true;
          this.patchPaymentForm(res.data);
          this.refundForm.patchValue({
            payment_status: 'refunded',
            notes: '',
          });
        },
        error: (err) => {
          this.messageService.httpError(err);
        },
      });
  }

  private patchPaymentForm(order: Order | null): void {
    if (!order) return;
    this.paymentForm.patchValue({
      payment_status: order.payment_status ?? 'unpaid',
      amount_received: order.amount_received ?? null,
    });
  }
}
