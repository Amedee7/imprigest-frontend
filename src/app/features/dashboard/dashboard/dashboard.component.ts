// src/app/features/dashboard/dashboard.component.ts

import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { HttpClient } from '@angular/common/http';
import { finalize } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { AuthService } from '../../../core/services/auth.service';

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [CommonModule, RouterModule],
templateUrl: './dashboard.component.html',
  styleUrls: ['./dashboard.component.scss']
})
export class DashboardComponent implements OnInit {
  protected readonly auth = inject(AuthService);
  private readonly http   = inject(HttpClient);

  stats    = signal<any>(null);
  commandes= signal<any[]>([]);
  loading  = signal(true);
  today    = new Date().toLocaleDateString('fr-FR', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'
  });

  ngOnInit(): void {
    this.loadStats();
    this.loadCommandes();
  }

  loadStats(): void {
    this.http.get<any>(`${environment.apiUrl}/commandes/stats?periode=jour`)
      .subscribe({
        next: res => this.stats.set(res.stats ?? {
          nb_commandes_jour: 0, nb_en_attente: 0,
          nb_en_retard: 0, ca_jour: 0, nb_clients: 0,
        }),
        error: () => this.stats.set({
          nb_commandes_jour: 0, nb_en_attente: 0,
          nb_en_retard: 0, ca_jour: 0, nb_clients: 0,
        }),
      });
  }

  loadCommandes(): void {
    this.http.get<any>(`${environment.apiUrl}/commandes?per_page=8&sort_by=created_at&sort_dir=desc`)
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: res => this.commandes.set(res.data ?? []),
        error: () => this.commandes.set([]),
      });
  }
}
