export interface Balance {
  spendable: number;
  pending: number;
}

export const EMPTY_BALANCE: Balance = { spendable: 0, pending: 0 };
