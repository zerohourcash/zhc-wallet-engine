export interface UtxoEntry {
  transactionId: string;
  outputIndex: number;
  value: number;
  scriptPubKey?: string;
  confirmations?: number;
  isStake?: boolean;
  isCoinbase?: boolean;
  coinbase?: boolean;
  generated?: boolean;
  coinstake?: boolean;
  isCoinstake?: boolean;
  type?: string;
  category?: string;
  kind?: string;
  scriptType?: string;
  txType?: string;
}

export interface Zrc20BalanceRow {
  addressHex: string;
  contract: string;
  address?: string;
  balance: number;
  symbol?: string;
  decimals: number;
  name?: string;
}
