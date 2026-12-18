import {
  Body,
  Controller,
  Delete,
  HttpCode,
  Param,
  ParseIntPipe,
  Post,
  Req,
  UseGuards,
} from "@nestjs/common";
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiParam,
  ApiTags,
} from "@nestjs/swagger";
import { ProductVariantService } from "./productvariant.service";
import { ProductVariantDto } from "./dto/productvariant.dto";
import {
  AddNewProductVariantDto,
} from "./dto/createProductVariant.dto";
import { DataResponseDto } from "../shared/dto/data-response-dto";
import { ApiDataArrayResponse } from "../shared/decorator/dto-dataArray.decorator";
import { Roles } from "../shared/decorator/roles.decorator";
import { Role } from "../shared/enum/role.enum";
import { AuthGuard } from "../shared/guards/auth.guard";
import { assertOwnsProduct, assertOwnsVariant } from "./variant-ownership";

@Controller("productvariant")
@ApiTags("productvariant")
export class ProductVariantController {
  constructor(private readonly productvariantService: ProductVariantService) {}

  @Roles(Role.Seller, Role.Admin, Role.SuperAdmin)
  @UseGuards(AuthGuard)
  @Post("add_variants")
  @ApiDataArrayResponse(ProductVariantDto)
  @HttpCode(201)
  @ApiBearerAuth()
  async create(
    @Body() { data, name, productId }: AddNewProductVariantDto,
    @Req() req: any,
  ): Promise<DataResponseDto> {
    await assertOwnsProduct(req.user, productId);
    return this.productvariantService.addNewVariants(productId, name, data);
  }

  @Roles(Role.Seller, Role.Admin, Role.SuperAdmin)
  @UseGuards(AuthGuard)
  @Delete("delete/:id")
  @ApiOkResponse({ type: ProductVariantDto })
  @ApiParam({ name: "id", required: true })
  @ApiBearerAuth()
  async delete(
    @Param("id", new ParseIntPipe()) id: number,
    @Req() req: any,
  ): Promise<DataResponseDto> {
    await assertOwnsVariant(req.user, id);
    return this.productvariantService.deleteVariant(id);
  }
}
