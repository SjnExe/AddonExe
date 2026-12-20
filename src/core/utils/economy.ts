import { getEconomyConfig } from '@core/config/configurations.js';

interface EconomyConfig {
  currencySymbol?: string;
}

const currencySuffixes = [
  { value: 1e24, symbol: 'S' },
  { value: 1e21, symbol: 's' },
  { value: 1e18, symbol: 'Q' },
  { value: 1e15, symbol: 'q' },
  { value: 1e12, symbol: 'T' },
  { value: 1e9, symbol: 'B' },
  { value: 1e6, symbol: 'M' },
  { value: 1e3, symbol: 'k' },
] as const;

const parseCurrencyRegex = /^(\d+(?:\.\d+)?|\.\d+)([kKmMbBtTqQsS]?)$/;
const trailingZeroesRegex = /\.00$/;
const trailingDecimalZeroRegex = /(\.\d)0$/;

/**
 * Formats a number as a currency string, using the symbol from the config. Supports short forms like k, M, B, T.
 *
 * @param amount The amount to format.
 * @returns The formatted currency string (e.g., "$105k").
 */
export function formatCurrency(amount: number): string {
  const economyConfig = getEconomyConfig() as EconomyConfig;
  const symbol = economyConfig.currencySymbol ?? '$';
  if (!Number.isFinite(amount)) {
    return `${symbol}0.00`;
  }
  const isNegative = amount < 0;
  const absAmount = Math.abs(amount);

  const suffix = currencySuffixes.find((s) => absAmount >= s.value);

  // Use at most 2 decimal places for large numbers, but remove trailing zeros/decimal if whole
  const formattedAmount = suffix
    ? (absAmount / suffix.value).toFixed(2).replace(trailingZeroesRegex, '').replace(trailingDecimalZeroRegex, '$1') +
      suffix.symbol
    : absAmount.toFixed(2);

  return `${isNegative ? '-' : ''}${symbol}${formattedAmount}`;
}

/**
 * Parses a currency string (e.g., "1.5k", "2M", "500") into a number. Supports k, m, b, t suffixes (case insensitive).
 * Also accepts numbers directly. Returns NaN if the format is invalid.
 *
 * @param input The input string or number to parse.
 * @returns The parsed number or NaN.
 */
export function parseCurrency(input: string | number): number {
  if (typeof input === 'number') {
    return input;
  }
  if (!input || input.length === 0) {
    return Number.NaN;
  }

  const normalized = input.trim();
  const match = parseCurrencyRegex.exec(normalized);

  if (!match) {
    return Number.NaN;
  }

  const valueStr = match[1];
  const suffix = match[2] ?? '';

  if (valueStr === undefined) {
    return Number.NaN;
  }

  const value = Number.parseFloat(valueStr);

  if (Number.isNaN(value)) {
    return Number.NaN;
  }

  let multiplier = 1;
  switch (suffix) {
    case 'k':
    case 'K': {
      multiplier = 1000;
      break;
    }
    case 'm':
    case 'M': {
      multiplier = 1_000_000;
      break;
    }
    case 'b':
    case 'B': {
      multiplier = 1_000_000_000;
      break;
    }
    case 't':
    case 'T': {
      multiplier = 1_000_000_000_000;
      break;
    }
    case 'q': {
      multiplier = 1e15;
      break;
    }
    case 'Q': {
      multiplier = 1e18;
      break;
    }
    case 's': {
      multiplier = 1e21;
      break;
    }
    case 'S': {
      multiplier = 1e24;
      break;
    }
    default: {
      break;
    }
  }

  return value * multiplier;
}

/**
 * Validates a currency amount string input from commands or UI. Ensures the value is a valid positive/non-negative
 * number with at most 2 decimal places.
 */
export interface TaxPolicy {
  flatFee?: number;
  ratePercent?: number;
  tierThreshold?: number;
  aboveTierRatePercent?: number;
  minTax?: number;
  maxTax?: number;
}

/**
 * Calculates tax and net amount using an optional flat fee, continuous 2-tier percentage bracket, and min/max clamps.
 *
 * @param grossAmount Base transaction amount before tax.
 * @param policy Tax configuration rules.
 * @returns Computed tax, net amount after tax, and total cost including tax.
 */
export function calculateTaxWithPolicy(
  grossAmount: number,
  policy: TaxPolicy,
): { tax: number; netAmount: number; totalCost: number } {
  if (grossAmount <= 0) {
    return { tax: 0, netAmount: 0, totalCost: 0 };
  }

  const flat = Math.max(0, Number(policy.flatFee ?? 0));
  const baseRate = Math.max(0, Number(policy.ratePercent ?? 0)) / 100;
  const threshold = Number(policy.tierThreshold ?? 0);
  const aboveRate =
    policy.aboveTierRatePercent !== undefined ? Math.max(0, Number(policy.aboveTierRatePercent)) / 100 : baseRate;

  let pctTax: number;
  if (threshold > 0 && grossAmount > threshold) {
    pctTax = threshold * baseRate + (grossAmount - threshold) * aboveRate;
  } else {
    pctTax = grossAmount * baseRate;
  }

  let totalTax = flat + pctTax;
  const minTax = Number(policy.minTax ?? 0);
  const maxTax = Number(policy.maxTax ?? 0);
  if (minTax > 0 && totalTax > 0) {
    totalTax = Math.max(minTax, totalTax);
  }
  if (maxTax > 0) {
    totalTax = Math.min(maxTax, totalTax);
  }

  const roundedTax = Math.max(0, Math.round(totalTax * 100) / 100);
  const netAmount = Math.max(0, Math.round((grossAmount - roundedTax) * 100) / 100);
  const totalCost = Math.round((grossAmount + roundedTax) * 100) / 100;
  return { tax: roundedTax, netAmount, totalCost };
}

/**
 * Parses and validates a currency input string for finiteness, sign, and 2-decimal precision.
 *
 * @param amountStr Raw currency string.
 * @param requirePositive Whether zero should be rejected (defaults to true).
 * @returns Validated finite amount, or undefined if invalid.
 */
export function validateCurrencyAmount(amountStr: string, requirePositive = true): number | undefined {
  if (typeof amountStr !== 'string' || amountStr.trim().length === 0) {
    return undefined;
  }
  const amount = parseCurrency(amountStr);
  if (!Number.isFinite(amount)) {
    return undefined;
  }

  if (requirePositive && amount <= 0) {
    return undefined;
  }
  if (!requirePositive && amount < 0) {
    return undefined;
  }

  if (!Number.isInteger(amount) && Math.abs(amount - Number.parseFloat(amount.toFixed(2))) > 1e-6) {
    return undefined;
  }

  return amount;
}
