import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Put,
  Query,
  UseGuards,
  UseInterceptors,
  UploadedFile,
  Req,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { DeliveryCompanyService } from "./delivery_company.service";
import { DeliveryAccessService } from "./delivery-access.service";
import { CreateDeliveryCompanyDto } from "./dto/create_delivery_company.dto";
import { CreateDriverDto } from "./dto/create_driver.dto";
import { Roles } from "../shared/decorator/roles.decorator";
import { Role } from "../shared/enum/role.enum";
import { AuthGuard } from "../shared/guards/auth.guard";
import { HideDeliveryCodeInterceptor } from "./hide-delivery-code.interceptor";

@Controller("delivery")
@UseInterceptors(HideDeliveryCodeInterceptor)
export class DeliveryCompanyController {
  constructor(
    private readonly deliveryCompanyService: DeliveryCompanyService,
    private readonly access: DeliveryAccessService,
  ) {}

  @Post("company/register")
  async registerDeliveryCompany(@Body() dto: CreateDeliveryCompanyDto) {
    return await this.deliveryCompanyService.registerDeliveryCompany(dto);
  }

  @Post("driver/register")
  async registerDriver(@Body() dto: CreateDriverDto) {
    return await this.deliveryCompanyService.registerDriver(dto);
  }

  @Roles(Role.Admin, Role.SuperAdmin)
  @UseGuards(AuthGuard)
  @Get("companies")
  async getAllDeliveryCompanies(
    @Query("status") status?: string,
    @Query("search") search?: string,
  ) {
    return await this.deliveryCompanyService.getAllDeliveryCompanies(status, search);
  }

  @UseGuards(AuthGuard)
  @Get("companies/approved")
  async getApprovedDeliveryCompanies() {
    return await this.deliveryCompanyService.getApprovedDeliveryCompanies();
  }

  @UseGuards(AuthGuard)
  @Get("company/:id")
  async getDeliveryCompanyById(
    @Param("id") id: number,
    @Req() req: any,
  ) {
    await this.access.company(req.user, id, false);
    return await this.deliveryCompanyService.getDeliveryCompanyById(id);
  }

  @Roles(Role.Admin, Role.SuperAdmin)
  @UseGuards(AuthGuard)
  @Put("company/:id/status")
  async updateStatus(
    @Param("id") id: number,
    @Body() body: { status: string; remark?: string },
  ) {
    return await this.deliveryCompanyService.updateStatus(
      id,
      body.status,
      body.remark,
    );
  }

  @Roles(Role.Admin, Role.SuperAdmin)
  @UseGuards(AuthGuard)
  @Get("drivers")
  async getAllDrivers(
    @Query("status") status?: string,
    @Query("search") search?: string,
  ) {
    return await this.deliveryCompanyService.getAllDrivers(status, search);
  }

  @UseGuards(AuthGuard)
  @Get("driver/:id")
  async getDriverById(
    @Param("id") id: number,
    @Req() req: any,
  ) {
    await this.access.driver(req.user, id, false);
    return await this.deliveryCompanyService.getDriverById(id);
  }

  @Roles(Role.Admin, Role.SuperAdmin)
  @UseGuards(AuthGuard)
  @Put("driver/:id/status")
  async updateDriverStatus(
    @Param("id") id: number,
    @Body() body: { status: string; remark?: string },
  ) {
    return await this.deliveryCompanyService.updateDriverStatus(
      id,
      body.status,
      body.remark,
    );
  }

  @UseGuards(AuthGuard)
  @Post("invitation/send")
  async sendInvitation(
    @Body() body: {
      driver_id: number;
      delivery_company_id: number;
      initiated_by: "driver" | "company";
      message?: string;
    },
    @Req() req: any,
  ) {
    await this.access.sender(req.user, body);
    return await this.deliveryCompanyService.sendInvitation(
      body.driver_id,
      body.delivery_company_id,
      body.initiated_by,
      body.message,
    );
  }

