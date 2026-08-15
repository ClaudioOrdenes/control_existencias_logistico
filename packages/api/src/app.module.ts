import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { DatabaseModule } from './database';
import { StorageModule } from './storage/storage.module';
import { MessagingModule } from './messaging';
import { AuthModule } from './auth';
import { ReservasModule } from './reservas';
import { LogisticaModule } from './logistica';
import { BodegaModule } from './bodega';
import { EsterilizacionModule } from './esterilizacion';
import { PabellonModule } from './pabellon';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env', '.env.local'],
    }),
    DatabaseModule,
    StorageModule,
    MessagingModule,
    AuthModule,
    ReservasModule,
    LogisticaModule,
    BodegaModule,
    EsterilizacionModule,
    PabellonModule,
  ],
  controllers: [],
  providers: [],
})
export class AppModule {}
