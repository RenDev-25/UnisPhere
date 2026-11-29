import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { Request } from 'express';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { AuthenticatedUser } from '../auth/interfaces/jwt-payload.interface';
import { ApplicationsService } from './applications.service';
import { CreateApplicationDto } from './dto/create-application.dto';
import { DecideApplicationDto } from './dto/decide-application.dto';
import { ListApplicationsQueryDto } from './dto/list-applications-query.dto';

@Controller('applications')
export class ApplicationsController {
  constructor(private readonly applicationsService: ApplicationsService) {}

  @Roles(UserRole.STUDENT)
  @Post()
  async submitApplication(
    @Body() dto: CreateApplicationDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.applicationsService.submitApplication(dto, actor, req.ip);
  }

  @Get()
  async listApplications(
    @Query() query: ListApplicationsQueryDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.applicationsService.listApplications(query, actor);
  }

  @Get(':id')
  async getApplication(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.applicationsService.getApplicationById(id, actor);
  }

  @Roles(UserRole.SUPERVISOR)
  @Patch(':id/decision')
  async decideApplication(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: DecideApplicationDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.applicationsService.decideApplication(id, dto, actor, req.ip);
  }

  @Roles(UserRole.STUDENT)
  @HttpCode(HttpStatus.OK)
  @Post(':id/accept-offer')
  async acceptOffer(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.applicationsService.acceptOffer(id, actor, req.ip);
  }

  @Roles(UserRole.STUDENT)
  @HttpCode(HttpStatus.OK)
  @Post(':id/cancel')
  async cancelApplication(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.applicationsService.cancelApplication(id, actor, req.ip);
  }
}