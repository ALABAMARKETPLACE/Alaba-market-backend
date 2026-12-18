import { DeliveryAccessService } from "../DELIVERY_COMPANY/delivery-access.service";
import { DeliveryCompanyController } from "../DELIVERY_COMPANY/delivery_company.controller";
import { EnquiryController } from "../ENQUIRIES/enquiry.controller";
import { IndividualSellerController } from "../INDIVIDUAL_SELLER/individualseller.controller";
import { InvoiceController } from "../INVOICE/invoice.controller";
import { NotificationsController } from "../NOTIFICATIONS/notification.controller";
import { OffersController } from "../OFFERS/offers.controller";
import { PaymentGatewayController } from "../PAYMENT_GATEWAY/payment_gateway.controller";
import { PaystackController } from "../PAYSTACK_PAYMENT/paystack.controller";
import { PrintConfigerationController } from "../PRINT_CONFIGERATION/print_configeration.controller";
import { ProductVariantController } from "../PRODUCT_VARIANTS/productvariant.controller";
import { SettlementsController } from "../SETTLEMENTS/settlements.controller";
import { AuthGuard } from "./guards/auth.guard";

const PUBLIC_DELIVERY_ROUTES = [
  "registerDeliveryCompany",
  "registerDriver",
];

const guarded = (controller: any, handler: string) =>
  (
    Reflect.getMetadata("__guards__", controller.prototype[handler]) || []
  ).includes(AuthGuard);

const roles = (controller: any, handler: string): string[] | undefined =>
  Reflect.getMetadata("roles", controller.prototype[handler]);

// Every route handler declared on a controller.
const handlers = (controller: any) =>
  Object.getOwnPropertyNames(controller.prototype).filter(
    (name) =>
      name !== "constructor" &&
      Reflect.getMetadata("path", controller.prototype[name]) !== undefined,
  );

describe("route access", () => {
  it("requires a login on every delivery route except sign-up", () => {
    const open = handlers(DeliveryCompanyController).filter(
      (name) => !guarded(DeliveryCompanyController, name),
    );

    expect(open.sort()).toEqual(PUBLIC_DELIVERY_ROUTES);
  });

  it.each([
    [DeliveryCompanyController, ["updateStatus", "updateDriverStatus", "getAllDrivers", "getAllDeliveryCompanies", "debugOrders"]],
    [IndividualSellerController, ["findOne", "requestDocumentMail", "update", "delete"]],
    [SettlementsController, ["update", "updateStatus"]],
    [PaystackController, ["createRefund"]],
    [PaymentGatewayController, ["refund"]],
    [OffersController, ["create"]],
    [PrintConfigerationController, ["createMany", "update", "delete"]],
    [NotificationsController, ["Test"]],
    [EnquiryController, ["update", "patch", "delete"]],
    [InvoiceController, ["delete"]],
  ] as [any, string[]][])("keeps %p admin actions to admins", (controller, names) => {
    for (const name of names) {
      expect([name, guarded(controller, name)]).toEqual([name, true]);
      expect([name, roles(controller, name)]).toEqual([
        name,
        ["admin", "super_admin"],
      ]);
    }
  });

  it("limits variants and invoice creation to sellers and admins", () => {
    for (const [controller, name] of [
      [ProductVariantController, "create"],
      [ProductVariantController, "delete"],
      [InvoiceController, "create"],
    ] as [any, string][]) {
      expect(guarded(controller, name)).toBe(true);
      expect(roles(controller, name)).toContain("seller");
    }
  });
});

describe("delivery ownership", () => {
  const profile = (user_id: number, status = "approved") => ({
    findOne: jest.fn().mockResolvedValue({ user_id, status }),
  });
  const service = (companies: any, drivers = profile(99)) =>
    new DeliveryAccessService(companies, drivers as any, {} as any);
  const owner = { id: 7, roles: ["user"] };

  it("lets the owner and admins in", async () => {
    await expect(service(profile(7)).company(owner, 1)).resolves.toBeUndefined();
    await expect(
      service(profile(8)).company({ id: 1, roles: ["admin"] }, 1),
    ).resolves.toBeUndefined();
  });

  it("keeps out other accounts, unapproved ones and bad ids", async () => {
    await expect(service(profile(8)).company(owner, 1)).rejects.toThrow();
    await expect(
      service(profile(7, "pending")).company(owner, 1),
    ).rejects.toThrow();
    await expect(service(profile(7)).company(owner, "abc")).rejects.toThrow();
    await expect(
      service(profile(7, "pending")).company(owner, 1, false),
    ).resolves.toBeUndefined();
  });

  it("does not let one side send an invitation as the other", async () => {
    await expect(
      service(profile(7)).sender(owner, {
        initiated_by: "driver",
        driver_id: 3,
        delivery_company_id: 1,
      }),
    ).rejects.toThrow();
  });
});
