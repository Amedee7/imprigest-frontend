import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ReactiveFormsModule, FormControl } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { finalize } from 'rxjs';
import { environment } from '../../../../environments/environment';

@Component({
  selector: 'app-rapports',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule],
  templateUrl: './rapports.component.html',
  styleUrl: './rapports.component.scss',
})
export class RapportsComponent implements OnInit {
  private readonly http = inject(HttpClient);

  stats   = signal<any>(null);
  loading = signal(false);

  periodeCtrl = new FormControl('mois');

  readonly STATUT_LABELS: Record<string, string> = {
    brouillon: 'Brouillon', en_attente: 'En attente',
    en_cours: 'En cours', termine: 'Terminé',
    livre: 'Livré', annule: 'Annulé',
  };

  statutItems = () => {
    const parStatut = this.stats()?.par_statut ?? {};
    const total = Object.values(parStatut).reduce((a: number, b) => a + (b as number), 0) || 1;
    return Object.entries(parStatut).map(([statut, count]) => ({
      statut, count: count as number,
      label: this.STATUT_LABELS[statut] ?? statut,
      pct: Math.round((count as number) / total * 100),
    }));
  };

  ngOnInit(): void {
    this.periodeCtrl.valueChanges.subscribe(() => this.load());
    this.load();
  }

  load(): void {
    this.loading.set(true);
    const periode = this.periodeCtrl.value ?? 'mois';
    this.http.get<any>(`${environment.apiUrl}/rapports/commandes?periode=${periode}`)
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: res => this.stats.set({ ca_total: res.totaux?.ca ?? 0, nb_commandes: res.totaux?.nb ?? 0, montant_impaye: res.totaux?.impaye ?? 0, nb_en_retard: res.delais?.en_retard_actuel ?? 0, par_statut: {}, par_service: res.par_service ?? [] }),
        error: () => this.stats.set(null),
      });
  }
}
