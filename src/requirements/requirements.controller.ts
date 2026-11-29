import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Req } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { Request } from 'express';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { AuthenticatedUser } from '../auth/interfaces/jwt-payload.interface';
import { ReviewRequirementDto } from './dto/review-requirement.dto';
import { SubmitRequirementDto } from './dto/submit-requirement.dto';
import { RequirementsService } from './requirements.service';

@Controller('requirements')
export class RequirementsController {
  constructor(private readonly requirementsService: RequirementsService) {}

  @Get('definitions')
  async listDefinitions() {
    return this.requirementsService.listDefinitions();
  }

  @Roles(UserRole.STUDENT)
  @Get('me')
  async getMyChecklist(@CurrentUser() actor: AuthenticatedUser) {
    return this.requirementsService.getChecklistForStudent(actor.studentId ?? '');
  }

  @Roles(UserRole.COORDINATOR)
  @Get('students/:studentId')
  async getStudentChecklist(@Param('studentId', ParseUUIDPipe) studentId: string) {
    return this.requirementsService.getChecklistForStudent(studentId);
  }

  @Roles(UserRole.STUDENT)
  @Post('me/:requirementId/submit')
  async submitRequirement(
    @Param('requirementId', ParseUUIDPipe) requirementId: string,
    @Body() dto: SubmitRequirementDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.requirementsService.submitRequirement(requirementId, dto, actor, req.ip);
  }

  @Roles(UserRole.COORDINATOR)
  @Patch('submissions/:studentRequirementId/review')
  async reviewSubmission(
    @Param('studentRequirementId', ParseUUIDPipe) studentRequirementId: string,
    @Body() dto: ReviewRequirementDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.requirementsService.reviewSubmission(
      studentRequirementId,
      dto,
      actor,
      req.ip,
    );
  }
}