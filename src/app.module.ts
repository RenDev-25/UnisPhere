import { Module } from '@nestjs/common';
import { AuthModule } from './auth/auth.module';
import { UsersModule } from './users/users.module';
import { StudentsModule } from './students/students.module';
import { SupervisorsModule } from './supervisors/supervisors.module';
import { CoordinatorsModule } from './coordinators/coordinators.module';
import { CompaniesModule } from './companies/companies.module';
import { RequirementsModule } from './requirements/requirements.module';
import { EligibilityModule } from './eligibility/eligibility.module';
import { ApplicationsModule } from './applications/applications.module';
import { DeploymentsModule } from './deployments/deployments.module';
import { NotificationsModule } from './notifications/notifications.module';
import { AnalyticsModule } from './analytics/analytics.module';
import { StorageModule } from './storage/storage.module';
import { MailModule } from './mail/mail.module';
import { HealthModule } from './health/health.module';
import { AssistantModule } from './assistant/assistant.module';

@Module({
  imports: [
    AuthModule,
    UsersModule,
    StudentsModule,
    SupervisorsModule,
    CoordinatorsModule,
    CompaniesModule,
    RequirementsModule,
    EligibilityModule,
    ApplicationsModule,
    DeploymentsModule,
    NotificationsModule,
    AnalyticsModule,
    StorageModule,
    MailModule,
    HealthModule,
    AssistantModule,
  ],
})
export class AppModule {}
