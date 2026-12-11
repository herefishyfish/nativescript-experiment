import * as TKUnit from '../tk-unit';
import { Color } from '@ns-experiment/core';

export function test_Hex_Color() {
  const color = new Color('#FF0000');
  TKUnit.assertEqual(color.a, 255);
  TKUnit.assertEqual(color.r, 255);
  TKUnit.assertEqual(color.g, 0);
  TKUnit.assertEqual(color.b, 0);
  TKUnit.assertEqual(color.hex, '#FF0000');
  TKUnit.assertEqual(color.argb, 0xffff0000);
}

export function test_Hex_rgba_Color() {
  const color = new Color('#FF0000FF');
  TKUnit.assertEqual(color.a, 255);
  TKUnit.assertEqual(color.r, 255);
  TKUnit.assertEqual(color.g, 0);
  TKUnit.assertEqual(color.b, 0);
  TKUnit.assertEqual(color.hex, '#FF0000');
  TKUnit.assertEqual(color.argb, 0xffff0000);
}

export function test_ShortHex_Color() {
  const color = new Color('#F80');
  TKUnit.assertEqual(color.a, 255);
  TKUnit.assertEqual(color.r, 255);
  TKUnit.assertEqual(color.g, 136);
  TKUnit.assertEqual(color.b, 0);
  TKUnit.assertEqual(color.hex, '#FF8800');
  TKUnit.assertEqual(color.argb, 0xffff8800);
}

export function test_ShortHex_rgba_Color() {
  const color = new Color('#F80F');
  TKUnit.assertEqual(color.a, 255);
  TKUnit.assertEqual(color.r, 255);
  TKUnit.assertEqual(color.g, 136);
  TKUnit.assertEqual(color.b, 0);
  TKUnit.assertEqual(color.hex, '#FF8800');
  TKUnit.assertEqual(color.argb, 0xffff8800);
}

export function test_Argb_Color() {
  const color = new Color(100, 255, 100, 100);
  TKUnit.assertEqual(color.a, 100);
  TKUnit.assertEqual(color.r, 255);
  TKUnit.assertEqual(color.g, 100);
  TKUnit.assertEqual(color.b, 100);
  TKUnit.assertEqual(color.hex, '#FF646464');
  TKUnit.assertEqual(color.argb, 0x64ff6464);
}

export function test_ArgbInt_Color() {
  const color = new Color(0x64646464);
  TKUnit.assertEqual(color.a, 100);
  TKUnit.assertEqual(color.r, 100);
  TKUnit.assertEqual(color.g, 100);
  TKUnit.assertEqual(color.b, 100);
  TKUnit.assertEqual(color.hex, '#64646464');
  TKUnit.assertEqual(color.argb, 0x64646464);
}

export function test_rgb_Color_CSS() {
  const color = new Color('rgb(255, 100, 100)');
  TKUnit.assertEqual(color.a, 255);
  TKUnit.assertEqual(color.r, 255);
  TKUnit.assertEqual(color.g, 100);
  TKUnit.assertEqual(color.b, 100);
  TKUnit.assertEqual(color.hex, '#FF6464');
  TKUnit.assertEqual(color.argb, 0xffff6464);
}

export function test_rgb_Color_CSS_lvl4() {
  const color = new Color('rgb(255 100 100 / 0.5)');
  TKUnit.assertEqual(color.a, 0x80);
  TKUnit.assertEqual(color.r, 255);
  TKUnit.assertEqual(color.g, 100);
  TKUnit.assertEqual(color.b, 100);
  TKUnit.assertEqual(color.hex, '#FF646480');
  TKUnit.assertEqual(color.argb, 0x80ff6464);
}

export function test_rgba_Color_CSS() {
  const color = new Color('rgba(255, 100, 100, 0.5)');
  TKUnit.assertEqual(color.a, 0x80);
  TKUnit.assertEqual(color.r, 255);
  TKUnit.assertEqual(color.g, 100);
  TKUnit.assertEqual(color.b, 100);
  TKUnit.assertEqual(color.hex, '#FF646480');
  TKUnit.assertEqual(color.argb, 0x80ff6464);
}

export function test_Color_isValid() {
  const color = new Color('#FF0000');
  TKUnit.assertEqual(Color.isValid(color), true);
  TKUnit.assertEqual(Color.isValid('#FFF'), true);
  TKUnit.assertEqual(Color.isValid('#FFF0'), true);
  TKUnit.assertEqual(Color.isValid('#FF0000'), true);
  TKUnit.assertEqual(Color.isValid('#FF000000'), true);
  TKUnit.assertEqual(Color.isValid('rgb(255, 100, 100)'), true);
  TKUnit.assertEqual(Color.isValid('hsl(50, 50%, 50%)'), true);
  TKUnit.assertEqual(Color.isValid(null) || Color.isValid(undefined), false);
  TKUnit.assertEqual(Color.isValid('iamnotaknowncolor'), false);
}
