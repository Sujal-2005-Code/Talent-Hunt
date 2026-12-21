import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { PrismaModule } from '../prisma/prisma.module';
import { RbacCoreModule } from '../rbac/rbac.module';
import { CompetitionsAdminController } from './competitions-admin.controller';
import { CompetitionsAdminService } from './competitions-admin.service';
import { CompetitionsPublicController } from './competitions-public.controller';
import { CompetitionsPublicService } from './competitions-public.service';

@Module({
  imports: [PrismaModule, AuthModule, RbacCoreModule],
  controllers: [CompetitionsAdminController, CompetitionsPublicController],
  providers: [CompetitionsAdminService, CompetitionsPublicService],
  exports: [CompetitionsAdminService, CompetitionsPublicService],
})
export class CompetitionsModule {}
