import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query, Req } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { Request } from 'express';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { AuthenticatedUser } from '../auth/interfaces/jwt-payload.interface';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';
import { CreateSupervisorDto } from './dto/create-supervisor.dto';
import { UpdateSupervisorDto } from './dto/update-supervisor.dto';
import { SupervisorsService } from './supervisors.service';

@Controller('supervisors')
export class SupervisorsController {
  constructor(private readonly supervisorsService: SupervisorsService) {}

  @Roles(UserRole.COORDINATOR)
  @Post()
  async createSupervisor(
    @Body() dto: CreateSupervisorDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.supervisorsService.createSupervisor(dto, actor, req.ip);
  }

  @Roles(UserRole.COORDINATOR)
  @Get()
  async listSupervisors(@Query() query: PaginationQueryDto) {
    return this.supervisorsService.listSupervisors(query);
  }

  @Roles(UserRole.COORDINATOR, UserRole.SUPERVISOR)
  @Patch(':id')
  async updateSupervisor(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateSupervisorDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.supervisorsService.updateSupervisor(id, dto, actor);
  }
}