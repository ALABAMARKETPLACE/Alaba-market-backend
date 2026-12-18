import { AllowedFileTypePipe } from "../IMAGE_COMPRESS/file-type.pipe";
import { ImgcompressController } from "../IMAGE_COMPRESS/img_compress.controller";
import { withoutDeliveryCode } from "../DELIVERY_COMPANY/hide-delivery-code.interceptor";
import { Order } from "../ORDER/order.entity";
import { StoreController } from "../STORE/store.controller";
import { StoreService } from "../STORE/store.service";
import { AuthGuard } from "./guards/auth.guard";
import { assertStoreOwnsOrder } from "./helpers/ownership";

describe("seller isolation", () => {
  const seller = { id: 1, storeId: 10, roles: ["seller"] };

  afterEach(() => jest.restoreAllMocks());

  it("lets a seller change their own orders only", async () => {
    const find = jest.spyOn(Order, "findByPk");

    find.mockResolvedValue({ storeId: 10 } as any);
    await expect(assertStoreOwnsOrder(seller, 5)).resolves.toBeUndefined();

    find.mockResolvedValue({ storeId: 11 } as any);
    await expect(assertStoreOwnsOrder(seller, 5)).rejects.toThrow(
      "another store",
    );
    await expect(
      assertStoreOwnsOrder({ roles: ["admin"] }, 5),
    ).resolves.toBeUndefined();
  });

  it("shows a seller their own dashboard only", async () => {
    const context = { storeService: { getSellerDashboardInfo: jest.fn() } };
    const view = async (id: number, user: object) =>
      StoreController.prototype.getDashboardInfo.call(context, id, { user });

    await view(10, seller);
    await view(11, { roles: ["admin"] });
    await expect(view(11, seller)).rejects.toThrow("another store");
    expect(context.storeService.getSellerDashboardInfo).toHaveBeenCalledTimes(2);
  });

  const save = async (data: object, allowStatus?: boolean) => {
    const store: any = {
      store_name: "Ada Stores",
      logo_upload: "logo.png",
      status: "pending",
      save: jest.fn().mockImplementation(() => Promise.resolve(store)),
    };
    const context = {
      StoreRepository: { findByPk: jest.fn().mockResolvedValue(store) },
    };
    await StoreService.prototype.update.call(
      context,
      data as any,
      10,
      allowStatus,
    );
    return store;
  };

  it("keeps the fields a profile save did not send", async () => {
    const store = await save({ phone: "0800" });

    expect(store).toMatchObject({
      phone: "0800",
      store_name: "Ada Stores",
      logo_upload: "logo.png",
      status: "pending",
    });
  });

  it("only lets an admin change approval status", async () => {
    expect((await save({ status: "approved" })).status).toBe("pending");
    expect((await save({ status: "approved" }, true)).status).toBe("approved");
  });
});

describe("delivery code", () => {
  it("is removed wherever it appears", () => {
    expect(
      withoutDeliveryCode({
        data: [{ order: { order_otp: "1234", pickup_code: "9" } }],
      }),
    ).toEqual({ data: [{ order: { pickup_code: "9" } }] });
  });
});

describe("uploads", () => {
  const file = (bytes: string) =>
    ({ buffer: Buffer.from(bytes, "latin1"), mimetype: "image/png" }) as any;

  it("judges a file by its contents, not its claimed type", () => {
    expect(new AllowedFileTypePipe().transform(file("\xff\xd8\xff0"))).toEqual(
      expect.objectContaining({ mimetype: "image/jpeg" }),
    );
    expect(() =>
      new AllowedFileTypePipe(true).transform(file("<html>")),
    ).toThrow();
    expect(() => new AllowedFileTypePipe().transform(file("%PDF-1"))).toThrow();
    expect(
      new AllowedFileTypePipe(true).transform(file("%PDF-1")).mimetype,
    ).toBe("application/pdf");
  });

  it("requires a login for video and print uploads only", () => {
    const needsLogin = (name: string) =>
      (
        Reflect.getMetadata(
          "__guards__",
          (ImgcompressController.prototype as any)[name],
        ) || []
      ).includes(AuthGuard);

    expect(needsLogin("uploadVideoToS3")).toBe(true);
    expect(needsLogin("uploadMultipleColorAndBWToS3")).toBe(true);
    // Used by sign-up forms before an account exists.
    expect(needsLogin("uploadFile")).toBe(false);
    expect(needsLogin("uploadFileToS3")).toBe(false);
  });
});
