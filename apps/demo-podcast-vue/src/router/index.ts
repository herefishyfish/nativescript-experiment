import type { NsVueHostContext } from '@ns-experiment/vue';
import {
  createNativeScriptVueRouter,
  createNsVueStackRouter,
  type NativeScriptVueRouterBundle,
  type NsStackRouteRecord,
  type NsVueBackController,
  type NsVueStackRouter,
} from '@ns-experiment/vue/router';
import type { RouteRecordRaw } from 'vue-router';
import DiscoverScreen from '../screens/DiscoverScreen.vue';
import EpisodeDetailScreen from '../screens/EpisodeDetailScreen.vue';
import QueueScreen from '../screens/QueueScreen.vue';
import SettingsScreen from '../screens/SettingsScreen.vue';
import ShowDetailScreen from '../screens/ShowDetailScreen.vue';
import SubscriptionsScreen from '../screens/SubscriptionsScreen.vue';

export const PODCAST_ROUTES: readonly RouteRecordRaw[] = [
  {
    path: '/',
    name: 'discover',
    component: DiscoverScreen,
    meta: { tabKey: 'discover' },
  },
  {
    path: '/subscriptions',
    name: 'subscriptions',
    component: SubscriptionsScreen,
    meta: { tabKey: 'subscriptions' },
  },
  {
    path: '/queue',
    name: 'queue',
    component: QueueScreen,
    meta: { tabKey: 'queue' },
  },
  {
    path: '/show/:id',
    name: 'show-detail',
    component: ShowDetailScreen,
  },
  {
    path: '/episode/:showId/:episodeId',
    name: 'episode-detail',
    component: EpisodeDetailScreen,
  },
  {
    path: '/settings',
    name: 'settings',
    component: SettingsScreen,
    meta: { tabKey: 'settings' },
  },
];

/**
 * Mobile stack routes pushed over the active `<KeepAlive>` tab via `<NsStackRouterView>`,
 * keeping underlying tab & show screens mounted with 90Hz Choreographer slide + parallax transitions.
 */
export const PODCAST_STACK_ROUTES: readonly NsStackRouteRecord[] = [
  {
    name: 'show-detail',
    path: '/show/:id',
    component: ShowDetailScreen,
    transition: 'shared-axis-x',
  },
  {
    name: 'episode-detail',
    path: '/episode/:showId/:episodeId',
    component: EpisodeDetailScreen,
    transition: 'shared-axis-x',
  },
];

export function createPodcastAppRouter(
  hostContext: NsVueHostContext | null = null,
): NativeScriptVueRouterBundle {
  return createNativeScriptVueRouter({
    routes: PODCAST_ROUTES,
    hostContext,
    rootPath: '/',
  });
}

export function createPodcastStackRouter(
  hostContext: NsVueHostContext | null = null,
  backController: NsVueBackController | null = null,
): NsVueStackRouter {
  return createNsVueStackRouter({
    routes: PODCAST_STACK_ROUTES,
    allowEmpty: true,
    defaultTransition: 'shared-axis-x',
    hostContext,
    backController,
  });
}
