import { ForbiddenException } from "@nestjs/common";
import { Products } from "../PRODUCTS/products.entity";
import { Role } from "../shared/enum/role.enum";
import { ProductVariant } from "./productvariant.entity";

type RequestUser = { storeId?: number; roles?: string[] };

const isAdmin = (user: RequestUser) =>
  !!user?.roles?.some(
    (role) => role === Role.Admin || role === Role.SuperAdmin,
  );

export async function assertOwnsProduct(user: RequestUser, productId: unknown) {
  if (isAdmin(user)) return;

  const product = await Products.findByPk(Number(productId) || 0);
  if (!product || Number(product.store_id) !== Number(user?.storeId)) {
    throw new ForbiddenException("This product belongs to another store.");
  }
}

export async function assertOwnsVariant(user: RequestUser, variantId: number) {
  if (isAdmin(user)) return;

  const variant = await ProductVariant.findByPk(variantId);
  await assertOwnsProduct(user, variant?.productId);
}
