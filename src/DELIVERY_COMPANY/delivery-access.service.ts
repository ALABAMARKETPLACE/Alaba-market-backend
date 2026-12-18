import { ForbiddenException, Inject, Injectable } from "@nestjs/common";
import { Role } from "../shared/enum/role.enum";
import { DeliveryCompany } from "./delivery_company.entity";
import { Driver } from "./driver.entity";
import { DriverInvitation } from "./driver_invitation.entity";

export type RequestUser = { id: number; roles?: string[] };

// Drivers and delivery companies are not roles the AuthGuard knows about, so
// access to their routes is decided by who owns the profile. Registration is
// public, so anything beyond reading your own profile also needs approval.
@Injectable()
export class DeliveryAccessService {
  constructor(
    @Inject("DELIVERY_COMPANY_REPOSITORY")
    private readonly companies: typeof DeliveryCompany,
    @Inject("DRIVER_REPOSITORY")
    private readonly drivers: typeof Driver,
    @Inject("DRIVER_INVITATION_REPOSITORY")
    private readonly invitations: typeof DriverInvitation,
  ) {}

  private isAdmin(user: RequestUser): boolean {
    return !!user?.roles?.some(
      (role) => role === Role.Admin || role === Role.SuperAdmin,
    );
  }

  private deny(): never {
    throw new ForbiddenException("You have no access to this delivery account.");
  }

  private async assertOwner(
    profiles: any,
    user: RequestUser,
    id: unknown,
    requireApproved: boolean,
  ) {
    if (this.isAdmin(user)) return;

    const profileId = Number(id);
    if (!Number.isInteger(profileId) || profileId < 1) this.deny();

    const profile = await profiles.findOne({ where: { id: profileId } });
    if (!profile || Number(profile.user_id) !== Number(user?.id)) this.deny();
    if (requireApproved && profile.status !== "approved") this.deny();
  }

  company(user: RequestUser, id: unknown, requireApproved = true) {
    return this.assertOwner(this.companies, user, id, requireApproved);
  }

  driver(user: RequestUser, id: unknown, requireApproved = true) {
    return this.assertOwner(this.drivers, user, id, requireApproved);
  }

  // An invitation is sent in the name of whichever side initiates it.
  async sender(
    user: RequestUser,
    body: { initiated_by?: string; driver_id?: number; delivery_company_id?: number },
  ) {
    if (body?.initiated_by === "driver") {
      return this.driver(user, body.driver_id);
    }
    if (body?.initiated_by === "company") {
      return this.company(user, body.delivery_company_id);
    }
    if (!this.isAdmin(user)) this.deny();
  }

  // Either side of an invitation may answer it.
  async invitation(user: RequestUser, id: unknown) {
    if (this.isAdmin(user)) return;

    const invitation: any = await this.invitations.findOne({
      where: { id: Number(id) },
    });
    if (!invitation) this.deny();

    try {
      await this.driver(user, invitation.driver_id);
    } catch {
      await this.company(user, invitation.delivery_company_id);
    }
  }

  // For lists that are not tied to one company.
  // Returns the caller's company ids, or null for an admin.
  async anyApprovedCompany(user: RequestUser): Promise<number[] | null> {
    if (this.isAdmin(user)) return null;

    const company: any = await this.companies.findOne({
      where: { user_id: Number(user?.id), status: "approved" },
    });
    if (!company) this.deny();
    return [company.id];
  }
}
