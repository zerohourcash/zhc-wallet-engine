import type { UtxoEntry } from "./types.js";

export const ZHC_COINBASE_MATURITY_CONFIRMATIONS = 500;

export function zhcOutpoint(
  utxo: Pick<UtxoEntry, "transactionId" | "outputIndex">,
): string {
  return `${String(utxo.transactionId ?? "").trim().toLowerCase()}:${Number(
    utxo.outputIndex,
  )}`;
}

function boolish(value: unknown): boolean {
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return value !== 0;
  if (typeof value === "string") return /^(1|true|yes)$/iu.test(value.trim());
  return false;
}

export function isCoinbaseLikeUtxo(utxo: UtxoEntry): boolean {
  const row = utxo as UtxoEntry & Record<string, unknown>;
  if (
    boolish(row.isStake) ||
    boolish(row.isCoinbase) ||
    boolish(row.coinbase) ||
    boolish(row.generated) ||
    boolish(row.coinstake) ||
    boolish(row.isCoinstake)
  ) {
    return true;
  }

  const marker = [row.type, row.category, row.kind, row.scriptType, row.txType]
    .filter((value) => value != null)
    .join(" ")
    .toLowerCase();
  return /coinbase|coinstake|stake|generated/u.test(marker);
}

export function isImmatureCoinbaseLikeUtxo(utxo: UtxoEntry): boolean {
  const confirmations = Number(utxo.confirmations ?? 0);
  return (
    isCoinbaseLikeUtxo(utxo) &&
    confirmations <= ZHC_COINBASE_MATURITY_CONFIRMATIONS
  );
}

export function filterSpendableZhcUtxos(utxos: UtxoEntry[]): UtxoEntry[] {
  return utxos.filter((utxo) => !isImmatureCoinbaseLikeUtxo(utxo));
}
