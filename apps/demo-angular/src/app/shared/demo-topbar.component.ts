import { Component, NO_ERRORS_SCHEMA, input } from '@angular/core';
import { NsRouterLink } from '@nativescript/angular';

@Component({
  selector: 'demo-topbar',
  standalone: true,
  imports: [NsRouterLink],
  schemas: [NO_ERRORS_SCHEMA],
  templateUrl: './demo-topbar.component.html',
  styleUrl: './demo-topbar.component.css',
})
export class DemoTopbarComponent {
  readonly title = input<string>('Demo');
  readonly icon = input<string>('D');
  readonly color = input<string>('#38BDF8');
  readonly iconTextColor = input<string>('#F8FAFC');
}
