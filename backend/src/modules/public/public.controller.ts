import {
  Body,
  Controller,
  Get,
  HttpStatus,
  Param,
  Post,
  Res,
} from '@nestjs/common';
import { Response } from 'express';
import { Public } from '../../common/decorators/auth.decorators';
import { Idempotent } from '../../common/decorators/idempotent.decorator';
import {
  JoinResponse,
  PublicCampaign,
} from '../../common/presenters/api-types';
import { JoinRequestDto } from './dto/join.dto';
import { PublicService } from './public.service';

@Public()
@Controller('public/campaigns')
export class PublicController {
  constructor(private readonly publicService: PublicService) {}

  @Get(':joinCode')
  getPublicCampaign(
    @Param('joinCode') joinCode: string,
  ): Promise<PublicCampaign> {
    return this.publicService.getCampaign(joinCode);
  }

  @Post(':joinCode/join')
  @Idempotent('joinCampaign')
  async joinCampaign(
    @Param('joinCode') joinCode: string,
    @Body() dto: JoinRequestDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<JoinResponse> {
    const result = await this.publicService.join(joinCode, dto);
    res.status(result.created ? HttpStatus.CREATED : HttpStatus.OK);
    return result.body;
  }
}
