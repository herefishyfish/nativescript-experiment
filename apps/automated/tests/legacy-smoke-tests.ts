import * as TKUnit from '../tk-unit';

let counter = 0;

export function setUp(): void {
  counter = 1;
}

export function tearDown(): void {
  counter = 0;
}

export function test_legacy_tkunit_sync_assertions(): void {
  TKUnit.assertEqual(counter, 1, 'setUp should initialize counter to 1');
  TKUnit.assertTrue(counter > 0);
  TKUnit.assertArrayMatches([1, 2], [1, 2]);
}

export function test_legacy_tkunit_callback_async(done: (err?: unknown) => void): void {
  setTimeout(() => {
    try {
      TKUnit.assertEqual(counter, 1);
      done();
    } catch (err) {
      done(err);
    }
  }, 5);
}
