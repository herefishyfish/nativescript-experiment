import * as TKUnit from '../tk-unit';
import { Trace, type TraceErrorHandler } from '@ns-experiment/core';

let cachedErrorHandler: TraceErrorHandler;

export function setUpModule() {
  cachedErrorHandler = Trace.getErrorHandler();
}

export function tearDown() {
  Trace.disable();
  Trace.clearWriters();
  Trace.setErrorHandler(cachedErrorHandler);
}

export function test_trace_all_categories() {
  Trace.setCategories(Trace.categories.All);
  Trace.enable();
  TKUnit.assertTrue(Trace.isEnabled());
  TKUnit.assertTrue(Trace.isCategorySet(Trace.categories.Debug));
}

export function test_trace_specific_categories() {
  Trace.setCategories(
    Trace.categories.All.split(',')
      .concat(
        Trace.categories.Binding,
        Trace.categories.Debug,
        Trace.categories.Layout,
        Trace.categories.NativeLifecycle,
        Trace.categories.Navigation,
        Trace.categories.Style,
        Trace.categories.ViewHierarchy,
        Trace.categories.VisualTreeEvents,
      )
      .join(','),
  );
  Trace.enable();
  TKUnit.assertTrue(Trace.isCategorySet(Trace.categories.Layout));
}

export function test_trace_message() {
  const captured: string[] = [];
  Trace.clearWriters();
  Trace.addWriter({
    write(message, category) {
      captured.push(`${category}:${String(message)}`);
    },
  });
  Trace.setCategories(Trace.categories.Debug);
  Trace.enable();
  if (Trace.isEnabled()) {
    Trace.write('My Debug Message', Trace.categories.Debug);
  }
  TKUnit.assertArrayMatches(captured, ['Debug:My Debug Message']);
}

export function test_DefaultErrorHandler_throws() {
  Trace.setErrorHandler(new Trace.DefaultErrorHandler());
  TKUnit.assertThrows(
    () => {
      Trace.error(new Error('TEST'));
    },
    'DefaultErrorHandler should throw.',
    'TEST',
  );
}

export function test_trace_error_should_call_handler() {
  let called = false;
  Trace.setErrorHandler({
    handlerError() {
      called = true;
    },
  });
  Trace.error(new Error('TEST'));
  TKUnit.assert(called, 'Trace.error() should call handler');
}

export function test_trace_error_should_create_error_from_string() {
  let called = false;
  let actualError: Error | undefined;
  Trace.setErrorHandler({
    handlerError(error) {
      called = true;
      actualError = error;
    },
  });
  Trace.error('TEST');
  TKUnit.assert(called, 'Trace.error() should call handler');
  TKUnit.assert(actualError instanceof Error, 'Trace.error() wrap string in error');
}

export function test_trace_error_should_pass_errors() {
  let called = false;
  const testError = new Error('TEST');
  let actualError: Error | undefined;
  Trace.setErrorHandler({
    handlerError(error) {
      called = true;
      actualError = error;
    },
  });
  Trace.error(testError);
  TKUnit.assert(called, 'Trace.error() should call handler');
  TKUnit.assertDeepEqual(actualError, testError);
}
