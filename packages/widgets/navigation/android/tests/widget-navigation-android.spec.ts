import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  NAVIGATION_ANDROID_METADATA,
  getNavigationAndroidPackageRoot,
  getNavigationAndroidPlatformDir,
} from '../src/index.js';

describe('@ns-experiment/widget-navigation-android companion package', () => {
  it('ships ActionBar and FragmentHost Kotlin plugins, animator XMLs, include.gradle, and ServiceLoader SPI', () => {
    const pkgRoot = getNavigationAndroidPackageRoot();
    const pkgJson = JSON.parse(
      readFileSync(path.join(pkgRoot, 'package.json'), 'utf8'),
    ) as Record<string, unknown>;
    expect(pkgJson['name']).toBe('@ns-experiment/widget-navigation-android');
    expect(pkgJson['ns']).toBeUndefined();
    expect(pkgJson['sideEffects']).toBe(false);

    const platDir = getNavigationAndroidPlatformDir();
    expect(existsSync(path.join(platDir, 'include.gradle'))).toBe(true);

    const javaBase = path.join(platDir, 'src/main/java/org/nativescript/experiment/navigation');
    for (const file of [
      'NsActionBarWidgetPlugin.kt',
      'NsFragmentHostPlugin.kt',
      'NsPageFragment.kt',
    ]) {
      expect(existsSync(path.join(javaBase, file)), `Missing ${file}`).toBe(true);
    }

    const animDir = path.join(platDir, 'src/main/res/animator');
    for (const anim of [
      'ns_frag_slide_enter.xml',
      'ns_frag_slide_exit.xml',
      'ns_frag_fade_enter.xml',
      'ns_frag_modal_enter.xml',
      'ns_frag_m3_x_enter.xml',
    ]) {
      expect(existsSync(path.join(animDir, anim)), `Missing ${anim}`).toBe(true);
    }

    const spiLines = readFileSync(
      path.join(
        platDir,
        'src/main/resources/META-INF/services/org.nativescript.experiment.NsWidgetPlugin',
      ),
      'utf8',
    )
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0);
    expect(spiLines).toEqual([...NAVIGATION_ANDROID_METADATA.pluginClasses]);
  });
});
