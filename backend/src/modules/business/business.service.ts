import { Injectable } from '@nestjs/common';
import { notFound } from '../../common/errors/app.exception';
import { Business as BusinessView } from '../../common/presenters/api-types';
import { presentBusiness } from '../../common/presenters/presenters';
import { BusinessRepository } from '../../database/repositories';
import { BusinessProfileDto } from './dto/business-profile.dto';

@Injectable()
export class BusinessService {
  constructor(private readonly businesses: BusinessRepository) {}

  async getProfile(businessId: string): Promise<BusinessView> {
    const business = await this.businesses.findOneBy({ id: businessId });
    if (!business) throw notFound('Business');
    return presentBusiness(business);
  }

  async updateProfile(
    businessId: string,
    dto: BusinessProfileDto,
  ): Promise<BusinessView> {
    const business = await this.businesses.findOneBy({ id: businessId });
    if (!business) throw notFound('Business');
    Object.assign(business, {
      name: dto.name,
      category: dto.category,
      location: dto.location,
      logoUrl: dto.logoUrl ?? null,
      contactPhone: dto.contactPhone ?? null,
      contactEmail: dto.contactEmail ?? null,
    });
    return presentBusiness(await this.businesses.save(business));
  }
}
