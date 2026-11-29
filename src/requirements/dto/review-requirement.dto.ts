import { RequirementVerificationStatus } from '@prisma/client';
import { Transform } from 'class-transformer';
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';

export class ReviewRequirementDto {
  @IsIn([
    RequirementVerificationStatus.UNDER_REVIEW,
    RequirementVerificationStatus.VERIFIED,
    RequirementVerificationStatus.REJECTED,
    RequirementVerificationStatus.NEEDS_REVISION,
  ])
  status!: 'UNDER_REVIEW' | 'VERIFIED' | 'REJECTED' | 'NEEDS_REVISION';

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(500)
  rejectionReason?: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(500)
  remarks?: string;
}