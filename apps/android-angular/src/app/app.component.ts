import { Component, NO_ERRORS_SCHEMA } from '@angular/core';
import { RouterOutlet } from '@angular/router';

@Component({
  selector: 'ns-app',
  standalone: true,
  imports: [RouterOutlet],
  schemas: [NO_ERRORS_SCHEMA],
  host: {
    style: 'display: flex; flex-direction: column; flex-grow: 1; flex-shrink: 1; flex-basis: 0; min-height: 0; overflow: hidden; background-color: #0F172A;',
  },
  templateUrl: './app.component.html',
})
export class AppComponent {}
