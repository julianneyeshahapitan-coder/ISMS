import type { Voucher } from "./api";
import type { Fulfillment } from "./shop";

// Must match SHIPPING_FEE in server/orderService.ts. The server always recalculates the real amounts.
export const SHIPPING_FEE = 20;

export interface Quote {
  subtotal: number;
  discount: number;
  shipping: number;
  total: number;
}

export function quote(
  subtotal: number,
  fulfillment: Fulfillment,
  discountVoucher: Voucher | null,
  shippingVoucher: Voucher | null
): Quote {
  let discount = 0;
  if (discountVoucher && discountVoucher.discountType !== "free_shipping" && subtotal >= discountVoucher.minSpend) {
    discount =
      discountVoucher.discountType === "percent"
        ? Math.round(subtotal * discountVoucher.discountValue) / 100
        : discountVoucher.discountValue;
    discount = Math.min(discount, subtotal);
  }
  const delivery = fulfillment === "delivery";
  const freeShipping =
    delivery && shippingVoucher !== null && shippingVoucher.discountType === "free_shipping" && subtotal >= shippingVoucher.minSpend;
  const shipping = delivery && !freeShipping ? SHIPPING_FEE : 0;
  return { subtotal, discount, shipping, total: subtotal - discount + shipping };
}
