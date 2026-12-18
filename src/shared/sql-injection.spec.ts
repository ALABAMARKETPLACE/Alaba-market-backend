import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";
import { Op, Sequelize } from "sequelize";
import { PrintConfigerationService } from "../PRINT_CONFIGERATION/print_configeration.service";
import { CreateProductReviewsDto } from "../PRODUCT_REVIEWS/dto/create.dto";
import { RecommendationDto } from "../PRODUCT_SEARCH/dto/recommendation.dto";
import { ProductServiceMain } from "../PRODUCT_SEARCH/product_service_main";
import { Products } from "../PRODUCTS/products.entity";
import { CreateStoreReviewDto } from "../STORE_REVIEW/dto/createStoreReview.dto";

// Text that closes a quoted SQL string and adds its own condition.
const ATTACK = "x' OR (SELECT pg_sleep(5)) IS NULL --";

const invalidFields = async (dto: any, body: object) =>
  (await validate(plainToInstance(dto, body) as object)).map((e) => e.property);

describe("SQL injection", () => {
  it("escapes the search suggestion text", async () => {
    const sequelize = new Sequelize({ dialect: "postgres" });
    (Products as any).sequelize = sequelize;
    const findAll = jest.spyOn(Products, "findAll").mockResolvedValue([]);
    try {
      const context = {
        slugify: (value: string) => value,
        autoCompleteAttributes: ["name"],
      };
      await ProductServiceMain.prototype.getRecommendations.call(
        context,
        { query: ATTACK },
      );

      const sql: string = (findAll.mock.calls[0][0] as any).order[0].val;
      expect(sql).toContain("x'' OR");
      expect(sql).not.toContain("x' OR");
    } finally {
      findAll.mockRestore();
      delete (Products as any).sequelize;
    }
  });

  it("passes the print search as a value, not as SQL", async () => {
    const repository = {
      findAll: jest.fn().mockResolvedValue([]),
      count: jest.fn().mockResolvedValue(0),
    };

    await new PrintConfigerationService(repository as any).findAll({
      search: ATTACK,
    } as any);

    const [, colour] = repository.findAll.mock.calls[0][0].where[Op.or];
    expect(colour.logic[Op.iLike]).toBe(`%${ATTACK}%`);
    expect(colour.val).toBeUndefined();
  });

  it("rejects review ids that are not ids", async () => {
    expect(
      await invalidFields(CreateStoreReviewDto, {
        orderId: "1) OR (1=1",
        rating: 5,
        remark: "ok",
      }),
    ).toEqual(["orderId"]);
    expect(
      await invalidFields(CreateProductReviewsDto, {
        product_id: ATTACK,
        rating: 5,
        message: "ok",
      }),
    ).toEqual(["product_id"]);
  });

  it("still accepts normal requests", async () => {
    expect(
      await invalidFields(CreateStoreReviewDto, {
        orderId: "42",
        rating: 5,
        remark: "ok",
      }),
    ).toEqual([]);
    expect(
      await invalidFields(CreateProductReviewsDto, {
        product_id: "3f8b1c2e-9a4d-4e6f-8b2a-1c5d7e9f0a3b",
        rating: 5,
        message: "ok",
      }),
    ).toEqual([]);
    expect(await invalidFields(RecommendationDto, { query: "milk" })).toEqual(
      [],
    );
  });
});
