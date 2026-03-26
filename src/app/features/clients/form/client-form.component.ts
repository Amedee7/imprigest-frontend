import {
  Component, OnInit, OnDestroy, inject, signal, computed
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule, ActivatedRoute, Router } from '@angular/router';
import {
  FormBuilder, FormGroup, Validators,
  ReactiveFormsModule, AbstractControl
} from '@angular/forms';
import { Subject, takeUntil, finalize } from 'rxjs';
import { ClientService } from '../../../core/services/client.service';
import {
  Client, ClientType, ModePaiement,
  CLIENT_TYPE_LABELS, MODE_PAIEMENT_LABELS
} from '../../../core/models/client.model';

@Component({
  selector: 'app-client-form',
  standalone: true,
  imports: [CommonModule, RouterModule, ReactiveFormsModule],
  templateUrl: './client-form.component.html',
  styleUrl: './client-form.component.scss',
})
export class ClientFormComponent implements OnInit, OnDestroy {
  private readonly fb            = inject(FormBuilder);
  private readonly clientService = inject(ClientService);
  private readonly route         = inject(ActivatedRoute);
  private readonly router        = inject(Router);
  private readonly destroy$      = new Subject<void>();

  form!: FormGroup;
  isEdit      = signal(false);
  clientId    = signal<number | null>(null);
  editClient  = signal<Client | null>(null);
  saving      = signal(false);
  errorMessage = signal('');

  clientTypes: ClientType[] = ['particulier', 'entreprise', 'institution'];
  modePaiements = Object.entries(MODE_PAIEMENT_LABELS).map(
    ([value, label]) => ({ value, label })
  );

  ngOnInit(): void {
    this.form = this.fb.group({
      type:                  ['particulier', Validators.required],
      nom:                   ['', [Validators.required, Validators.maxLength(150)]],
      prenom:                [''],
      denomination:          [''],
      telephone:             ['', [Validators.required, Validators.maxLength(20)]],
      telephone2:            [''],
      email:                 ['', Validators.email],
      adresse:               [''],
      ville:                 ['Ouagadougou'],
      pays:                  ['Burkina Faso'],
      nif:                   [''],
      rccm:                  [''],
      remise:                [0, [Validators.min(0), Validators.max(100)]],
      mode_paiement_prefere: ['especes'],
      delai_paiement:        [0, Validators.min(0)],
      notes:                 [''],
      actif:                 [true],
    });

    // Mode édition
    const id = this.route.snapshot.paramMap.get('id');
    if (id) {
      this.isEdit.set(true);
      this.clientId.set(Number(id));
      this.clientService.getById(Number(id)).pipe(
        takeUntil(this.destroy$)
      ).subscribe({
        next: ({ client }) => {
          this.editClient.set(client);
          this.form.patchValue(client);
        },
        error: () => this.router.navigate(['/clients']),
      });
    }
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  submit(): void {
    if (this.form.invalid) { this.form.markAllAsTouched(); return; }

    this.saving.set(true);
    this.errorMessage.set('');

    const payload = this.form.value;
    const op$ = this.isEdit()
      ? this.clientService.update(this.clientId()!, payload)
      : this.clientService.create(payload);

    op$.pipe(
      finalize(() => this.saving.set(false)),
      takeUntil(this.destroy$),
    ).subscribe({
      next: ({ client }) => {
        this.router.navigate(['/clients', client.id]);
      },
      error: (err) => {
        const msg = err.error?.errors?.telephone?.[0]
          ?? err.error?.message
          ?? 'Une erreur est survenue.';
        this.errorMessage.set(msg);
      },
    });
  }

  typeLabel(type: string): string {
    return CLIENT_TYPE_LABELS[type as ClientType] ?? type;
  }

  typeEmoji(type: ClientType): string {
    return { particulier: '👤', entreprise: '🏢', institution: '🏛' }[type];
  }

  invalid(field: string): boolean {
    const c = this.form.get(field);
    return !!(c?.invalid && c?.touched);
  }

  getError(field: string): string {
    const c = this.form.get(field);
    if (c?.errors?.['required']) return 'Ce champ est obligatoire.';
    if (c?.errors?.['email'])    return 'Email invalide.';
    return '';
  }
}
