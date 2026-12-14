import type { ItemCondition } from "./api";

export const CONDITIONS: ItemCondition[] = ["brand_new", "like_new", "lightly_used", "used"];

export const CONDITION_LABEL: Record<ItemCondition, string> = {
  brand_new: "Brand new",
  like_new: "Like new",
  lightly_used: "Lightly used",
  used: "Used",
};

export function formatPrice(value: number): string {
  return `\u20B1${value.toLocaleString(undefined, {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })}`;
}