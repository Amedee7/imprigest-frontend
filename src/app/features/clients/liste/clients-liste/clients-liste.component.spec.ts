import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ClientsListeComponent } from './clients-liste.component';

describe('ClientsListeComponent', () => {
  let component: ClientsListeComponent;
  let fixture: ComponentFixture<ClientsListeComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ClientsListeComponent]
    })
    .compileComponents();

    fixture = TestBed.createComponent(ClientsListeComponent);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
