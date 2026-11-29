import { plainToInstance, Transform } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  Min,
  MinLength,
  validateSync,
} from 'class-validator';

export class EnvVars {
  @IsIn(['development', 'test', 'production'])
  NODE_ENV!: 'development' | 'test' | 'production';

  @Transform(({ value }) => Number(value))
  @IsInt()
  @Min(1)
  @Max(65535)
  PORT: number = 3000;

  @IsString()
  @MinLength(1)
  DATABASE_URL!: string;

  @IsString()
  @MinLength(1)
  DIRECT_URL!: string;

  @IsString()
  @MinLength(32, { message: 'JWT_SECRET must be at least 32 characters long' })
  JWT_SECRET!: string;

  @IsString()
  @MinLength(1)
  JWT_EXPIRES_IN: string = '30m';

  @IsString()
  @MinLength(1)
  FRONTEND_ORIGIN!: string;

  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  @IsOptional()
  COOKIE_SECURE: boolean = false;

  @IsIn(['lax', 'strict', 'none'])
  @IsOptional()
  COOKIE_SAMESITE: 'lax' | 'strict' | 'none' = 'lax';

  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  @IsOptional()
  STUDENT_REGISTRATION_ENABLED: boolean = false;

  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  @IsOptional()
  APPLICATION_REQUIRES_ELIGIBILITY: boolean = false;

  @Transform(({ value }) => (value === undefined || value === '' ? 0 : Number(value)))
  @IsInt()
  @Min(0)
  @Max(100)
  @IsOptional()
  REQUIREMENT_MIN_THRESHOLD: number = 0;

  @IsString()
  @IsOptional()
  STORAGE_PROVIDER?: string;

  @IsString()
  @IsOptional()
  CLOUDINARY_URL?: string;

  @IsString()
  @IsOptional()
  SMTP_HOST?: string;

  @Transform(({ value }) => (value === undefined || value === '' ? 587 : Number(value)))
  @IsInt()
  @IsOptional()
  SMTP_PORT?: number;

  @IsString()
  @IsOptional()
  SMTP_USER?: string;

  @IsString()
  @IsOptional()
  SMTP_PASS?: string;

  @IsString()
  @IsOptional()
  MAIL_FROM?: string;

  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  @IsOptional()
  ASSISTANT_ENABLED: boolean = false;

  @IsString()
  @IsOptional()
  SEED_COORDINATOR_PASSWORD?: string;

  @IsIn(['log', 'warn', 'error'])
  @IsOptional()
  LOG_LEVEL: 'log' | 'warn' | 'error' = 'log';
}

export function validate(config: Record<string, unknown>): EnvVars {
  const validatedConfig = plainToInstance(EnvVars, config, {
    enableImplicitConversion: false,
  });

  const errors = validateSync(validatedConfig, {
    skipMissingProperties: false,
  });

  if (errors.length > 0) {
    const details = errors
      .map((err) => {
        const constraints = err.constraints ? Object.values(err.constraints).join(', ') : 'invalid';
        return `${err.property}: ${constraints}`;
      })
      .join('; ');
    throw new Error(`Environment validation failed -> ${details}`);
  }

  return validatedConfig;
}