  @UseGuards(AuthGuard)
  @Get("invitation/driver/:driverId")
  async getDriverInvitations(@Param("driverId") driverId: number,
    @Req() req: any,
  ) {
    await this.access.driver(req.user, driverId);
    return await this.deliveryCompanyService.getDriverInvitations(driverId);
  }

  @UseGuards(AuthGuard)
  @Get("invitation/company/:companyId")
  async getCompanyInvitations(@Param("companyId") companyId: number,
    @Req() req: any,
  ) {
    await this.access.company(req.user, companyId);
    return await this.deliveryCompanyService.getCompanyInvitations(companyId);
  }

  @UseGuards(AuthGuard)
  @Post("invitation/:id/accept")
  async acceptInvitation(@Param("id") id: number,
    @Req() req: any,
  ) {
    await this.access.invitation(req.user, id);
    return await this.deliveryCompanyService.acceptInvitation(id);
  }

  @UseGuards(AuthGuard)
  @Post("invitation/:id/reject")
  async rejectInvitation(@Param("id") id: number,
    @Req() req: any,
  ) {
    await this.access.invitation(req.user, id);
    return await this.deliveryCompanyService.rejectInvitation(id);
  }

  @UseGuards(AuthGuard)
  @Get("orders/available")
  async getAvailableOrders(
    @Req() req: any,
  ) {
    await this.access.anyApprovedCompany(req.user);
    return await this.deliveryCompanyService.getAvailableOrders();
  }

  @Roles(Role.Admin, Role.SuperAdmin)
  @UseGuards(AuthGuard)
  @Get("orders/debug")
  async debugOrders() {
    // Debug endpoint to check all orders
    const Order = this.deliveryCompanyService['orderRepository'];
    const allOrders = await Order.findAll({
      attributes: ['id', 'order_id', 'status', 'delivery_company_id', 'userId', 'storeId', 'createdAt'],
      limit: 10,
      order: [['createdAt', 'DESC']],
    });
    const totalCount = await Order.count();
    const unassignedCount = await Order.count({
      where: { delivery_company_id: null }
    });
    return {
      status: true,
      totalOrders: totalCount,
      unassignedOrders: unassignedCount,
      sampleOrders: allOrders,
    };
  }

  @UseGuards(AuthGuard)
  @Post("order/:orderId/accept")
  async acceptOrder(
    @Param("orderId") orderId: number,
    @Body() body: { company_id: number },
    @Req() req: any,
  ) {
    await this.access.company(req.user, body.company_id);
    return await this.deliveryCompanyService.acceptOrder(orderId, body.company_id);
  }

  @UseGuards(AuthGuard)
  @Get("company/:companyId/drivers")
  async getCompanyDrivers(
    @Param("companyId") companyId: number,
    @Query("approvedOnly") approvedOnly: string | undefined,
    @Req() req: any,
  ) {
    await this.access.company(req.user, companyId);
    return await this.deliveryCompanyService.getCompanyDrivers(
      companyId,
      approvedOnly === "true",
    );
  }

  @UseGuards(AuthGuard)
  @Get("company/:companyId/drivers/available")
  async getAvailableDriversForInvitation(@Param("companyId") companyId: number,
    @Req() req: any,
  ) {
    await this.access.company(req.user, companyId);
    // Use getAllDriversForCompany which returns canInvite and hasPendingInvitation fields
    return await this.deliveryCompanyService.getAllDriversForCompany(companyId);
  }

  @UseGuards(AuthGuard)
  @Get("company/:companyId/orders")
  async getCompanyOrders(@Param("companyId") companyId: number,
    @Req() req: any,
  ) {
    await this.access.company(req.user, companyId);
    return await this.deliveryCompanyService.getCompanyOrders(companyId);
  }

