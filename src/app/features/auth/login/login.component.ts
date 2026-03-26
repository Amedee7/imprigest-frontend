import { Component, inject, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, ActivatedRoute, RouterModule } from '@angular/router';
import {
  FormBuilder,
  FormGroup,
  Validators,
  ReactiveFormsModule,
} from '@angular/forms';
import { AuthService } from '../../../core/services/auth.service';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, RouterModule],
templateUrl: './login.component.html',
  styleUrls: ['./login.component.scss']
})
export class LoginComponent implements OnInit {
  private readonly fb          = inject(FormBuilder);
  private readonly authService = inject(AuthService);
  private readonly router      = inject(Router);
  private readonly route       = inject(ActivatedRoute);

  loginForm!: FormGroup;
  isLoading     = false;
  showPassword  = false;
  errorMessage  = '';
  private returnUrl = '/dashboard';

  ngOnInit(): void {
    this.loginForm = this.fb.group({
      login:    ['', [Validators.required]],
      password: ['', [Validators.required]],
    });

    // Récupérer l'URL de redirection si présente
    this.returnUrl = this.route.snapshot.queryParams['returnUrl'] || '/dashboard';

    // Rediriger si déjà connecté
    if (this.authService.isAuthenticated()) {
      this.router.navigate([this.returnUrl]);
    }
  }

  onSubmit(): void {
    if (this.loginForm.invalid) {
      this.loginForm.markAllAsTouched();
      return;
    }

    this.isLoading    = true;
    this.errorMessage = '';

    this.authService.login(this.loginForm.value).subscribe({
      next: () => {
        this.router.navigate([this.returnUrl]);
      },
      error: (error) => {
        this.isLoading = false;
        if (error.status === 401) {
          this.errorMessage = error.error?.message ?? 'Identifiants incorrects.';
        } else if (error.status === 403) {
          this.errorMessage = 'Votre compte est désactivé. Contactez l\'administrateur.';
        } else {
          this.errorMessage = 'Erreur de connexion. Vérifiez votre réseau.';
        }
      },
    });
  }

  isFieldInvalid(field: string): boolean {
    const control = this.loginForm.get(field);
    return !!(control?.invalid && control?.touched);
  }
}
