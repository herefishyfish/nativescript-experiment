import { Component, NO_ERRORS_SCHEMA, computed, inject, signal } from '@angular/core';
import { NS_HOST_CONTEXT, type NsLayoutBenchmarkResult } from '@nativescript/angular';
import { DemoTopbarComponent } from '../../shared/demo-topbar.component';

@Component({
  selector: 'demo-bench',
  standalone: true,
  imports: [DemoTopbarComponent],
  schemas: [NO_ERRORS_SCHEMA],
  templateUrl: './bench.component.html',
  styleUrls: ['../../shared/theme.css', './bench.component.css'],
})
export class BenchComponent {
  private readonly host = inject(NS_HOST_CONTEXT, { optional: true });

  readonly presets = [50, 200, 500];
  readonly selectedNodes = signal(50);
  readonly result = signal<NsLayoutBenchmarkResult | null>(null);
  readonly runCount = signal(0);

  readonly primaryTitle = computed(() => {
    const r = this.result();
    return r?.napiElapsedMs !== null && r?.napiElapsedMs !== undefined
      ? 'C11 N-API + RUST MASONKIT LAYOUT & FLUSH'
      : 'BUILD + MASONKIT LAYOUT + SAB FLUSH';
  });

  readonly elapsedText = computed(() => {
    const r = this.result();
    if (!r) return 'Tap a preset';
    const ms = r.napiElapsedMs ?? r.jsElapsedMs;
    return ms < 1 ? `${Math.round(ms * 1000)} µs` : `${ms.toFixed(2)} ms`;
  });

  readonly throughputText = computed(() => {
    const r = this.result();
    if (!r) return '—';
    const ms = r.napiElapsedMs ?? r.jsElapsedMs;
    const cmds = r.napiDrained > 0 ? r.napiDrained : r.sabCommands;
    return `${Math.round(cmds / Math.max(0.01, ms)).toLocaleString()} cmds/ms`;
  });

  readonly sabText = computed(() => {
    const r = this.result();
    return r ? `${r.sabCommands} SAB commands (${r.nodeCount} nodes)` : 'Ready to run benchmark';
  });

  readonly napiText = computed(() => {
    const r = this.result();
    if (!r) return 'C11 N-API ns_kernel_flush: waiting...';
    if (r.napiElapsedMs === null) return 'C11 N-API ns_kernel_flush: JS fallback mode';
    return `Rust MasonKit N-API flush: ${r.napiElapsedMs.toFixed(2)} ms (${r.napiDrained} cmds)`;
  });

  readonly jsComparisonText = computed(() => {
    const r = this.result();
    if (!r) return 'Single-call SAB batching enabled';
    return `JS reference layout: ${r.jsElapsedMs.toFixed(2)} ms  •  UI backend: ${r.isNativeUiBackend ? 'Native N-API' : 'JS'}`;
  });

  constructor() {
    this.runPreset(50);
  }

  runPreset(nodeCount: number): void {
    this.selectedNodes.set(nodeCount);
    if (!this.host) return;
    const metrics = this.host.runLayoutBenchmark(nodeCount);
    this.result.set(metrics);
    this.runCount.update((c) => c + 1);
  }
}
