import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { MediaController } from './media.controller';
import { MediaService } from './media.service';
import { MediaStorageService } from './media-storage.service';

@Module({
  imports: [AuthModule],
  controllers: [MediaController],
  providers: [MediaStorageService, MediaService],
  exports: [MediaStorageService, MediaService],
})
export class MediaModule {}
