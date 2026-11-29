import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { Request } from 'express';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { AuthenticatedUser } from '../auth/interfaces/jwt-payload.interface';
import { DeploymentsService } from './deployments.service';
import { CompleteDeploymentDto } from './dto/complete-deployment.dto';
import { ConfirmDeploymentDto } from './dto/confirm-deployment.dto';
import { ListDeploymentsQueryDto } from './dto/list-deployments-query.dto';
import { UndeployStudentDto } from './dto/undeploy-student.dto';

@Controller('deployments')
export class DeploymentsController {
  constructor(private readonly deploymentsService: DeploymentsService) {}

  @Roles(UserRole.COORDINATOR)
  @Post('confirm')
  async confirmDeployment(
    @Body() dto: ConfirmDeploymentDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.deploymentsService.confirmDeployment(dto, actor, req.ip);
  }

  @Roles(UserRole.COORDINATOR)
  @HttpCode(HttpStatus.OK)
  @Post(':id/undeploy')
  async undeployStudent(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UndeployStudentDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.deploymentsService.undeployStudent(id, dto, actor, req.ip);
  }

  @Roles(UserRole.COORDINATOR)
  @HttpCode(HttpStatus.OK)
  @Post(':id/complete')
  async completeDeployment(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CompleteDeploymentDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.deploymentsService.completeDeployment(id, dto, actor, req.ip);
  }

  @Get()
  async listDeployments(
    @Query() query: ListDeploymentsQueryDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.deploymentsService.listDeployments(query, actor);
  }

  @Get(':id')
  async getDeployment(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.deploymentsService.getDeploymentById(id, actor);
  }
}