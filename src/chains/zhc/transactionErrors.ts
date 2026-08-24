export type TransactionErrorCategory = "user" | "network" | "bug";

export interface ClassifiedTransactionError {
  category: TransactionErrorCategory;
  reason: string;
  message: string;
}

export function transactionErrorMessage(
  error: unknown,
  fallback = "Transaction failed.",
): string {
  if (error instanceof Error) return error.message || fallback;
  const message = String(error || "").trim();
  return message || fallback;
}

export function classifyTransactionError(
  error: unknown,
  fallback = "Transaction failed.",
): ClassifiedTransactionError {
  const message = transactionErrorMessage(error, fallback);
  const normalized = message.toLowerCase();

  if (
    /failed to fetch|networkerror|timeout|timed out|econnreset|econnrefused|err_connection|connection reset|connection closed|429|too many requests|rate limit|temporarily skipped|no rpc responded|no full-node rpc responded|all rpc nodes failed|cors/iu.test(
      normalized,
    )
  ) {
    return { category: "network", reason: "temporary_network", message };
  }
  if (
    /insufficient|not enough|exceeds balance|amount exceeds balance|balance too low|\bfee\b|\bgas\b|\benergy\b|\bbandwidth\b|\brent\b/iu.test(
      normalized,
    )
  ) {
    return {
      category: "user",
      reason: "insufficient_balance_or_fee",
      message,
    };
  }
  if (
    /invalid (?:evm |solana |tron |ton )?(?:address|amount)|invalid recipient|private keys?|txids?|text labels?|not owner|does not belong|dry-run failed|simulation failed|instructionerror|execution reverted|revert/iu.test(
      normalized,
    )
  ) {
    return { category: "user", reason: "invalid_or_rejected_input", message };
  }
  if (
    /nonce too low|replacement transaction underpriced|already known|already imported|known transaction|transaction already exists/iu.test(
      normalized,
    )
  ) {
    return {
      category: "user",
      reason: "already_submitted_or_nonce",
      message,
    };
  }
  return { category: "bug", reason: "internal_error", message };
}

export function isUserTransactionError(error: unknown): boolean {
  return classifyTransactionError(error).category === "user";
}
