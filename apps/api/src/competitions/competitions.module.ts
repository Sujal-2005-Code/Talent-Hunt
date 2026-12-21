import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { PrismaModule } from '../prisma/prisma.module';
import { RbacCoreModule } from '../rbac/rbac.module';
import { CompetitionsAdminController } from './competitions-admin.controller';
import { CompetitionsAdminService } from './competitions-admin.service';

@Module({
  imports: [PrismaModule, AuthModule, RbacCoreModule],
  controllers: [CompetitionsAdminController],
  providers: [CompetitionsAdminService],
  exports: [CompetitionsAdminService],
})
export class CompetitionsModule {}
