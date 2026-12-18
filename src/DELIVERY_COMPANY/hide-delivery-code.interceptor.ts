import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from "@nestjs/common";
import { map } from "rxjs/operators";
import { isAdmin } from "../shared/helpers/ownership";

// order_otp is what the buyer gives the driver to prove delivery, so neither
// drivers nor delivery companies may be able to read it.
export const withoutDeliveryCode = (data: unknown) =>
  data === undefined
    ? data
    : JSON.parse(
        JSON.stringify(data, (key, value) =>
          key === "order_otp" ? undefined : value,
        ),
      );

@Injectable()
export class HideDeliveryCodeInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler) {
    const { user } = context.switchToHttp().getRequest();
    return next
      .handle()
      .pipe(map((data) => (isAdmin(user) ? data : withoutDeliveryCode(data))));
  }
}
