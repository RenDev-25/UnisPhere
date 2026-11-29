import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Req } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { Request } from 'express';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { AuthenticatedUser } from '../auth/interfaces/jwt-payload.interface';
import { OverrideEligibilityDto } from './dto/override-eligibility.dto';
import { EligibilityService } from './eligibility.service';

@Controller('eligibility')
export class EligibilityController {
  constructor(private readonly eligibilityService: EligibilityService) {}

  @Roles(UserRole.STUDENT)
  @Get('me')
  async getMyEligibility(@CurrentUser() actor: AuthenticatedUser) {
    return this.eligibilityService.getStudentEligibility(actor.studentId ?? '', actor);
  }

  @Roles(UserRole.COORDINATOR, UserRole.STUDENT)
  @Get('students/:studentId')
  async getStudentEligibility(
    @Param('studentId', ParseUUIDPipe) studentId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.eligibilityService.getStudentEligibility(studentId, actor);
  }

  @Roles(UserRole.COORDINATOR)
  @Post('students/:studentId/recalculate')
  async recalculate(@Param('studentId', ParseUUIDPipe) studentId: string) {
    return this.eligibilityService.recalculateForStudent(studentId);
  }

  @Roles(UserRole.COORDINATOR)
  @Patch('students/:studentId/override')
  async overrideEligibility(
    @Param('studentId', ParseUUIDPipe) studentId: string,
    @Body() dto: OverrideEligibilityDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.eligibilityService.overrideEligibility(studentId, dto, actor, req.ip);
  }
}