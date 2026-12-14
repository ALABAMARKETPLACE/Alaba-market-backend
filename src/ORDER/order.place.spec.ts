import { describe, expect, it, jest } from "@jest/globals";
import { ServiceUnavailableException } from "@nestjs/common";
import { OrderPlaceService } from "./order.place";

describe("OrderPlaceService.create when saving the order fails", () => {
  const run = async (failure: Error, paymentConfirmed: boolean) => {
    const orderRepository = {
      sequelize: {
        transaction: jest.fn(async () => {
          throw failure;
        }),
      },
    };
    const orderLogService = {
      create: jest.fn(async () => ({ data: [] })),
    };
    const service = new OrderPlaceService(
      orderRepository as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      orderLogService as any,
      {} as any,
    );

    const outcome = await service
      .create(
        1,
        { cart: [], payment: { type: "paystack", ref: "ref_1" } } as any,
        { skipDeliveryTokenVerification: true, paymentConfirmed },
      )
      .then(
        () => "resolved",
        (error) => error,
      );

    return { outcome, orderLogService };
  };

  it("rethrows a database error for a confirmed payment so it can be retried", async () => {
    const failure = new Error("out of shared memory");
    const { outcome, orderLogService } = await run(failure, true);

    expect(outcome).toBe(failure);
    expect(orderLogService.create).not.toHaveBeenCalled();
  });

  it("still records a failed order for a business error", async () => {
    const { outcome, orderLogService } = await run(
      new ServiceUnavailableException("Product out of stock"),
      true,
    );

    expect(outcome).toBe("resolved");
    expect(orderLogService.create).toHaveBeenCalledTimes(1);
  });

  it("keeps the failed-order fallback for direct order requests", async () => {
    const { outcome, orderLogService } = await run(
      new Error("out of shared memory"),
      false,
    );

    expect(outcome).toBe("resolved");
    expect(orderLogService.create).toHaveBeenCalledTimes(1);
  });
});
