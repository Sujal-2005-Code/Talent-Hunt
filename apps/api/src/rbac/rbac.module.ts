import { Global, Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { RbacController } from './rbac.controller';
import { RbacGuard } from './rbac.guard';
import { RbacService } from './rbac.service';

@Global()
@Module({
  providers: [RbacService, RbacGuard],
  exports: [RbacService, RbacGuard],
})
export class RbacCoreModule {}

@Module({
  imports: [AuthModule],
  controllers: [RbacController],
})
export class RbacModule {}
