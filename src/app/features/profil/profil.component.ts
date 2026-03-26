// src/app/features/profil/profil.component.ts
import { Component, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ReactiveFormsModule, FormBuilder, Validators } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { finalize } from 'rxjs';
import { AuthService } from '../../core/services/auth.service';
import { environment } from '../../../environments/environment';

@Component({
  selector: 'app-profil',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule],
 templateUrl: './profil.component.html',
  styleUrls: ['./profil.component.scss']
})
export class ProfilComponent {
  protected readonly auth = inject(AuthService);
  private readonly http   = inject(HttpClient);
  private readonly fb     = inject(FormBuilder);

  saving = signal(false);
  saved  = signal(false);
  error  = signal('');

  pwForm = this.fb.group({
    current_password:      ['', Validators.required],
    new_password:          ['', [Validators.required, Validators.minLength(8)]],
    new_password_confirmation: ['', Validators.required],
  });

  savePw(): void {
    if (this.pwForm.invalid) return;
    this.saving.set(true);
    this.saved.set(false);
    this.error.set('');

    this.http.post(`${environment.apiUrl}/auth/change-password`, this.pwForm.value)
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: () => { this.saved.set(true); this.pwForm.reset(); },
        error: err => this.error.set(err.error?.message ?? 'Erreur.'),
      });
  }
}
