import { Component } from '@angular/core';
import { RouterModule } from '@angular/router';

@Component({
  selector: 'app-forbidden',
  standalone: true,
  imports: [RouterModule],
  template: `
    <div class="err-page">
      <div class="err-code">403</div>
      <div class="err-title">Accès refusé</div>
      <p class="err-desc">Vous n'avez pas les droits nécessaires pour accéder à cette page.</p>
      <a routerLink="/dashboard" class="btn">Retour au tableau de bord</a>
    </div>
  `,
  styles: [`
    .err-page{display:flex;flex-direction:column;align-items:center;justify-content:center;min-height:80vh;text-align:center;padding:20px}
    .err-code{font-size:80px;font-weight:800;color:#E6F1FB;line-height:1}
    .err-title{font-size:22px;font-weight:600;color:#1C1C1C;margin:8px 0}
    .err-desc{font-size:13px;color:#888;margin:0 0 24px;max-width:360px}
    .btn{background:#1A3A5C;color:white;text-decoration:none;padding:10px 20px;border-radius:8px;font-size:13px;font-weight:500}
  `],
})
export class ForbiddenComponent {}
