import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ReactiveFormsModule, FormBuilder, Validators } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { finalize } from 'rxjs';
import { environment } from '../../../../environments/environment';

@Component({
  selector: 'app-tarifs',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule],
  templateUrl: './tarifs.component.html',
  styleUrls: ['./tarifs.component.scss']
})
export class TarifsComponent implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly fb   = inject(FormBuilder);
  private readonly api  = `${environment.apiUrl}/services`;

  services = signal<any[]>([]);
  loading  = signal(false);
  modal    = signal(false);
  saving   = signal(false);
  editing  = signal<any>(null);
  error    = signal('');

  form = this.fb.group({
    nom:           ['', Validators.required],
    categorie:     ['', Validators.required],
    unite:         ['', Validators.required],
    prix_unitaire: [0, [Validators.required, Validators.min(0)]],
    description:   [''],
    actif:         [true],
  });

  ngOnInit(): void { this.load(); }

  load(): void {
    this.loading.set(true);
    this.http.get<any>(this.api).pipe(finalize(() => this.loading.set(false)))
      .subscribe({ next: res => this.services.set(res.services ?? res.data ?? []) });
  }

  openForm(s?: any): void {
    this.editing.set(s ?? null);
    this.error.set('');
    this.form.reset(s ? { ...s, actif: s.actif } : { actif: true });
    this.modal.set(true);
  }

  closeForm(): void { this.modal.set(false); }

  save(): void {
    if (this.form.invalid) return;
    this.saving.set(true);
    this.error.set('');
    const ed  = this.editing();
    const req$ = ed
      ? this.http.put<any>(`${this.api}/${ed.id}`, this.form.value)
      : this.http.post<any>(this.api, this.form.value);

    req$.pipe(finalize(() => this.saving.set(false))).subscribe({
      next: () => { this.closeForm(); this.load(); },
      error: err => this.error.set(err.error?.message ?? 'Erreur.'),
    });
  }
}
