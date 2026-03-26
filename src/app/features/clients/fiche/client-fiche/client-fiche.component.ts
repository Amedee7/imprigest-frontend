import {
  Component, OnInit, OnDestroy, inject, signal
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule, ActivatedRoute, Router } from '@angular/router';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { Subject, takeUntil, finalize } from 'rxjs';
import {ClientService} from '../../../../core/services/client.service';
import {AuthService} from '../../../../core/services/auth.service';
import {  Client, NoteClient, ClientType, ModePaiement,
  CLIENT_TYPE_LABELS, MODE_PAIEMENT_LABELS} from '../../../../core/models/client.model';


@Component({
  selector: 'app-client-fiche',
  standalone: true,
  imports: [CommonModule, RouterModule, ReactiveFormsModule],
  templateUrl: './client-fiche.component.html',
  styleUrl: './client-fiche.component.scss',
})
export class ClientFicheComponent implements OnInit, OnDestroy {
  private readonly clientService = inject(ClientService);
  protected readonly authService = inject(AuthService);
  private readonly route         = inject(ActivatedRoute);
  private readonly router        = inject(Router);
  private readonly destroy$      = new Subject<void>();

  client     = signal<Client | null>(null);
  notes      = signal<NoteClient[]>([]);
  loading    = signal(true);
  savingNote = signal(false);
  activeTab  = signal<'commandes' | 'notes' | 'info'>('commandes');

  noteCtrl = new FormControl('', [
    Validators.required,
    Validators.maxLength(2000),
  ]);

  ngOnInit(): void {
    const id = Number(this.route.snapshot.paramMap.get('id'));
    if (!id) { this.router.navigate(['/clients']); return; }

    this.clientService.getById(id).pipe(
      finalize(() => this.loading.set(false)),
      takeUntil(this.destroy$),
    ).subscribe({
      next: ({ client }) => {
        this.client.set(client);
        this.notes.set(client.notes_clients ?? []);
      },
      error: () => this.router.navigate(['/clients']),
    });
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  typeLabel(type: string): string {
    return CLIENT_TYPE_LABELS[type as ClientType] ?? type;
  }

  modeLabel(mode: string): string {
    return MODE_PAIEMENT_LABELS[mode as ModePaiement] ?? mode;
  }

  toggleActif(): void {
    const c = this.client();
    if (!c) return;
    this.clientService.toggleActif(c.id).subscribe({
      next: (res) => this.client.update(cl => cl ? { ...cl, actif: res.actif } : cl),
    });
  }

  addNote(): void {
    const c = this.client();
    const contenu = this.noteCtrl.value?.trim();
    if (!c || !contenu || this.noteCtrl.invalid) return;

    this.savingNote.set(true);
    this.clientService.addNote(c.id, contenu).pipe(
      finalize(() => this.savingNote.set(false)),
    ).subscribe({
      next: ({ note }) => {
        this.notes.update(list => [note, ...list]);
        this.noteCtrl.reset();
      },
    });
  }

  deleteNote(note: NoteClient): void {
    const c = this.client();
    if (!c || !confirm('Supprimer cette note ?')) return;

    this.clientService.deleteNote(c.id, note.id).subscribe({
      next: () => this.notes.update(list => list.filter(n => n.id !== note.id)),
    });
  }
}
