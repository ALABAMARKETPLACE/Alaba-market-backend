import { Injectable } from "@nestjs/common";
import { Op, Sequelize, WhereOptions } from "sequelize";
import { Category } from "../CATEGORY/category.entity";
import { Products } from "../PRODUCTS/products.entity";
import { createStructuredLogger } from "../shared/logger/structured-logger";
import { SubCategory } from "../SUB_CATEGORY/sub_category.entity";
import { buildIndex, SearchResult } from "./search-ranking";

const appLog = createStructuredLogger("product_search_index");

// New and edited products become searchable within this time.
const REFRESH_AFTER_MS = 60_000;

type Search = ReturnType<typeof buildIndex>;

/** SQL that keeps rows in the order the ids were ranked. */
export const byRank = (ids: number[]) =>
  Sequelize.literal(
    `array_position(ARRAY[${ids.map(Number).join(",") || "0"}]::bigint[], "Products"."_id"::bigint)`,
  );

/** Condition limiting a query to the matched products. */
export const matching = (ids: number[]): WhereOptions => ({
  _id: { [Op.in]: ids },
});

@Injectable()
export class ProductSearchIndex {
  private current: Search;
  private builtAt = 0;
  private building: Promise<Search>;

  async search(query: string): Promise<SearchResult> {
    if (!this.current || Date.now() - this.builtAt > REFRESH_AFTER_MS) {
      this.building ??= this.build().finally(() => (this.building = undefined));
      // Once there is an index, search it while the new one is being built.
      if (!this.current) await this.building;
      else this.building.catch((err) => appLog.error("Could not refresh search index", err));
    }
    return this.current(String(query));
  }

  private async build(): Promise<Search> {
    const [products, categories, subCategories] = await Promise.all([
      Products.findAll({
        attributes: ["_id", "name", "brand", "category", "subCategory", "bar_code"],
        raw: true,
        // The entity's afterFind hook expects model instances, not raw rows.
        hooks: false,
      } as any) as Promise<any[]>,
      Category.findAll({ raw: true }) as Promise<any[]>,
      SubCategory.findAll({ raw: true }) as Promise<any[]>,
    ]);
    const names = (rows: any[], key: string) =>
      new Map(rows.map((row) => [Number(row[key]), row.name as string]));
    const categoryName = names(categories, "id");
    const subCategoryName = names(subCategories, "_id");

    this.current = buildIndex(
      products.map((product) => ({
        _id: Number(product._id),
        name: product.name,
        brand: product.brand,
        barCode: product.bar_code,
        category: categoryName.get(Number(product.category)),
        subCategory: subCategoryName.get(Number(product.subCategory)),
      })),
    );
    this.builtAt = Date.now();
    return this.current;
  }
}
