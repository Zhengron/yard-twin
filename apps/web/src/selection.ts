export type Selection =
  | { kind: 'park' }
  | { kind: 'warehouse'; code: string }
  | { kind: 'zone'; warehouse: string; zone: string }
  | { kind: 'aisle'; warehouse: string; zone: string; aisle: string }
  | { kind: 'rack'; code: string }
  | { kind: 'bin'; code: string }
  | { kind: 'dock'; code: string }
  | { kind: 'vehicle'; code: string }
  | { kind: 'order'; id: string }
