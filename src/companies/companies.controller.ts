import {
  Body,
  Controller,
  Delete,
  Get,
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
import { Public } from '../auth/decorators/public.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { AuthenticatedUser } from '../auth/interfaces/jwt-payload.interface';
import { CompaniesService } from './companies.service';
import { CreateCompanyDto } from './dto/create-company.dto';
import { ListCompaniesQueryDto } from './dto/list-companies-query.dto';
import { UpdateCompanyDto } from './dto/update-company.dto';

@Controller('companies')
export class CompaniesController {
  constructor(private readonly companiesService: CompaniesService) {}

  @Public()
  @Get('programs/list')
  async listPrograms() {
    return this.companiesService.listPrograms();
  }

  @Get()
  async listCompanies(
    @Query() query: ListCompaniesQueryDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.companiesService.listCompanies(query, actor);
  }

  @Get(':id')
  async getCompany(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.companiesService.getCompanyById(id, actor);
  }

  @Roles(UserRole.COORDINATOR)
  @Post()
  async createCompany(
    @Body() dto: CreateCompanyDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.companiesService.createCompany(dto, actor, req.ip);
  }

  @Roles(UserRole.COORDINATOR)
  @Patch(':id')
  async updateCompany(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCompanyDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.companiesService.updateCompany(id, dto, actor, req.ip);
  }

  @Roles(UserRole.COORDINATOR)
  @Delete(':id')
  async archiveCompany(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.companiesService.archiveCompany(id, actor, req.ip);
  }
}