  @UseGuards(AuthGuard)
  @Get("company/:companyId/orders/accepted")
  async getAcceptedOrders(@Param("companyId") companyId: number,
    @Req() req: any,
  ) {
    await this.access.company(req.user, companyId);
    return await this.deliveryCompanyService.getAcceptedOrders(companyId);
  }

  @UseGuards(AuthGuard)
  @Get("company/:companyId/orders/accepted-with-drivers")
  async getAcceptedOrdersWithDrivers(@Param("companyId") companyId: number,
    @Req() req: any,
  ) {
    await this.access.company(req.user, companyId);
    return await this.deliveryCompanyService.getAcceptedOrdersWithDrivers(companyId);
  }

  @UseGuards(AuthGuard)
  @Post("order/:orderId/pickup")
  @UseInterceptors(FileInterceptor("image"))
  async confirmPickup(
    @Param("orderId") orderId: number,
    @Body() body: { company_id: number; driver_id: number; pickup_code: string; description?: string },
    @UploadedFile() file: Express.Multer.File,
    @Req() req: any,
  ) {
    await this.access.company(req.user, body.company_id);
    if (!file) {
      throw new Error("Image file is required");
    }
    return await this.deliveryCompanyService.confirmPickup(
      orderId,
      body.company_id,
      body.driver_id,
      body.pickup_code,
      file,
      body.description,
    );
  }

  @UseGuards(AuthGuard)
  @Get("driver/:driverId/orders")
  async getDriverOrders(@Param("driverId") driverId: number,
    @Req() req: any,
  ) {
    await this.access.driver(req.user, driverId);
    return await this.deliveryCompanyService.getDriverOrders(driverId);
  }

  @UseGuards(AuthGuard)
  @Get("driver/:driverId/orders/pending")
  async getDriverPendingOrders(@Param("driverId") driverId: number,
    @Req() req: any,
  ) {
    await this.access.driver(req.user, driverId);
    return await this.deliveryCompanyService.getDriverPendingOrders(driverId);
  }

  @UseGuards(AuthGuard)
  @Get("driver/:driverId/orders/completed")
  async getDriverCompletedOrders(@Param("driverId") driverId: number,
    @Req() req: any,
  ) {
    await this.access.driver(req.user, driverId);
    return await this.deliveryCompanyService.getDriverCompletedOrders(driverId);
  }

  @UseGuards(AuthGuard)
  @Get("driver/:driverId/orders/available")
  async getDriverAvailableOrders(@Param("driverId") driverId: number,
    @Req() req: any,
  ) {
    await this.access.driver(req.user, driverId);
    return await this.deliveryCompanyService.getDriverAvailableOrders(driverId);
  }

  @UseGuards(AuthGuard)
  @Post("driver/:driverId/order/:orderId/select")
  async driverSelectOrder(
    @Param("driverId") driverId: number,
    @Param("orderId") orderId: number,
    @Req() req: any,
  ) {
    await this.access.driver(req.user, driverId);
    return await this.deliveryCompanyService.driverSelectOrder(driverId, orderId);
  }

  @UseGuards(AuthGuard)
  @Post("order/:orderId/deliver")
  @UseInterceptors(FileInterceptor("image"))
  async confirmDelivery(
    @Param("orderId") orderId: number,
    @Body() body: { driver_id: number; order_otp: string; description?: string },
    @UploadedFile() file: Express.Multer.File,
    @Req() req: any,
  ) {
    await this.access.driver(req.user, body.driver_id);
    if (!file) {
      throw new Error("Image file is required");
    }
    return await this.deliveryCompanyService.confirmDelivery(
      orderId,
      body.driver_id,
      body.order_otp,
      file,
      body.description,
    );
  }

  @UseGuards(AuthGuard)
  @Get("orders/all")
  async getAllOrders(
    @Req() req: any,
  ) {
    const companyIds = await this.access.anyApprovedCompany(req.user);
    return await this.deliveryCompanyService.getAllOrders(companyIds);
  }
}
