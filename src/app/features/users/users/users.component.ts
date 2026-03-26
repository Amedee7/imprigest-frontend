import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ReactiveFormsModule, FormBuilder, Validators } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { finalize } from 'rxjs';
import { environment } from '../../../../environments/environment';

@Component({
  selector: 'app-users',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule],
 templateUrl: './users.component.html',
  styleUrls: ['./users.component.scss']
})
export class UsersComponent implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly fb   = inject(FormBuilder);
  private readonly api  = `${environment.apiUrl}/users`;

  users   = signal<any[]>([]);
  loading = signal(false);
  modal   = signal(false);
  saving  = signal(false);
  editing = signal<any>(null);
  error   = signal('');

  readonly ROLE_LABELS: Record<string, string> = {
    administrateur: 'Administrateur', superviseur: 'Superviseur',
    operateur: 'Opérateur', caissier: 'Caissier', consultant: 'Consultant',
  };

  form = this.fb.group({
    prenom:    ['', Validators.required],
    nom:       ['', Validators.required],
    login:     ['', Validators.required],
    role:      ['operateur', Validators.required],
    password:  [''],
    email:     ['', Validators.email],
    telephone: [''],
  });

  ngOnInit(): void { this.load(); }

  load(): void {
    this.loading.set(true);
    this.http.get<any>(this.api).pipe(finalize(() => this.loading.set(false)))
      .subscribe({ next: res => this.users.set(res.users ?? res.data ?? []) });
  }

  openForm(u?: any): void {
    this.editing.set(u ?? null);
    this.error.set('');
    if (u) {
      this.form.patchValue(u);
      this.form.get('password')?.clearValidators();
    } else {
      this.form.reset({ role: 'operateur' });
      this.form.get('password')?.setValidators([Validators.required, Validators.minLength(8)]);
    }
    this.form.get('password')?.updateValueAndValidity();
    this.modal.set(true);
  }

  closeForm(): void { this.modal.set(false); }

  save(): void {
    if (this.form.invalid) return;
    this.saving.set(true);
    this.error.set('');
    const ed = this.editing();
    const payload = { ...this.form.value };
    if (ed && !payload.password) delete payload.password;

    const req$ = ed
      ? this.http.put<any>(`${this.api}/${ed.id}`, payload)
      : this.http.post<any>(this.api, payload);

    req$.pipe(finalize(() => this.saving.set(false))).subscribe({
      next: () => { this.closeForm(); this.load(); },
      error: err => this.error.set(err.error?.message ?? 'Erreur.'),
    });
  }

  toggle(u: any): void {
    this.http.patch(`${this.api}/${u.id}/toggle-actif`, {})
      .subscribe({ next: () => this.load() });
  }

  resetPw(u: any): void {
    if (!confirm(`Réinitialiser le mot de passe de ${u.nom_complet} ?`)) return;
    this.http.post(`${this.api}/${u.id}/reset-password`, {})
      .subscribe({ next: () => alert('Mot de passe réinitialisé.') });
  }
}
