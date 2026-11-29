import { IsInt, IsOptional, Max, Min } from 'class-validator';

export class CompleteDeploymentDto {
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(2000)
  creditedHours?: number;
}