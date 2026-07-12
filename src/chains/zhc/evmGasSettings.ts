export const EVM_GAS_SETTINGS_EVENT = "zhc:evm-gas-settings";
export const EVM_GAS_LIMIT_STORAGE_KEY = "zhc_evm_max_gas_v1";
export const EVM_GAS_PRICE_SAT = 40;
export const DEFAULT_EVM_GAS_LIMIT = 1_000_000;
export const MIN_EVM_GAS_LIMIT = 50_000;
export const MAX_EVM_GAS_LIMIT = 10_000_000;
export const DEFAULT_EVM_GAS_RESERVE_ZHC =
  (DEFAULT_EVM_GAS_LIMIT * EVM_GAS_PRICE_SAT) / 1e8;

function storage(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

export function normalizeEvmGasLimit(value: unknown): number {
  const parsed = Math.floor(Number(value));
  if (!Number.isFinite(parsed)) return DEFAULT_EVM_GAS_LIMIT;
  return Math.min(MAX_EVM_GAS_LIMIT, Math.max(MIN_EVM_GAS_LIMIT, parsed));
}

export function getEvmGasLimit(): number {
  const saved = storage()?.getItem(EVM_GAS_LIMIT_STORAGE_KEY);
  return normalizeEvmGasLimit(saved ?? DEFAULT_EVM_GAS_LIMIT);
}

export function setEvmGasLimit(value: unknown): number {
  const normalized = normalizeEvmGasLimit(value);
  storage()?.setItem(EVM_GAS_LIMIT_STORAGE_KEY, String(normalized));
  try {
    window.dispatchEvent(new CustomEvent(EVM_GAS_SETTINGS_EVENT));
  } catch {
    // Non-browser tests can update storage without a window.
  }
  return normalized;
}

export function getEvmGasReserveZhc(limit = getEvmGasLimit()): number {
  return (normalizeEvmGasLimit(limit) * EVM_GAS_PRICE_SAT) / 1e8;
}

export function formatEvmGasReserveZhc(limit = getEvmGasLimit()): string {
  return getEvmGasReserveZhc(limit)
    .toFixed(8)
    .replace(/\.?0+$/u, "");
}

export function subscribeEvmGasSettings(callback: () => void): () => void {
  const handler = () => callback();
  window.addEventListener(EVM_GAS_SETTINGS_EVENT, handler);
  window.addEventListener("storage", handler);
  return () => {
    window.removeEventListener(EVM_GAS_SETTINGS_EVENT, handler);
    window.removeEventListener("storage", handler);
  };
}
