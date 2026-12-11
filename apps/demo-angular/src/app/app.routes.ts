import type { Routes } from '@angular/router';
import { HomeComponent } from './home/home.component';
import { FlexboxComponent } from './demos/flexbox/flexbox.component';
import { GridComponent } from './demos/grid/grid.component';
import { SpacingComponent } from './demos/spacing/spacing.component';
import { DisplayComponent } from './demos/display/display.component';
import { TypographyComponent } from './demos/typography/typography.component';
import { SignalsComponent } from './demos/signals/signals.component';
import { ControlsComponent } from './demos/controls/controls.component';
import { HnComponent } from './demos/hn/hn.component';
import { BenchComponent } from './demos/bench/bench.component';

export const routes: Routes = [
  { path: '', component: HomeComponent },
  { path: 'flexbox', component: FlexboxComponent },
  { path: 'grid', component: GridComponent },
  { path: 'spacing', component: SpacingComponent },
  { path: 'display', component: DisplayComponent },
  { path: 'typography', component: TypographyComponent },
  { path: 'signals', component: SignalsComponent },
  { path: 'controls', component: ControlsComponent },
  { path: 'hn', component: HnComponent },
  { path: 'bench', component: BenchComponent },
  { path: '**', redirectTo: '' },
];
