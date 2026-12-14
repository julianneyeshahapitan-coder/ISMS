import type { DiscountType } from "./api";

export function formatDiscount(type: DiscountType, value: number): string {
  if (type === "free_shipping") return "Free shipping";
  return type === "percent" ? `${value}%` : `\u20B1${value}`;
}

export function formatPeso(value: number): string {
  return `\u20B1${value.toLocaleString()}`;
}

export function formatDate(isoDate: string): string {
  return new Date(`${isoDate}T00:00:00`).toLocaleDateString();
}