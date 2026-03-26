import { ComponentFixture, TestBed } from '@angular/core/testing';

import { CommandesListeComponent } from './commandes-liste.component';

describe('CommandesListeComponent', () => {
  let component: CommandesListeComponent;
  let fixture: ComponentFixture<CommandesListeComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [CommandesListeComponent]
    })
    .compileComponents();

    fixture = TestBed.createComponent(CommandesListeComponent);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
