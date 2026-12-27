<script setup lang="ts" generic="TItem extends Record<string, unknown>">
import { computed, onMounted, onUnmounted, shallowRef, useSlots, watch } from 'vue';
import { useNsVueHost, type NsVueElement } from '@ns-experiment/vue';
import {
  NODE_ID_NULL,
  mountCollectionViewOnHost,
  type CollectionItemActionEvent,
  type CollectionItemTapEvent,
  type CollectionLoadMoreEvent,
  type CollectionScrollEvent,
  type CollectionTemplateDefinition,
  type CollectionTemplateMap,
  type CollectionViewController,
  type NsCollectionViewHostAdapter,
} from '@ns-experiment/widget-collection-view';

defineOptions({ name: 'CollectionView' });

const props = withDefaults(
  defineProps<{
    items: readonly TItem[];
    templates?: readonly CollectionTemplateDefinition[] | CollectionTemplateMap | undefined;
    templateKeyField?: string;
    orientation?: 'vertical' | 'horizontal';
    spanCount?: number;
    rowHeight?: number;
    itemSpacing?: number;
    loadMoreThreshold?: number;
    recyclePoolSize?: number;
    scrollThrottleMs?: number;
    backgroundColor?: string;
    keyField?: string;
    /**
     * `'auto'` uses native `RecyclerView` on Android N-API backend when `templates` are supplied,
     * and renders Vue `#item` scoped slots in headless/JS mode or when no native templates exist.
     */
    renderMode?: 'auto' | 'native' | 'slots';
  }>(),
  {
    templateKeyField: '_template',
    orientation: 'vertical',
    loadMoreThreshold: 4,
    recyclePoolSize: 20,
    scrollThrottleMs: 24,
    keyField: 'id',
    renderMode: 'auto',
  },
);

const emit = defineEmits<{
  itemTap: [event: CollectionItemTapEvent<TItem>];
  itemAction: [event: CollectionItemActionEvent<TItem>];
  loadMore: [event: CollectionLoadMoreEvent];
  scroll: [event: CollectionScrollEvent];
}>();

defineSlots<{
  header?: () => unknown;
  item?: (slotProps: { item: TItem; index: number }) => unknown;
  empty?: () => unknown;
}>();

const slots = useSlots();
const host = useNsVueHost();
const nativeHostRef = shallowRef<NsVueElement | null>(null);
const adapter = shallowRef<NsCollectionViewHostAdapter<TItem> | null>(null);

const shouldRenderSlots = computed(() => {
  if (!slots.item) return false;
  if (props.renderMode === 'native') return false;
  return true;
});

const nativeHostStyle = computed(() => {
  const estimatedHeight = props.rowHeight
    ? Math.max(props.rowHeight, props.items.length * props.rowHeight)
    : Math.max(240, props.items.length * 84);
  return { flexGrow: 1, width: '100%', minHeight: estimatedHeight };
});

function itemKey(item: TItem, index: number): string | number {
  const candidate = item[props.keyField];
  if (typeof candidate === 'string' || typeof candidate === 'number') {
    return candidate;
  }
  return index;
}

function onSlotItemTap(item: TItem, index: number): void {
  emit('itemTap', {
    nodeId: adapter.value?.nodeId ?? NODE_ID_NULL,
    index,
    item,
  });
}

function mountNativeController(): void {
  if (adapter.value || shouldRenderSlots.value) return;
  const parentEl = nativeHostRef.value;
  if (!host || !parentEl) return;

  adapter.value = mountCollectionViewOnHost<TItem>({
    host,
    parent: parentEl,
    templateKeyField: props.templateKeyField,
    orientation: props.orientation,
    spanCount: props.spanCount,
    rowHeight: props.rowHeight,
    itemSpacing: props.itemSpacing,
    loadMoreThreshold: props.loadMoreThreshold,
    recyclePoolSize: props.recyclePoolSize,
    scrollThrottleMs: props.scrollThrottleMs,
    backgroundColor: props.backgroundColor,
    templates: props.templates,
    items: props.items,
    onItemTap: (ev) => emit('itemTap', ev),
    onItemAction: (ev) => emit('itemAction', ev),
    onLoadMore: (ev) => emit('loadMore', ev),
    onScroll: (ev) => emit('scroll', ev),
  });
}

function destroyNativeController(): void {
  const active = adapter.value;
  adapter.value = null;
  active?.destroy();
}

onMounted(() => {
  if (!shouldRenderSlots.value) {
    mountNativeController();
  }
});

watch(
  shouldRenderSlots,
  (useSlotsMode) => {
    if (useSlotsMode) {
      destroyNativeController();
    } else {
      mountNativeController();
    }
  },
  { flush: 'post' },
);

watch(
  () => props.items,
  (nextItems) => {
    adapter.value?.setItems(nextItems);
  },
  { deep: false },
);

watch(
  () => props.templates,
  (nextTemplates) => {
    if (!nextTemplates) return;
    adapter.value?.setTemplates(nextTemplates);
  },
);

onUnmounted(() => {
  destroyNativeController();
});

defineExpose({
  scrollToIndex(index: number, animated = true) {
    adapter.value?.scrollToIndex(index, animated);
  },
  appendItems(more: readonly TItem[]) {
    adapter.value?.appendItems(more);
  },
  updateItem(index: number, item: TItem) {
    adapter.value?.updateItem(index, item);
  },
  getController(): CollectionViewController<TItem> | null {
    return adapter.value?.controller ?? null;
  },
});
</script>

<template>
  <View class="cv-root">
    <slot name="header" />

    <View
      v-if="!shouldRenderSlots"
      ref="nativeHostRef"
      class="cv-native-host"
      :style="nativeHostStyle"
    />

    <View v-if="items.length === 0" class="cv-empty">
      <slot name="empty">
        <Label class="cv-empty-text">No items to display</Label>
      </slot>
    </View>

    <View v-else-if="shouldRenderSlots" class="cv-slots-list">
      <View
        v-for="(item, index) in items"
        :key="itemKey(item, index)"
        class="cv-slot-row"
        @tap="onSlotItemTap(item, index)"
      >
        <slot name="item" :item="item" :index="index" />
      </View>
    </View>
  </View>
</template>

<style scoped>
.cv-root {
  display: flex;
  flex-direction: column;
  flex-shrink: 0;
  width: 100%;
  gap: 8px;
}

.cv-native-host {
  width: 100%;
}

.cv-slots-list {
  display: flex;
  flex-direction: column;
  flex-shrink: 0;
  width: 100%;
  gap: 8px;
}

.cv-slot-row {
  width: 100%;
  flex-shrink: 0;
}

.cv-empty {
  padding: 24px;
  align-items: center;
  justify-content: center;
  background-color: var(--bg-surface);
  border-radius: 12px;
}

.cv-empty-text {
  font-size: 13px;
  color: var(--text-muted);
}
</style>
