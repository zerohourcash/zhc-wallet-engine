export type WalletChainId =
  | "zhc"
  | "bitcoin-mainnet"
  | "bitcoin-testnet"
  | "qtum-mainnet"
  | "qtum-testnet"
  | "ethereum-mainnet"
  | "ethereum-sepolia"
  | "polygon-mainnet"
  | "bsc-mainnet"
  | "bsc-testnet"
  | "opbnb-mainnet"
  | "opbnb-testnet"
  | "tron-mainnet"
  | "tron-nile"
  | "solana-mainnet"
  | "solana-devnet"
  | "ton-mainnet"
  | "ton-testnet"
  | "erachain-cep1"
  | `evm:${string}`;

export const ZHC_SEND_DISPLAY_FEE_RESERVE = 0.1;

export const EXTERNAL_NATIVE_SEND_FEE_RESERVE: Partial<
  Record<WalletChainId, number>
> = {
  "bitcoin-mainnet": 0.00005,
  "bitcoin-testnet": 0.00005,
  "qtum-mainnet": 0.01,
  "qtum-testnet": 0.01,
  "ethereum-mainnet": 0.002,
  "ethereum-sepolia": 0.002,
  "polygon-mainnet": 0.05,
  "bsc-mainnet": 0.0005,
  "bsc-testnet": 0.0005,
  "opbnb-mainnet": 0.00001,
  "opbnb-testnet": 0.00001,
  "tron-mainnet": 2,
  "tron-nile": 2,
  "solana-mainnet": 0.00001,
  "solana-devnet": 0.00001,
  "ton-mainnet": 0.1,
  "ton-testnet": 0.1,
};

export type SendPreflightKind =
  | "zhc"
  | "external-native"
  | "external-token"
  | "token";

export interface SendPreflightInput {
  kind: SendPreflightKind;
  chainId: WalletChainId;
  symbol: string;
  amountText: string;
  activeBalance: number;
  visibleBalance: number;
  nativeFeeBalance?: number;
  zhcFeeReserve?: number;
  zhcServiceFeeReserve?: number;
  externalFeeReserve?: number;
}

export interface SendPreflightResult {
  amount: number;
  feeReserve: number;
  maxSendable: number;
  amountExceedsMax: boolean;
  nativeFeeInsufficient: boolean;
  pendingConfirmationLimited: boolean;
}

export function calculateSendPreflight(
  input: SendPreflightInput,
): SendPreflightResult {
  const amount = Number(input.amountText);
  const activeBalance = Number.isFinite(input.activeBalance)
    ? Math.max(0, input.activeBalance)
    : 0;
  const visibleBalance = Number.isFinite(input.visibleBalance)
    ? Math.max(0, input.visibleBalance)
    : 0;
  const feeReserve =
    input.kind === "zhc"
      ? (input.zhcFeeReserve ?? ZHC_SEND_DISPLAY_FEE_RESERVE) +
        Math.max(0, Number(input.zhcServiceFeeReserve ?? 0))
      : input.kind === "external-native" || input.kind === "external-token"
        ? (input.externalFeeReserve ??
          EXTERNAL_NATIVE_SEND_FEE_RESERVE[input.chainId] ??
          0)
        : 0;
  const maxSendable =
    input.kind === "zhc" || input.kind === "external-native"
      ? Math.max(0, activeBalance - feeReserve)
      : activeBalance;
  const nativeFeeBalance = Number(input.nativeFeeBalance ?? 0);
  return {
    amount,
    feeReserve,
    maxSendable,
    amountExceedsMax:
      Number.isFinite(amount) && amount > 0 && amount > maxSendable + 1e-12,
    nativeFeeInsufficient:
      input.kind === "external-token" &&
      feeReserve > 0 &&
      Number.isFinite(nativeFeeBalance) &&
      nativeFeeBalance + 1e-12 < feeReserve,
    pendingConfirmationLimited:
      input.kind === "zhc" &&
      visibleBalance > 0 &&
      activeBalance + 1e-12 < visibleBalance,
  };
}
