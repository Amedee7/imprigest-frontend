import { Component, OnInit, OnDestroy, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ReactiveFormsModule, FormBuilder, Validators } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { Subject, takeUntil, finalize } from 'rxjs';
import { environment } from '../../../environments/environment';

interface Fournisseur {
  id: number; nom: string; telephone: string | null; email: string | null;
  adresse: string | null; nif: string | null; actif: boolean; notes: string | null;
}

@Component({
  selector: 'app-fournisseurs',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule],
  templateUrl: './fournisseurs.component.html',
  styleUrl: './fournisseurs.component.scss',
})
export class FournisseursComponent implements OnInit, OnDestroy {
  private readonly http     = inject(HttpClient);
  private readonly fb       = inject(FormBuilder);
  private readonly api      = `${environment.apiUrl}/fournisseurs`;
  private readonly destroy$ = new Subject<void>();

  fournisseurs = signal<Fournisseur[]>([]);
  loading      = signal(false);
  modal        = signal(false);
  saving       = signal(false);
  editing      = signal<Fournisseur | null>(null);

  form = this.fb.group({
    nom:       ['', Validators.required],
    telephone: [''],
    email:     ['', Validators.email],
    adresse:   [''],
    nif:       [''],
    notes:     [''],
    actif:     [true],
  });

  ngOnInit(): void { this.load(); }
  ngOnDestroy(): void { this.destroy$.next(); this.destroy$.complete(); }

  load(): void {
    this.loading.set(true);
    this.http.get<any>(this.api).pipe(finalize(() => this.loading.set(false)), takeUntil(this.destroy$))
      .subscribe({ next: res => this.fournisseurs.set(res.data ?? res) });
  }

  openForm(f?: Fournisseur): void {
    this.editing.set(f ?? null);
    this.form.reset(f ?? { actif: true });
    this.modal.set(true);
  }

  closeForm(): void { this.modal.set(false); }

  save(): void {
    if (this.form.invalid) return;
    this.saving.set(true);
    const ed = this.editing();
    const req$ = ed
      ? this.http.put<any>(`${this.api}/${ed.id}`, this.form.value)
      : this.http.post<any>(this.api, this.form.value);

    req$.pipe(finalize(() => this.saving.set(false))).subscribe({
      next: () => { this.closeForm(); this.load(); },
    });
  }
}
