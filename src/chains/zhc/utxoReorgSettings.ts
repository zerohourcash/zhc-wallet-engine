export const ZHC_UTXO_REORG_DEFAULT_BATCH_SIZE = 100;
export const ZHC_UTXO_REORG_MIN_BATCH_SIZE = 10;
export const ZHC_UTXO_REORG_MAX_BATCH_SIZE = 500;
export const ZHC_UTXO_REORG_BATCH_STEP = 1;
export const ZHC_UTXO_SPLIT_DEFAULT_OUTPUT_COUNT = 10;
export const ZHC_UTXO_SPLIT_MIN_OUTPUT_COUNT = 2;
export const ZHC_UTXO_SPLIT_MAX_OUTPUT_COUNT = 100;
export const ZHC_UTXO_REORG_SETTINGS_EVENT = "zhc-utxo-reorg-settings-changed";

const BATCH_SIZE_KEY = "zhc_utxo_reorg_batch_size_v1";
const SHOW_MANUAL_REORG_KEY = "zhc_show_manual_utxo_reorg_v1";
const DISABLE_REORG_RECOMMENDATION_KEY =
  "zhc_disable_utxo_reorg_recommendation_v1";
const SPLIT_OUTPUT_COUNT_KEY = "zhc_utxo_split_output_count_v1";
const SHOW_UTXO_DETAILS_KEY = "zhc_show_utxo_details_v1";

interface ZhcUtxoReorgSettingsEventDetail {
  batchSize?: number;
  showManualReorg?: boolean;
  disableReorgRecommendation?: boolean;
  splitOutputCount?: number;
  showUtxoDetails?: boolean;
}

export function normalizeZhcUtxoReorgBatchSize(value: unknown): number {
  if (value === null || value === undefined || value === "") {
    return ZHC_UTXO_REORG_DEFAULT_BATCH_SIZE;
  }
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return ZHC_UTXO_REORG_DEFAULT_BATCH_SIZE;
  const normalized = Math.floor(parsed);
  return Math.max(
    ZHC_UTXO_REORG_MIN_BATCH_SIZE,
    Math.min(ZHC_UTXO_REORG_MAX_BATCH_SIZE, normalized),
  );
}

export function getZhcUtxoReorgBatchSize(): number {
  if (typeof globalThis.localStorage === "undefined") {
    return ZHC_UTXO_REORG_DEFAULT_BATCH_SIZE;
  }
  return normalizeZhcUtxoReorgBatchSize(
    globalThis.localStorage.getItem(BATCH_SIZE_KEY),
  );
}

export function setZhcUtxoReorgBatchSize(value: unknown): number {
  const next = normalizeZhcUtxoReorgBatchSize(value);
  if (typeof globalThis.localStorage !== "undefined") {
    globalThis.localStorage.setItem(BATCH_SIZE_KEY, String(next));
  }
  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent<ZhcUtxoReorgSettingsEventDetail>(
        ZHC_UTXO_REORG_SETTINGS_EVENT,
        {
          detail: { batchSize: next },
        },
      ),
    );
  }
  return next;
}

export function normalizeZhcUtxoSplitOutputCount(value: unknown): number {
  if (value === null || value === undefined || value === "") {
    return ZHC_UTXO_SPLIT_DEFAULT_OUTPUT_COUNT;
  }
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return ZHC_UTXO_SPLIT_DEFAULT_OUTPUT_COUNT;
  const normalized = Math.floor(parsed);
  return Math.max(
    ZHC_UTXO_SPLIT_MIN_OUTPUT_COUNT,
    Math.min(ZHC_UTXO_SPLIT_MAX_OUTPUT_COUNT, normalized),
  );
}

export function getZhcUtxoSplitOutputCount(): number {
  if (typeof globalThis.localStorage === "undefined") {
    return ZHC_UTXO_SPLIT_DEFAULT_OUTPUT_COUNT;
  }
  return normalizeZhcUtxoSplitOutputCount(
    globalThis.localStorage.getItem(SPLIT_OUTPUT_COUNT_KEY),
  );
}

export function setZhcUtxoSplitOutputCount(value: unknown): number {
  const next = normalizeZhcUtxoSplitOutputCount(value);
  if (typeof globalThis.localStorage !== "undefined") {
    globalThis.localStorage.setItem(SPLIT_OUTPUT_COUNT_KEY, String(next));
  }
  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent<ZhcUtxoReorgSettingsEventDetail>(
        ZHC_UTXO_REORG_SETTINGS_EVENT,
        {
          detail: { splitOutputCount: next },
        },
      ),
    );
  }
  return next;
}

export function isManualZhcUtxoReorgVisible(): boolean {
  if (typeof globalThis.localStorage === "undefined") return false;
  return globalThis.localStorage.getItem(SHOW_MANUAL_REORG_KEY) === "1";
}

export function setManualZhcUtxoReorgVisible(enabled: boolean): boolean {
  const next = Boolean(enabled);
  if (typeof globalThis.localStorage !== "undefined") {
    if (next) {
      globalThis.localStorage.setItem(SHOW_MANUAL_REORG_KEY, "1");
    } else {
      globalThis.localStorage.removeItem(SHOW_MANUAL_REORG_KEY);
    }
  }
  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent<ZhcUtxoReorgSettingsEventDetail>(
        ZHC_UTXO_REORG_SETTINGS_EVENT,
        {
          detail: { showManualReorg: next },
        },
      ),
    );
  }
  return next;
}

