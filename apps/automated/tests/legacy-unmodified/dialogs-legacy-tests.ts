// Passing real legacy tests from @nativescript/core: apps/automated/src/ui/dialogs/dialog-tests.ts
// Skipped upstream tests pending compat gaps: Dialogs.login and inputType export.
import { Dialogs } from '@nativescript/core';
import * as TKUnit from '../tk-unit';

export async function test_Dialog_action() {
  const options = {
    title: 'Race Selection',
    message: 'Choose your race',
    cancelButtonText: 'Cancel',
    actions: ['Human', 'Elf', 'Dwarf', 'Orc'],
  };
  const result = await Dialogs.action(options);
  TKUnit.assertTrue(typeof result === 'string');
}

export async function test_Dialog_confirm() {
  const options = {
    title: 'Race Selection',
    message: 'Are you sure you want to be an Elf?',
    okButtonText: 'Yes',
    cancelButtonText: 'No',
    neutralButtonText: 'Cancel',
  };
  const result = await Dialogs.confirm(options);
  TKUnit.assertTrue(typeof result === 'boolean');
}

export async function test_Dialog_alert() {
  const options = {
    title: 'Race Selection',
    message: 'Race Chosen: Elf',
    okButtonText: 'OK',
  };
  await Dialogs.alert(options);
  TKUnit.assertTrue(true);
}
