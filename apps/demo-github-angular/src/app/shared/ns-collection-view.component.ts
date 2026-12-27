import {
  Component,
  ElementRef,
  NO_ERRORS_SCHEMA,
  effect,
  inject,
  input,
  output,
  type OnDestroy,
  type OnInit,
} from '@angular/core';
import {
  NS_HOST_CONTEXT,
  type NsAngularNode,
} from '@nativescript/angular';
import {
  mountCollectionViewOnHost,
  type CollectionItemActionEvent,
  type CollectionItemTapEvent,
  type CollectionLoadMoreEvent,
  type CollectionScrollEvent,
  type CollectionTemplateDefinition,
  type CollectionTemplateMap,
  type CollectionViewController,
  type CollectionViewOrientationInput,
  type NsCollectionViewHostAdapter,
} from '@ns-experiment/widget-collection-view';

/**
 * Clean Angular 22 standalone wrapper over `@ns-experiment/widget-collection-view`
 * (`"ns/CollectionView"`). Mounts the native virtualized `RecyclerView` directly onto
 * its host `NsAngularNode` via `mountCollectionViewOnHost`, syncs Signal inputs reactively,
 * and emits typed Angular `output()` events (`itemTap`, `itemAction`, `loadMore`, `scrollChange`).
 */
@Component({
  selector: 'ns-collection-view',
  standalone: true,
  schemas: [NO_ERRORS_SCHEMA],
  host: {
    style:
      'display: flex; flex-direction: column; flex-grow: 1; flex-shrink: 1; flex-basis: 0; min-height: 0; width: 100%;',
  },
  template: '',
})
export class NsCollectionViewComponent<TItem = Record<string, unknown>>
  implements OnInit, OnDestroy
{
  private readonly host = inject(NS_HOST_CONTEXT, { optional: true });
  private readonly elementRef = inject<ElementRef<NsAngularNode>>(ElementRef);

  readonly templates = input.required<
    readonly CollectionTemplateDefinition[] | CollectionTemplateMap
  >();
  readonly items = input<readonly TItem[]>([]);
  readonly templateKeyField = input<string>('_template');
  readonly orientation = input<CollectionViewOrientationInput>('vertical');
  readonly itemSpacing = input<number>(8);
  readonly loadMoreThreshold = input<number>(4);
  readonly recyclePoolSize = input<number>(16);
  readonly backgroundColor = input<string>('#0d1117');

  readonly itemTap = output<CollectionItemTapEvent<TItem>>();
  readonly itemAction = output<CollectionItemActionEvent<TItem>>();
  readonly loadMore = output<CollectionLoadMoreEvent>();
  readonly scrollChange = output<CollectionScrollEvent>();

  private adapter: NsCollectionViewHostAdapter<TItem> | null = null;
  private initialized = false;

  get controller(): CollectionViewController<TItem> | null {
    return this.adapter?.controller ?? null;
  }

  constructor() {
    effect(() => {
      const nextItems = this.items();
      if (!this.initialized || !this.adapter) return;
      this.adapter.setItems(nextItems);
    });

    effect(() => {
      const nextTemplates = this.templates();
      if (!this.initialized || !this.adapter) return;
      this.adapter.setTemplates(nextTemplates);
    });

    effect(() => {
      const nextBg = this.backgroundColor();
      if (!this.initialized || !this.adapter || !nextBg) return;
      this.adapter.setBackgroundColor(nextBg);
    });
  }

  ngOnInit(): void {
    const parentNode = this.elementRef.nativeElement;
    if (!this.host || !parentNode) return;

    this.adapter = mountCollectionViewOnHost<TItem>({
      host: this.host,
      parent: parentNode,
      templateKeyField: this.templateKeyField(),
      orientation: this.orientation(),
      itemSpacing: this.itemSpacing(),
      loadMoreThreshold: this.loadMoreThreshold(),
      recyclePoolSize: this.recyclePoolSize(),
      backgroundColor: this.backgroundColor(),
      templates: this.templates(),
      items: this.items(),
      onItemTap: (ev) => this.itemTap.emit(ev),
      onItemAction: (ev) => this.itemAction.emit(ev),
      onLoadMore: (ev) => this.loadMore.emit(ev),
      onScroll: (ev) => this.scrollChange.emit(ev),
    });

    this.initialized = true;
  }

  emitItemTap(item: TItem, index: number): void {
    this.itemTap.emit({
      nodeId: this.adapter?.nodeId ?? this.elementRef.nativeElement.id,
      index,
      item,
    });
  }

  emitItemAction(item: TItem, index: number, action: string): void {
    this.itemAction.emit({
      nodeId: this.adapter?.nodeId ?? this.elementRef.nativeElement.id,
      index,
      action,
      item,
    });
  }

  scrollToIndex(index: number, animated = true): void {
    this.adapter?.scrollToIndex(index, animated);
  }

  ngOnDestroy(): void {
    this.initialized = false;
    const adapter = this.adapter;
    this.adapter = null;
    adapter?.destroy();
  }
}