export function isZhcUtxoReorgRecommendationDisabled(): boolean {
  if (typeof globalThis.localStorage === "undefined") return false;
  return globalThis.localStorage.getItem(DISABLE_REORG_RECOMMENDATION_KEY) === "1";
}

export function setZhcUtxoReorgRecommendationDisabled(
  disabled: boolean,
): boolean {
  const next = Boolean(disabled);
  if (typeof globalThis.localStorage !== "undefined") {
    if (next) {
      globalThis.localStorage.setItem(DISABLE_REORG_RECOMMENDATION_KEY, "1");
    } else {
      globalThis.localStorage.removeItem(DISABLE_REORG_RECOMMENDATION_KEY);
    }
  }
  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent<ZhcUtxoReorgSettingsEventDetail>(
        ZHC_UTXO_REORG_SETTINGS_EVENT,
        {
          detail: { disableReorgRecommendation: next },
        },
      ),
    );
  }
  return next;
}

export function isZhcUtxoDetailsVisible(): boolean {
  if (typeof globalThis.localStorage === "undefined") return false;
  return globalThis.localStorage.getItem(SHOW_UTXO_DETAILS_KEY) === "1";
}

export function setZhcUtxoDetailsVisible(enabled: boolean): boolean {
  const next = Boolean(enabled);
  if (typeof globalThis.localStorage !== "undefined") {
    if (next) {
      globalThis.localStorage.setItem(SHOW_UTXO_DETAILS_KEY, "1");
    } else {
      globalThis.localStorage.removeItem(SHOW_UTXO_DETAILS_KEY);
    }
  }
  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent<ZhcUtxoReorgSettingsEventDetail>(
        ZHC_UTXO_REORG_SETTINGS_EVENT,
        {
          detail: { showUtxoDetails: next },
        },
      ),
    );
  }
  return next;
}

export function subscribeZhcUtxoReorgSettings(
  listener: (batchSize: number) => void,
): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = (event: Event) => {
    const detail = (event as CustomEvent<ZhcUtxoReorgSettingsEventDetail>)
      .detail;
    if (detail?.batchSize === undefined) return;
    listener(normalizeZhcUtxoReorgBatchSize(detail.batchSize));
  };
  window.addEventListener(ZHC_UTXO_REORG_SETTINGS_EVENT, handler);
  listener(getZhcUtxoReorgBatchSize());
  return () =>
    window.removeEventListener(ZHC_UTXO_REORG_SETTINGS_EVENT, handler);
}

export function subscribeManualZhcUtxoReorgVisibility(
  listener: (enabled: boolean) => void,
): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = (event: Event) => {
    const detail = (event as CustomEvent<ZhcUtxoReorgSettingsEventDetail>)
      .detail;
    if (detail?.showManualReorg === undefined) return;
    listener(Boolean(detail.showManualReorg));
  };
  window.addEventListener(ZHC_UTXO_REORG_SETTINGS_EVENT, handler);
  listener(isManualZhcUtxoReorgVisible());
  return () =>
    window.removeEventListener(ZHC_UTXO_REORG_SETTINGS_EVENT, handler);
}

export function subscribeZhcUtxoReorgRecommendationDisabled(
  listener: (disabled: boolean) => void,
): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = (event: Event) => {
    const detail = (event as CustomEvent<ZhcUtxoReorgSettingsEventDetail>)
      .detail;
    if (detail?.disableReorgRecommendation === undefined) return;
    listener(Boolean(detail.disableReorgRecommendation));
  };
  window.addEventListener(ZHC_UTXO_REORG_SETTINGS_EVENT, handler);
  listener(isZhcUtxoReorgRecommendationDisabled());
  return () =>
    window.removeEventListener(ZHC_UTXO_REORG_SETTINGS_EVENT, handler);
}

export function subscribeZhcUtxoSplitOutputCount(
  listener: (outputCount: number) => void,
): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = (event: Event) => {
    const detail = (event as CustomEvent<ZhcUtxoReorgSettingsEventDetail>)
      .detail;
    if (detail?.splitOutputCount === undefined) return;
    listener(normalizeZhcUtxoSplitOutputCount(detail.splitOutputCount));
  };
  window.addEventListener(ZHC_UTXO_REORG_SETTINGS_EVENT, handler);
  listener(getZhcUtxoSplitOutputCount());
  return () =>
    window.removeEventListener(ZHC_UTXO_REORG_SETTINGS_EVENT, handler);
}

export function subscribeZhcUtxoDetailsVisibility(
  listener: (enabled: boolean) => void,
): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = (event: Event) => {
    const detail = (event as CustomEvent<ZhcUtxoReorgSettingsEventDetail>)
      .detail;
    if (detail?.showUtxoDetails === undefined) return;
    listener(Boolean(detail.showUtxoDetails));
  };
  window.addEventListener(ZHC_UTXO_REORG_SETTINGS_EVENT, handler);
  listener(isZhcUtxoDetailsVisible());
  return () =>
    window.removeEventListener(ZHC_UTXO_REORG_SETTINGS_EVENT, handler);
}
