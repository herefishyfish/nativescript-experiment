export interface TraceWriter {
  write(message: unknown, category: string, type?: number): void;
}

export interface TraceEventListener {
  filter?: string;
  on(object: object, name: string, data?: unknown): void;
}

export interface TraceErrorHandler {
  handlerError(error: Error): unknown;
}

export const TraceMessageType = {
  log: 0,
  info: 1,
  warn: 2,
  error: 3,
} as const;

export class ConsoleTraceWriter implements TraceWriter {
  write(message: unknown, category: string, type?: number): void {
    if (typeof console === 'undefined') {
      return;
    }

    const msgType = type === undefined ? TraceMessageType.log : type;
    const formatted = `${category}: ${String(message)}`;

    switch (msgType) {
      case TraceMessageType.log:
        console.log(formatted);
        break;
      case TraceMessageType.info:
        console.info(formatted);
        break;
      case TraceMessageType.warn:
        console.warn(formatted);
        break;
      case TraceMessageType.error:
        console.error(formatted);
        break;
      default:
        console.log(formatted);
        break;
    }
  }
}

export class DefaultTraceErrorHandler implements TraceErrorHandler {
  handlerError(error: Error): never {
    throw error;
  }
}

let _enabled = false;
let _categories: Record<string, boolean> = Object.create(null) as Record<string, boolean>;
const _writers: TraceWriter[] = [];
let _writersInitialized = false;
const _eventListeners: TraceEventListener[] = [];
let _errorHandler: TraceErrorHandler = new DefaultTraceErrorHandler();

function ensureDefaultWriter(): void {
  if (!_writersInitialized) {
    _writersInitialized = true;
    _writers.push(new ConsoleTraceWriter());
  }
}

export namespace Trace {
  export const messageType = TraceMessageType;

  export const DefaultErrorHandler = DefaultTraceErrorHandler;

  export const categories = {
    Accessibility: 'Accessibility',
    VisualTreeEvents: 'VisualTreeEvents',
    Layout: 'Layout',
    Style: 'Style',
    ViewHierarchy: 'ViewHierarchy',
    NativeLifecycle: 'NativeLifecycle',
    Debug: 'Debug',
    Navigation: 'Navigation',
    Test: 'Test',
    Binding: 'Binding',
    BindingError: 'BindingError',
    Error: 'Error',
    Animation: 'Animation',
    Transition: 'Transition',
    Livesync: 'Livesync',
    ModuleNameResolver: 'ModuleNameResolver',
    MediaQuery: 'MediaQuery',
    separator: ',',
    All: [
      'VisualTreeEvents',
      'Layout',
      'Style',
      'ViewHierarchy',
      'NativeLifecycle',
      'Debug',
      'Navigation',
      'Test',
      'Binding',
      'Error',
      'Animation',
      'Transition',
      'Livesync',
      'ModuleNameResolver',
      'MediaQuery',
    ].join(','),
    concat(...args: string[]): string {
      return args.filter((arg) => arg !== undefined && arg !== '').join(',');
    },
  } as const;

  export function enable(): void {
    _enabled = true;
  }

  export function disable(): void {
    _enabled = false;
  }

  export function isEnabled(): boolean {
    return _enabled;
  }

  export function addWriter(writer: TraceWriter): void {
    ensureDefaultWriter();
    _writers.push(writer);
  }

  export function removeWriter(writer: TraceWriter): void {
    ensureDefaultWriter();
    const index = _writers.indexOf(writer);
    if (index >= 0) {
      _writers.splice(index, 1);
    }
  }

  export function clearWriters(): void {
    _writersInitialized = true;
    _writers.length = 0;
  }

  export function setCategories(cats: string): void {
    _categories = Object.create(null) as Record<string, boolean>;
    addCategories(cats);
  }

  export function addCategories(cats: string): void {
    const split = cats.split(',');
    for (let i = 0; i < split.length; i++) {
      const trimmed = split[i]?.trim();
      if (trimmed) {
        _categories[trimmed] = true;
      }
    }
  }

  export function isCategorySet(category: string): boolean {
    return category in _categories;
  }

  export function write(message: unknown, category: string, type?: number): void {
    ensureDefaultWriter();

    if (type === messageType.error) {
      for (let i = 0; i < _writers.length; i++) {
        _writers[i]?.write(message, category, type);
      }
      return;
    }

    if (!_enabled) {
      return;
    }

    if (!(category in _categories)) {
      return;
    }

    for (let i = 0; i < _writers.length; i++) {
      _writers[i]?.write(message, category, type);
    }
  }

  export function notifyEvent(object: object, name: string, data?: unknown): void {
    if (!_enabled) {
      return;
    }

    for (let i = 0; i < _eventListeners.length; i++) {
      const listener = _eventListeners[i];
      if (!listener) continue;

      if (listener.filter) {
        const filters = listener.filter.split(',');
        for (let j = 0; j < filters.length; j++) {
          if (filters[j]?.trim() === name) {
            listener.on(object, name, data);
          }
        }
      } else {
        listener.on(object, name, data);
      }
    }
  }

  export function addEventListener(listener: TraceEventListener): void {
    _eventListeners.push(listener);
  }

  export function removeEventListener(listener: TraceEventListener): void {
    const index = _eventListeners.indexOf(listener);
    if (index >= 0) {
      _eventListeners.splice(index, 1);
    }
  }

  export function getErrorHandler(): TraceErrorHandler {
    return _errorHandler;
  }

  export function setErrorHandler(handler: TraceErrorHandler): void {
    _errorHandler = handler;
  }

  export function error(err: string | Error): void {
    if (!_errorHandler) {
      return;
    }

    const normalized = typeof err === 'string' ? new Error(err) : err;
    _errorHandler.handlerError(normalized);
  }
}
