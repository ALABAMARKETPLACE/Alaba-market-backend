import { ForbiddenException } from "@nestjs/common";
import { Order } from "../../ORDER/order.entity";
import { ProductImage } from "../../PRODUCT_IMAGE/productimage.entity";
import { Products } from "../../PRODUCTS/products.entity";
import { RefundRequest } from "../../REFUND_REQUEST/refund-request.entity";
import { Role } from "../enum/role.enum";

export type RequestUser = { id?: number; storeId?: number; roles?: string[] };

export const isAdmin = (user: RequestUser): boolean =>
  !!user?.roles?.some(
    (role) => role === Role.Admin || role === Role.SuperAdmin,
  );

const assertSameStore = (user: RequestUser, storeId: unknown) => {
  if (!user?.storeId || Number(storeId) !== Number(user.storeId)) {
    throw new ForbiddenException("This belongs to another store.");
  }
};

// A record that does not exist is left to the handler, which answers 404.
export async function assertStoreOwnsOrder(
  user: RequestUser,
  orderId: number,
) {
  if (isAdmin(user)) return;

  const order: any = await Order.findByPk(orderId);
  if (order) assertSameStore(user, order.storeId);
}

export async function assertStoreOwnsProductImage(
  user: RequestUser,
  imageId: number,
) {
  if (isAdmin(user)) return;

  const image: any = await ProductImage.findByPk(imageId);
  if (!image) return;

  const product = await Products.findByPk(image.productId);
  assertSameStore(user, product?.store_id);
}

export async function assertStoreOwnsRefund(
  user: RequestUser,
  refundId: number,
) {
  if (isAdmin(user)) return;

  const refund: any = await RefundRequest.findByPk(refundId);
  if (!refund) return;

  const order: any = await Order.findByPk(refund.orderId);
  assertSameStore(user, order?.storeId);
}
