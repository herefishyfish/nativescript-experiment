import { Observable } from '../../observable.js';
import type { View } from '../../view.js';
import type { GridLayout } from './grid-layout-class.js';

export type GridUnitType = 'pixel' | 'star' | 'auto';

export function parseGridUnitType(value: string): GridUnitType {
  if (value === 'pixel' || value === 'star' || value === 'auto') {
    return value;
  }
  throw new Error(`Invalid GridUnitType value: ${String(value)}`);
}

export function validateViewArg(element: View): View {
  if (!element) {
    throw new Error('element cannot be null or undefined.');
  }
  return element;
}

export function validateItemSpec(itemSpec: ItemSpec): void {
  if (!itemSpec) {
    throw new Error('Value cannot be undefined.');
  }
  if (itemSpec.owner) {
    throw new Error('itemSpec is already added to GridLayout.');
  }
}

export class ItemSpec extends Observable {
  private _value: number;
  private _unitType: GridUnitType;

  owner: GridLayout | undefined = undefined;
  index = -1;
  _actualLength = 0;

  constructor();
  constructor(value: number, gridUnitType: GridUnitType);
  constructor(...args: unknown[]) {
    super();
    if (args.length === 0) {
      this._value = 1;
      this._unitType = 'star';
    } else if (args.length === 2) {
      const value = args[0];
      const type = args[1];
      if (typeof value === 'number' && typeof type === 'string') {
        if (value < 0 || Number.isNaN(value) || !Number.isFinite(value)) {
          throw new Error(`Value should not be negative, NaN or Infinity: ${value}`);
        }
        this._value = value;
        this._unitType = parseGridUnitType(type);
      } else {
        throw new Error('First argument should be number, second argument should be string.');
      }
    } else {
      throw new Error('ItemSpec expects 0 or 2 arguments');
    }
    this.index = -1;
  }

  static create(value: number, type: GridUnitType): ItemSpec {
    const spec = new ItemSpec();
    spec._value = value;
    spec._unitType = type;
    return spec;
  }

  get actualLength(): number {
    return this._actualLength;
  }

  set actualLength(value: number) {
    this._actualLength = value;
  }

  get gridUnitType(): GridUnitType {
    return this._unitType;
  }

  get isAbsolute(): boolean {
    return this._unitType === 'pixel';
  }

  get isAuto(): boolean {
    return this._unitType === 'auto';
  }

  get isStar(): boolean {
    return this._unitType === 'star';
  }

  get value(): number {
    return this._value;
  }

  toSpecString(): string {
    if (this._unitType === 'auto') {
      return 'auto';
    }
    if (this._unitType === 'star') {
      return this._value === 1 ? '*' : `${this._value}*`;
    }
    return String(this._value);
  }

  static equals(a: ItemSpec, b: ItemSpec): boolean {
    return (
      a.gridUnitType === b.gridUnitType &&
      a.value === b.value &&
      a.owner === b.owner &&
      a.index === b.index
    );
  }
}

export function parseItemSpecToken(token: string): ItemSpec {
  const trimmed = token.trim().toLowerCase();
  if (trimmed === '' || trimmed === '*') {
    return ItemSpec.create(1, 'star');
  }
  if (trimmed === 'auto') {
    return ItemSpec.create(1, 'auto');
  }
  if (trimmed.indexOf('*') !== -1) {
    const numStr = trimmed.replace('*', '').trim();
    const weight = numStr === '' ? 1 : Number.parseFloat(numStr);
    if (!Number.isFinite(weight) || weight < 0) {
      throw new Error(`Cannot parse item spec from string: ${token}`);
    }
    return ItemSpec.create(weight, 'star');
  }
  const px = Number.parseFloat(trimmed.replace(/(dip|px|dp)$/, ''));
  if (!Number.isFinite(px) || px < 0) {
    throw new Error(`Cannot parse item spec from string: ${token}`);
  }
  return ItemSpec.create(px, 'pixel');
}

export function parseItemSpecs(specString: string): ItemSpec[] {
  const trimmed = `${specString ?? ''}`.trim();
  if (trimmed === '') {
    return [];
  }
  const parts = trimmed.split(/[\s,]+/);
  const specs: ItemSpec[] = [];
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i]!.trim();
    if (part.length > 0) {
      specs.push(parseItemSpecToken(part));
    }
  }
  return specs;
}
