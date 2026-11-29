import { Body, Controller, Get, Param, ParseUUIDPipe, Patch } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { AuthenticatedUser } from '../auth/interfaces/jwt-payload.interface';
import { CoordinatorsService } from './coordinators.service';
import { UpdateCoordinatorDto } from './dto/update-coordinator.dto';

@Roles(UserRole.COORDINATOR)
@Controller('coordinators')
export class CoordinatorsController {
  constructor(private readonly coordinatorsService: CoordinatorsService) {}

  @Get()
  async listCoordinators() {
    return this.coordinatorsService.listCoordinators();
  }

  @Patch(':id')
  async updateCoordinator(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCoordinatorDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.coordinatorsService.updateCoordinator(id, dto, actor);
  }
}